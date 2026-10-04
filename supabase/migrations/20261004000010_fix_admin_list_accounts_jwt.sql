-- Fix admin_list_accounts: replace get_user_role() with COALESCE JWT fallback
CREATE OR REPLACE FUNCTION public.admin_list_accounts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_caller_id uuid;
    v_caller_role public.user_role;
    v_result jsonb;
BEGIN
    v_caller_id := COALESCE(
        auth.uid(),
        (current_setting('request.jwt.claims', true)::json->>'sub')::uuid
    );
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

REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts() TO authenticated;