-- ============================================================================
-- 20261004000014_separate_platform_admin_authority.sql
--
-- Corrective, additive migration. Migrations 008-013 remain untouched.
--
-- Structural fix: platform-admin authority moves off the overloaded
-- profiles.role enum (platform_admin <-> master_admin were mutually
-- exclusive on one column) onto a dedicated boolean axis
-- profiles.is_platform_admin. Org roles and org ownership are preserved
-- independently of platform privilege.
--
-- Root cause of the recent outage chain (008-013): the earlier failures
-- were diagnosed as "auth.uid() is NULL inside SECURITY DEFINER". That
-- premise is false (proven live via admin_debug_auth()/get_user_role());
-- the real failure was RLS recursion introduced by 012's inline
-- same-table subqueries (SQLSTATE 42P17). This migration:
--   * restores all admin RPCs to SECURITY DEFINER with a shared,
--     recursion-safe flag check,
--   * drops the recursive/widening policies from 012 and the legal
--     widening from 013,
--   * reverts the CRITICAL `GRANT SELECT ON auth.users TO authenticated`
--     from 011,
--   * fixes audit inserts to the REAL live columns
--     (admin_id, action, target_user_id, target_organization_id, metadata)
--     -- target_type/target_id/details never existed,
--   * protects the flag and the obsolete enum from client writes via a
--     trusted-context trigger guard (SQLSTATE 42501),
--   * restores get_required_terms_status to the original 20260706000000
--     SECURITY DEFINER body,
--   * revokes the admin_debug_auth() diagnostic exposure.
--
-- Verified against live schema on 2026-10-04 (read-only inspection).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Dedicated platform-privilege axis
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_platform_admin boolean NOT NULL DEFAULT false;

-- ----------------------------------------------------------------------------
-- 2. Seed + legacy backfill (runs as migration owner: trusted context)
--    Will keeps role='master_admin' and CapyCo ownership (set by 013);
--    only the flag is added.
-- ----------------------------------------------------------------------------
UPDATE public.profiles
SET is_platform_admin = true
WHERE id = 'f7b58bef-704e-4f82-9344-85efde3a611f'
  AND deleted_at IS NULL;

-- Legacy platform_admin rows gain the flag and normalized organization role
-- in one write, so the existing owner trigger never sees an invalid owner role.
-- Privilege removal is flag-only; org membership and ownership stay intact.
UPDATE public.profiles p
SET is_platform_admin = true,
    role = CASE
      WHEN EXISTS (
        SELECT 1 FROM public.organizations o
        WHERE o.id = p.organization_id AND o.owner_user_id = p.id
      ) THEN 'master_admin'::public.user_role
      ELSE 'user'::public.user_role
    END,
    updated_at = now()
WHERE p.role = 'platform_admin';

-- ----------------------------------------------------------------------------
-- 3. Recursion-safe authority helper
--    SECURITY DEFINER + STABLE: readable from RLS policies and RPC guards
--    without re-entering profiles policies (no 42P17).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = (SELECT auth.uid())
      AND is_platform_admin
      AND deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_platform_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Privilege-write guard on profiles
--    SECURITY INVOKER on purpose: current_user must reflect the actual
--    writer. SECURITY DEFINER RPCs run as 'postgres', edge functions as
--    'service_role' -> allowed. Browser clients run as 'authenticated'
--    -> flag changes and obsolete platform_admin enum writes are denied
--    with SQLSTATE 42501 (no self-escalation via profiles_update_own).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profiles_protect_platform_privilege()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.role = 'platform_admin'
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION
      'Platform privilege changes must go through platform admin RPCs'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION
      'Platform privilege changes must go through platform admin RPCs'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT'
     AND NEW.is_platform_admin
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION
      'Platform privilege changes must go through platform admin RPCs'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_platform_privilege ON public.profiles;
CREATE TRIGGER profiles_protect_platform_privilege
  BEFORE INSERT OR UPDATE OF is_platform_admin, role ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.profiles_protect_platform_privilege();

-- ----------------------------------------------------------------------------
-- 5. Remove recursive / widening policies (012) and legal widening (013).
--    Tenant policies from 20260303000000 (profiles_select_own,
--    profiles_select_org, profiles_update_own, org_select,
--    org_update_master_admin, sub_select, sub_admin_all, original
--    "Users can view own legal acceptances") are untouched.
--    No cross-org profiles/organizations/subscriptions policies are
--    recreated: definer RPCs handle global reads.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_select_platform_admin"       ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_platform_admin"       ON public.profiles;
DROP POLICY IF EXISTS "org_select_platform_admin"            ON public.organizations;
DROP POLICY IF EXISTS "org_update_platform_admin"            ON public.organizations;
DROP POLICY IF EXISTS "subscriptions_select_platform_admin"  ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_insert_platform_admin"  ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_update_platform_admin"  ON public.subscriptions;
DROP POLICY IF EXISTS "audit_log_insert_platform_admin"      ON public.platform_admin_audit_log;
DROP POLICY IF EXISTS "audit_log_select_platform_admin"      ON public.platform_admin_audit_log;
DROP POLICY IF EXISTS "legal_acceptances_select_platform_admin" ON public.user_legal_acceptances;
DROP POLICY IF EXISTS "legal_acceptances_insert_platform_admin" ON public.user_legal_acceptances;
DROP POLICY IF EXISTS "legal_acceptances_select_own"            ON public.user_legal_acceptances; -- duplicate of 20260706 policy
DROP POLICY IF EXISTS "legal_acceptances_insert_own"            ON public.user_legal_acceptances; -- acceptance is recorded by the service-role accept-platform-terms edge function

REVOKE INSERT ON public.user_legal_acceptances FROM authenticated;

-- Audit log reads: keep the authenticated SELECT that existed via
-- 20261003000001, but make the predicate the recursion-safe flag helper
-- instead of the now-empty role='platform_admin' population.
DROP POLICY IF EXISTS "platform_admin_audit_log_select" ON public.platform_admin_audit_log;
CREATE POLICY "platform_admin_audit_log_select"
  ON public.platform_admin_audit_log
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 6. Grant cleanup
-- ----------------------------------------------------------------------------
-- CRITICAL (introduced by 011): every authenticated user could read the
-- whole auth.users table (emails, encrypted_password column).
REVOKE SELECT ON auth.users FROM authenticated;

-- ----------------------------------------------------------------------------
-- 7. Restore get_required_terms_status to the original 20260706000000
--    SECURITY DEFINER body (identical signature/RETURNS TABLE/CTE).
--    The 013 INVOKER rewrite is what made accepted users see
--    needs_acceptance=true. Grants: authenticated only.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_required_terms_status()
RETURNS TABLE(
  document_id UUID,
  document_key TEXT,
  version TEXT,
  title TEXT,
  body_markdown TEXT,
  summary_bullets JSONB,
  effective_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  needs_acceptance BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
BEGIN
  RETURN QUERY
  WITH active_document AS (
    SELECT
      ldv.id,
      ldv.document_key,
      ldv.version,
      ldv.title,
      ldv.body_markdown,
      ldv.summary_bullets,
      ldv.effective_at
    FROM public.legal_document_versions ldv
    WHERE ldv.document_key = 'platform_terms'
      AND ldv.is_active = TRUE
    ORDER BY ldv.effective_at DESC, ldv.created_at DESC, ldv.id DESC
    LIMIT 1
  ),
  existing_acceptance AS (
    SELECT ula.document_version_id, MAX(ula.accepted_at) AS accepted_at
    FROM public.user_legal_acceptances ula
    WHERE ula.user_id = v_user_id
    GROUP BY ula.document_version_id
  )
  SELECT
    active_document.id,
    active_document.document_key,
    active_document.version,
    active_document.title,
    active_document.body_markdown,
    active_document.summary_bullets,
    active_document.effective_at,
    existing_acceptance.accepted_at,
    active_document.id IS NULL OR existing_acceptance.accepted_at IS NULL AS needs_acceptance
  FROM active_document
  LEFT JOIN existing_acceptance
    ON existing_acceptance.document_version_id = active_document.id;

  IF NOT FOUND THEN
    RETURN QUERY
    SELECT
      NULL::UUID,
      'platform_terms'::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      NULL::TEXT,
      '[]'::JSONB,
      NULL::TIMESTAMPTZ,
      NULL::TIMESTAMPTZ,
      TRUE;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_required_terms_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_required_terms_status() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_required_terms_status() TO authenticated;

-- ============================================================================
-- 8. Admin RPCs: SECURITY DEFINER + shared flag guard.
--    Every function: guard raises SQLSTATE 42501 when the caller is not a
--    platform admin; search_path pinned to public (auth.* fully qualified);
--    audit inserts use ONLY the real live columns (admin_id, action,
--    target_user_id, target_organization_id, metadata).
--    Grants: authenticated only (PUBLIC + anon execute revoked; Supabase
--    default privileges grant anon EXECUTE directly, so revoking PUBLIC
--    alone is not sufficient).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 8a. log_platform_admin_action (legacy 20261003000001, guard modernized)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_platform_admin_action(
    p_action text,
    p_target_user_id uuid DEFAULT NULL,
    p_target_organization_id uuid DEFAULT NULL,
    p_metadata jsonb DEFAULT NULL
)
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

    INSERT INTO public.platform_admin_audit_log (
        admin_id,
        action,
        target_user_id,
        target_organization_id,
        metadata
    )
    VALUES (
        auth.uid(),
        p_action,
        p_target_user_id,
        p_target_organization_id,
        p_metadata
    );
END;
$$;

REVOKE ALL ON FUNCTION public.log_platform_admin_action(text, uuid, uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.log_platform_admin_action(text, uuid, uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.log_platform_admin_action(text, uuid, uuid, jsonb) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8b. admin_extend_trial (legacy; organizations.trial_ends_at/
--     subscription_status confirmed live)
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

-- ----------------------------------------------------------------------------
-- 8c. admin_free_account (legacy)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_free_account(
    p_organization_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sub record;
    v_previous_status text;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    SELECT id, status, plan
    INTO v_sub
    FROM public.subscriptions
    WHERE organization_id = p_organization_id
    AND status IN ('active', 'trialing', 'past_due')
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_sub IS NULL THEN
        PERFORM public.log_platform_admin_action(
            'free_account_noop',
            NULL,
            p_organization_id,
            jsonb_build_object('reason', 'no_active_subscription')
        );
        RETURN jsonb_build_object('changed', false, 'reason', 'no_active_subscription');
    END IF;

    v_previous_status := v_sub.status;

    UPDATE public.subscriptions
    SET status = 'canceled',
        current_period_end = NULL,
        cancel_at_period_end = false
    WHERE id = v_sub.id;

    UPDATE public.organizations
    SET subscription_status = 'canceled',
        trial_ends_at = NULL
    WHERE id = p_organization_id;

    PERFORM public.log_platform_admin_action(
        'free_account',
        NULL,
        p_organization_id,
        jsonb_build_object(
            'subscription_id', v_sub.id,
            'previous_status', v_previous_status,
            'plan', v_sub.plan
        )
    );

    RETURN jsonb_build_object(
        'changed', true,
        'subscription_id', v_sub.id,
        'previous_status', v_previous_status,
        'new_status', 'canceled'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_free_account(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_free_account(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_free_account(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8d. admin_delete_account (legacy soft delete; flag revoked alongside;
--     primary platform administrator protected)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_account(
    p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile record;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    IF p_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'::uuid THEN
        RAISE EXCEPTION 'Cannot delete the primary platform administrator';
    END IF;

    SELECT id, organization_id
    INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id;

    IF v_profile IS NULL THEN
        RAISE EXCEPTION 'Profile % not found', p_user_id;
    END IF;

    UPDATE public.profiles
    SET deleted_at = now(),
        is_platform_admin = false
    WHERE id = p_user_id;

    PERFORM public.log_platform_admin_action(
        'delete_account',
        p_user_id,
        v_profile.organization_id,
        jsonb_build_object('reason', 'platform_admin_soft_delete')
    );

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'deleted_at', now()
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_account(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_account(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_account(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8e. admin_list_accounts (body per 20261004000010; guard -> flag helper)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_accounts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_agg(
        jsonb_build_object(
            'id', p.id,
            'full_name', p.full_name,
            'email', u.email,
            'organization', o,
            'subscription', s
        ) ORDER BY p.created_at DESC
    ) INTO v_result
    FROM public.profiles p
    JOIN auth.users u ON p.id = u.id
    LEFT JOIN public.organizations o ON p.organization_id = o.id
    LEFT JOIN LATERAL (
        SELECT * FROM public.subscriptions
        WHERE organization_id = o.id
        AND status IN ('active', 'trialing', 'past_due')
        ORDER BY created_at DESC LIMIT 1
    ) s ON true
    WHERE p.deleted_at IS NULL;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8f. admin_get_statistics (platform_admins counted via flag)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_statistics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_orgs int;
    v_total_users int;
    v_active_trials int;
    v_platform_admins int;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_total_orgs FROM public.organizations WHERE deleted_at IS NULL;
    SELECT count(*) INTO v_total_users FROM public.profiles WHERE deleted_at IS NULL;
    SELECT count(*) INTO v_active_trials FROM public.subscriptions WHERE status = 'trialing' AND trial_ends_at > now();
    SELECT count(*) INTO v_platform_admins FROM public.profiles WHERE is_platform_admin AND deleted_at IS NULL;

    RETURN jsonb_build_object(
        'total_organizations', v_total_orgs,
        'total_users', v_total_users,
        'active_trials', v_active_trials,
        'platform_admins', v_platform_admins
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_get_statistics() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8g. admin_set_trial_end_date (011's ON CONFLICT (organization_id) could
--     never run: subscriptions.organization_id has no unique constraint.
--     Rewritten as update-latest-else-insert against the live schema.)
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

    -- Lock the organization before checking for a subscription. Concurrent
    -- first-time trial updates must not create duplicate subscription rows.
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
-- 8h. admin_delete_organization (org soft delete; deleted_at confirmed live)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_organization(p_organization_id uuid)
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

    UPDATE public.organizations SET deleted_at = now() WHERE id = p_organization_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization not found';
    END IF;

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_organization_id, metadata
    )
    VALUES (auth.uid(), 'delete_organization', p_organization_id, '{}');

END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_organization(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_delete_organization(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8i. admin_list_organizations
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_organizations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_agg(
        jsonb_build_object(
            'id', o.id,
            'name', o.name,
            'created_at', o.created_at,
            'user_count', (SELECT count(*) FROM public.profiles p WHERE p.organization_id = o.id AND p.deleted_at IS NULL),
            'subscription', s,
            'owner', (
                SELECT jsonb_build_object('id', p.id, 'full_name', p.full_name, 'email', u.email)
                FROM public.profiles p
                JOIN auth.users u ON p.id = u.id
                WHERE p.organization_id = o.id AND p.role IN ('master_admin', 'admin')
                ORDER BY p.created_at ASC
                LIMIT 1
            )
        ) ORDER BY o.created_at DESC
    ) INTO v_result
    FROM public.organizations o
    LEFT JOIN LATERAL (
        SELECT * FROM public.subscriptions
        WHERE organization_id = o.id
        ORDER BY created_at DESC LIMIT 1
    ) s ON true
    WHERE o.deleted_at IS NULL;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_organizations() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_list_organizations() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_organizations() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8j. admin_list_platform_admins (lists the flag)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_platform_admins()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    RETURN (
        SELECT COALESCE(jsonb_agg(jsonb_build_object(
            'id', p.id,
            'email', u.email,
            'full_name', p.full_name,
            'created_at', p.created_at
        )), '[]'::jsonb)
        FROM public.profiles p
        JOIN auth.users u ON p.id = u.id
        WHERE p.is_platform_admin AND p.deleted_at IS NULL
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_platform_admins() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_list_platform_admins() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_admins() TO authenticated;

-- ----------------------------------------------------------------------------
-- 8k. admin_promote_to_platform_admin (flag-only: org role, membership and
--     ownership preserved; deleted profiles rejected)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_promote_to_platform_admin(p_user_id uuid)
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

    UPDATE public.profiles
    SET is_platform_admin = true, updated_at = now()
    WHERE id = p_user_id AND deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found or already deleted';
    END IF;

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_user_id, metadata
    )
    VALUES (auth.uid(), 'promote_admin', p_user_id, '{}');

END;
$$;

REVOKE ALL ON FUNCTION public.admin_promote_to_platform_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_promote_to_platform_admin(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_promote_to_platform_admin(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8l. admin_delete_platform_admin (revokes the flag ONLY: org role,
--     membership and ownership untouched; primary admin protected)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 8m. admin_promote_by_email (case-insensitive per auth.users lower(email)
--     uniqueness; flag-only promotion; deleted profiles rejected)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_id uuid;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    SELECT u.id INTO v_target_id
    FROM auth.users u
    WHERE lower(u.email) = lower(p_email)
    LIMIT 1;

    IF v_target_id IS NULL THEN
        RAISE EXCEPTION 'No registered user found with email %', p_email;
    END IF;

    UPDATE public.profiles
    SET is_platform_admin = true, updated_at = now()
    WHERE id = v_target_id AND deleted_at IS NULL;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found or deleted';
    END IF;

    INSERT INTO public.platform_admin_audit_log (
        admin_id, action, target_user_id, metadata
    )
    VALUES (
        auth.uid(),
        'promote_admin_by_email',
        v_target_id,
        jsonb_build_object('email', p_email)
    );

END;
$$;

REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Diagnostic RPC: deny client exposure (function kept; no DROP without
--    principal approval). Executable henceforth only by postgres/service_role.
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.admin_debug_auth() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_debug_auth() FROM anon;
REVOKE ALL ON FUNCTION public.admin_debug_auth() FROM authenticated;
