-- Fix admin_get_statistics to include totalItems and correct user count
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
    v_total_items bigint;
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    SELECT count(*) INTO v_total_orgs FROM public.organizations;
    SELECT count(*) INTO v_active_trials FROM public.subscriptions WHERE status = 'trialing';
    SELECT count(*) INTO v_total_users FROM public.profiles WHERE deleted_at IS NULL;
    SELECT count(*) INTO v_total_items FROM public.items;

    RETURN jsonb_build_object(
        'totalOrgs', v_total_orgs,
        'activeTrials', v_active_trials,
        'totalUsers', v_total_users,
        'totalItems', v_total_items
    );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_statistics() TO authenticated;