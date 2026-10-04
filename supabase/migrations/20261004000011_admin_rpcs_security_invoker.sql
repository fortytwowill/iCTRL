-- Fix admin RPC auth: switch from SECURITY DEFINER to SECURITY INVOKER
-- Root cause: both auth.uid() AND current_setting('request.jwt.claims') return NULL
-- inside SECURITY DEFINER in this PostgREST configuration.
-- SECURITY INVOKER runs as the authenticated caller, so auth.uid() works natively.
-- Requires explicit GRANT SELECT on referenced tables to authenticated role.

-- Grant necessary table access to authenticated role for INVOKER context
GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT ON public.organizations TO authenticated;
GRANT SELECT ON public.subscriptions TO authenticated;
GRANT SELECT ON auth.users TO authenticated;
GRANT INSERT ON public.platform_admin_audit_log TO authenticated;
GRANT UPDATE ON public.profiles TO authenticated;
GRANT UPDATE ON public.organizations TO authenticated;
GRANT INSERT ON public.subscriptions TO authenticated;
GRANT UPDATE ON public.subscriptions TO authenticated;

-- 1. admin_promote_by_email
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
 v_target_id uuid;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required (caller role: %)', v_caller_role;
 END IF;

 SELECT u.id INTO v_target_id FROM auth.users u WHERE u.email = p_email LIMIT 1;
 IF v_target_id IS NULL THEN
 RAISE EXCEPTION 'No registered user found with email %', p_email;
 END IF;

 UPDATE public.profiles SET role = 'platform_admin', updated_at = now()
 WHERE id = v_target_id AND deleted_at IS NULL;

 IF NOT FOUND THEN
 RAISE EXCEPTION 'User profile not found or deleted';
 END IF;

 INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
 VALUES (v_caller_id, 'promote_admin_by_email', 'user', v_target_id, jsonb_build_object('email', p_email));
END;
$$;

-- 2. admin_set_trial_end_date
CREATE OR REPLACE FUNCTION public.admin_set_trial_end_date(
 p_organization_id uuid,
 p_trial_ends_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
 END IF;

 IF p_trial_ends_at <= now() THEN
 RAISE EXCEPTION 'Trial end date must be in the future';
 END IF;

 INSERT INTO public.subscriptions (organization_id, status, trial_ends_at, created_at, updated_at)
 VALUES (p_organization_id, 'trialing', p_trial_ends_at, now(), now())
 ON CONFLICT (organization_id) DO UPDATE SET
 trial_ends_at = EXCLUDED.trial_ends_at,
 status = 'trialing',
 updated_at = now();

 INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
 VALUES (
 v_caller_id,
 'set_trial_end_date',
 'organization',
 p_organization_id,
 jsonb_build_object('trial_ends_at', p_trial_ends_at)
 );

 RETURN jsonb_build_object('success', true, 'trial_ends_at', p_trial_ends_at);
END;
$$;

-- 3. admin_delete_organization
CREATE OR REPLACE FUNCTION public.admin_delete_organization(p_organization_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
 END IF;

 UPDATE public.organizations SET deleted_at = now() WHERE id = p_organization_id;

 IF NOT FOUND THEN
 RAISE EXCEPTION 'Organization not found';
 END IF;

 INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
 VALUES (v_caller_id, 'delete_organization', 'organization', p_organization_id, '{}');
END;
$$;

-- 4. admin_list_organizations
CREATE OR REPLACE FUNCTION public.admin_list_organizations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
 v_result jsonb;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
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

-- 5. admin_list_platform_admins
CREATE OR REPLACE FUNCTION public.admin_list_platform_admins()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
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
 WHERE p.role = 'platform_admin' AND p.deleted_at IS NULL
 );
END;
$$;

-- 6. admin_promote_to_platform_admin
CREATE OR REPLACE FUNCTION public.admin_promote_to_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
 END IF;

 UPDATE public.profiles SET role = 'platform_admin', updated_at = now() WHERE id = p_user_id AND deleted_at IS NULL;
 IF NOT FOUND THEN
 RAISE EXCEPTION 'User not found or already deleted';
 END IF;

 INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
 VALUES (v_caller_id, 'promote_admin', 'user', p_user_id, '{}');
END;
$$;

-- 7. admin_delete_platform_admin
CREATE OR REPLACE FUNCTION public.admin_delete_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
 END IF;

 IF p_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'::uuid THEN
 RAISE EXCEPTION 'Cannot delete the primary platform administrator';
 END IF;

 UPDATE public.profiles SET deleted_at = now(), role = 'user', updated_at = now() WHERE id = p_user_id;
 IF NOT FOUND THEN
 RAISE EXCEPTION 'Admin not found';
 END IF;

 INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
 VALUES (v_caller_id, 'delete_admin', 'user', p_user_id, '{}');
END;
$$;

-- 8. admin_get_statistics
CREATE OR REPLACE FUNCTION public.admin_get_statistics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
 v_total_orgs int;
 v_total_users int;
 v_active_trials int;
 v_platform_admins int;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
 END IF;

 SELECT count(*) INTO v_total_orgs FROM public.organizations WHERE deleted_at IS NULL;
 SELECT count(*) INTO v_total_users FROM public.profiles WHERE deleted_at IS NULL;
 SELECT count(*) INTO v_active_trials FROM public.subscriptions WHERE status = 'trialing' AND trial_ends_at > now();
 SELECT count(*) INTO v_platform_admins FROM public.profiles WHERE role = 'platform_admin' AND deleted_at IS NULL;

 RETURN jsonb_build_object(
 'total_organizations', v_total_orgs,
 'total_users', v_total_users,
 'active_trials', v_active_trials,
 'platform_admins', v_platform_admins
 );
END;
$$;

-- 9. admin_list_accounts
CREATE OR REPLACE FUNCTION public.admin_list_accounts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, auth
AS $$
DECLARE
 v_caller_id uuid;
 v_caller_role public.user_role;
 v_result jsonb;
BEGIN
 v_caller_id := auth.uid();
 IF v_caller_id IS NULL THEN
 RAISE EXCEPTION 'Not authenticated';
 END IF;

 SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
 IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
 RAISE EXCEPTION 'Not authorized: platform_admin role required';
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

-- Grants for all RPCs
REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_organization(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_list_organizations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_organizations() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_list_platform_admins() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_admins() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_promote_to_platform_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_to_platform_admin(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_platform_admin(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_statistics() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts() TO authenticated;