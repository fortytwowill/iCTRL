-- Admin List Data Migration
-- 1. Create admin_list_accounts RPC
-- 2. Create admin_get_statistics RPC

-- 1. List Accounts (Profiles + Orgs + Subs)
CREATE OR REPLACE FUNCTION public.admin_list_accounts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result jsonb;
BEGIN
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    SELECT jsonb_agg(
        jsonb_build_object(
            'id', p.id,
            'full_name', p.full_name,
            'email', u.email,
            'organization', o,
            'subscription', s
        )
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
    WHERE p.deleted_at IS NULL
    ORDER BY p.created_at DESC;

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_accounts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_accounts() TO authenticated;

-- 2. Get Statistics
CREATE OR REPLACE FUNCTION public.admin_get_statistics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_total_orgs bigint;
    v_active_trials bigint;
    v_total_users bigint;
BEGIN
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    SELECT count(*) INTO v_total_orgs FROM public.organizations;
    SELECT count(*) INTO v_active_trials FROM public.organizations WHERE subscription_status = 'trialing';
    SELECT count(*) INTO v_total_users FROM public.profiles WHERE deleted_at IS NULL;

    RETURN jsonb_build_object(
        'totalOrgs', v_total_orgs,
        'activeTrials', v_active_trials,
        'totalUsers', v_total_users
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_statistics() TO authenticated;