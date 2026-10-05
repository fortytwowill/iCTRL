-- Migration 017 is already deployed. Repair previously saved trial dates,
-- serialize day-based extensions, and restore the unrelated revocation guard.

-- Only reconcile currently trialing accounts where the latest subscription
-- still contains the last explicitly saved admin date. Do not change paid,
-- cancelled, deleted, or subsequently modified subscription records.
WITH latest_subscription AS (
  SELECT DISTINCT ON (organization_id)
    organization_id, status, trial_ends_at
  FROM public.subscriptions
  ORDER BY organization_id, created_at DESC, id DESC
), latest_trial_action AS (
  SELECT DISTINCT ON (target_organization_id)
    target_organization_id, action, metadata
  FROM public.platform_admin_audit_log
  WHERE action IN ('set_trial_end_date', 'extend_trial', 'free_account', 'free_account_noop')
  ORDER BY target_organization_id, created_at DESC, id DESC
)
UPDATE public.organizations o
SET trial_ends_at = s.trial_ends_at,
    updated_at = now()
FROM latest_subscription s, latest_trial_action a
WHERE o.id = s.organization_id
  AND a.target_organization_id = o.id
  AND o.deleted_at IS NULL
  AND o.subscription_status = 'trialing'
  AND s.status = 'trialing'
  AND a.action = 'set_trial_end_date'
  AND s.trial_ends_at = (a.metadata->>'trial_ends_at')::timestamptz
  AND o.trial_ends_at IS DISTINCT FROM s.trial_ends_at;

-- Match the organization lock taken by admin_set_trial_end_date: concurrent
-- extensions must read the preceding committed date, not lose added days.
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

    IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
        RAISE EXCEPTION 'Days must be between 1 and 365';
    END IF;

    SELECT id, trial_ends_at, subscription_status
    INTO v_org
    FROM public.organizations
    WHERE id = p_organization_id AND deleted_at IS NULL
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization % not found', p_organization_id;
    END IF;

    v_new_end := COALESCE(v_org.trial_ends_at, now()) + (p_days || ' days')::interval;

    UPDATE public.organizations
    SET trial_ends_at = v_new_end,
        subscription_status = 'trialing'
    WHERE id = v_org.id;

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
        'extend_trial', NULL, v_org.id,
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

-- Revocation requires a profile because platform authority is stored only
-- on that profile. Missing profiles never have a hidden platform-admin flag;
-- preserve the original error instead of recording a successful no-op.
CREATE OR REPLACE FUNCTION public.admin_delete_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'::uuid THEN
        RAISE EXCEPTION 'Cannot remove the primary platform administrator';
    END IF;

    UPDATE public.profiles
    SET is_platform_admin = false, updated_at = now()
    WHERE id = p_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Platform admin not found';
    END IF;

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_user_id, metadata
    )
    VALUES (auth.uid(), 'delete_admin', p_user_id, '{}');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_platform_admin(uuid) TO authenticated;
