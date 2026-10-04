-- Extend Trial with explicit final date (Organization level)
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
    v_admin_role public.user_role;
BEGIN
    -- Verify caller is a platform_admin
    v_admin_role := public.get_user_role();
    IF v_admin_role IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    -- Verify target date is in the future
    IF p_trial_ends_at <= now() THEN
        RAISE EXCEPTION 'Trial end date must be in the future';
    END IF;

    -- Update subscription trial_ends_at
    UPDATE public.subscriptions
    SET trial_ends_at = p_trial_ends_at,
        subscription_status = 'trialing',
        updated_at = now()
    WHERE organization_id = p_organization_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No subscription found for organization %', p_organization_id;
    END IF;

    -- Audit log
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (
        auth.uid(),
        'set_trial_end_date',
        'organization',
        p_organization_id,
        jsonb_build_object('trial_ends_at', p_trial_ends_at)
    );

    RETURN jsonb_build_object('success', true, 'trial_ends_at', p_trial_ends_at);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) TO authenticated;
