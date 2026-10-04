-- Fix admin_promote_by_email: add auth to search_path for auth.users access
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_user_id uuid;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized';
    END IF;
    SELECT u.id INTO v_user_id FROM auth.users u WHERE u.email = p_email LIMIT 1;
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'No registered user found with email %', p_email;
    END IF;
    UPDATE public.profiles SET role = 'platform_admin', updated_at = now() WHERE id = v_user_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found or deleted';
    END IF;
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (auth.uid(), 'promote_admin_by_email', 'user', v_user_id, jsonb_build_object('email', p_email));
END;
$$;

-- New RPC: List organizations with aggregated data (org-centric view)
CREATE OR REPLACE FUNCTION public.admin_list_organizations()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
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
    ) s ON true;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_list_organizations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_organizations() TO authenticated;