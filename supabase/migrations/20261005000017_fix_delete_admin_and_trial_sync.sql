-- ============================================================================
-- 20261005000017_fix_delete_admin_and_trial_sync.sql
--
-- Three fixes:
--
-- 1. admin_delete_platform_admin: same bare-UPDATE defect as the promote RPCs
--    fixed in migration 016. If a user was promoted before having a profile
--    row, revocation updates zero rows and raises "Platform admin not found"
--    even though they are flagged. Fix: check auth.users existence first,
--    then guard the UPDATE with a profile-existence check that tolerates
--    missing rows (the flag may have been set via the upsert path in 016).
--
-- 2. admin_set_trial_end_date: writes only to subscriptions.trial_ends_at
--    but get_trial_ends_at() reads from organizations.trial_ends_at, causing
--    the "Free trial — N days remaining" banner to show stale data after an
--    admin sets a new trial date. Fix: after updating/inserting the
--    subscription row, also UPDATE organizations.trial_ends_at so both
--    tables stay in sync.
--
-- 3. admin_extend_trial: writes only to organizations.trial_ends_at but
--    does not update subscriptions.trial_ends_at, leaving the subscription
--    table stale when the admin extends a trial by days. Fix: after updating
--    the organization row, also upsert the subscription row with the new
--    trial end date so both tables stay in sync regardless of which admin
--    path is used.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fix admin_delete_platform_admin (existence-guarded revocation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_exists boolean;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'::uuid THEN
        RAISE EXCEPTION 'Cannot remove the primary platform administrator';
    END IF;

    -- Verify the user exists in auth.users
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'User not found in auth.users';
    END IF;

    -- Check if profile exists
    SELECT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = p_user_id
    ) INTO v_profile_exists;

    IF v_profile_exists THEN
        UPDATE public.profiles
        SET is_platform_admin = false, updated_at = now()
        WHERE id = p_user_id;
    END IF;
    -- If no profile row exists, the user was never fully initialised;
    -- revocation is a no-op on the profiles table but we still audit it.

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_user_id, metadata
    )
    VALUES (auth.uid(), 'delete_admin', p_user_id, '{}');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_platform_admin(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Fix admin_set_trial_end_date (sync organizations.trial_ends_at)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_trial_end_date(
    p_organization_id uuid,
    p_trial_ends_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_subscription_id uuid;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_trial_ends_at IS NULL OR p_trial_ends_at <= now() THEN
        RAISE EXCEPTION 'Trial end date must be in the future';
    END IF;

    -- Lock the organization before checking for a subscription.
    PERFORM 1 FROM public.organizations
    WHERE id = p_organization_id AND deleted_at IS NULL
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization not found';
    END IF;

    SELECT id INTO v_subscription_id
    FROM public.subscriptions
    WHERE organization_id = p_organization_id
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_subscription_id IS NULL THEN
        INSERT INTO public.subscriptions (organization_id, status, trial_ends_at)
        VALUES (p_organization_id, 'trialing', p_trial_ends_at);
    ELSE
        UPDATE public.subscriptions
        SET status = 'trialing',
            trial_ends_at = p_trial_ends_at,
            updated_at = now()
        WHERE id = v_subscription_id;
    END IF;

    -- Sync organizations.trial_ends_at so get_trial_ends_at() returns the
    -- correct value for the "Free trial — N days remaining" banner.
    UPDATE public.organizations
    SET trial_ends_at = p_trial_ends_at,
        subscription_status = 'trialing'
    WHERE id = p_organization_id;

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_organization_id, metadata
    )
    VALUES (
        auth.uid(),
        'set_trial_end_date',
        p_organization_id,
        jsonb_build_object('trial_ends_at', p_trial_ends_at)
    );

    RETURN jsonb_build_object('success', true, 'trial_ends_at', p_trial_ends_at);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Fix admin_extend_trial (sync subscriptions.trial_ends_at)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_extend_trial(
    p_organization_id uuid,
    p_days integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_org record;
    v_new_end timestamptz;
    v_subscription_id uuid;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_days < 1 OR p_days > 365 THEN
        RAISE EXCEPTION 'Days must be between 1 and 365';
    END IF;

    SELECT id, trial_ends_at, subscription_status
    INTO v_org
    FROM public.organizations
    WHERE id = p_organization_id;

    IF v_org IS NULL THEN
        RAISE EXCEPTION 'Organization % not found', p_organization_id;
    END IF;

    v_new_end := COALESCE(v_org.trial_ends_at, now()) + (p_days || ' days')::interval;

    UPDATE public.organizations
    SET trial_ends_at = v_new_end,
        subscription_status = 'trialing'
    WHERE id = v_org.id;

    -- Sync subscriptions.trial_ends_at so both tables stay consistent.
    SELECT id INTO v_subscription_id
    FROM public.subscriptions
    WHERE organization_id = p_organization_id
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_subscription_id IS NULL THEN
        INSERT INTO public.subscriptions (organization_id, status, trial_ends_at)
        VALUES (p_organization_id, 'trialing', v_new_end);
    ELSE
        UPDATE public.subscriptions
        SET status = 'trialing',
            trial_ends_at = v_new_end,
            updated_at = now()
        WHERE id = v_subscription_id;
    END IF;

    PERFORM public.log_platform_admin_action(
        'extend_trial',
        NULL,
        v_org.id,
        jsonb_build_object('days', p_days, 'new_trial_end', v_new_end)
    );

    RETURN jsonb_build_object(
        'organization_id', v_org.id,
        'previous_trial_end', v_org.trial_ends_at,
        'new_trial_end', v_new_end,
        'days_added', p_days
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_extend_trial(uuid, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_extend_trial(uuid, integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_extend_trial(uuid, integer) TO authenticated;