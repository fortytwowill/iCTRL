-- Platform Admin Support Migration
-- 1. Add 'platform_admin' to user_role enum
-- 2. Add deleted_at to profiles for soft delete
-- 3. Create platform_admin_audit_log table
-- 4. Create security-definer RPCs for admin actions

-- 1. Extend user_role enum
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'platform_admin';

-- 2. Add soft delete column to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_profiles_deleted_at ON public.profiles(deleted_at) WHERE deleted_at IS NOT NULL;

-- 3. Create audit log table
CREATE TABLE IF NOT EXISTS public.platform_admin_audit_log (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action text NOT NULL,
    target_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    target_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_created_at
ON public.platform_admin_audit_log(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_target_user
ON public.platform_admin_audit_log(target_user_id)
WHERE target_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_platform_admin_audit_log_target_org
ON public.platform_admin_audit_log(target_organization_id)
WHERE target_organization_id IS NOT NULL;

ALTER TABLE public.platform_admin_audit_log ENABLE ROW LEVEL SECURITY;

-- Only platform admins can read audit logs
CREATE POLICY "platform_admin_audit_log_select"
ON public.platform_admin_audit_log
FOR SELECT
USING (public.get_user_role() = 'platform_admin');

-- 4. Security Definer RPCs

-- Log Admin Action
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
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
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
GRANT EXECUTE ON FUNCTION public.log_platform_admin_action(text, uuid, uuid, jsonb) TO authenticated;

-- Extend Trial (Organization level)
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
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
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
        NULL, -- target_user_id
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
GRANT EXECUTE ON FUNCTION public.admin_extend_trial(uuid, integer) TO authenticated;

-- Free Account (Cancel Subscription)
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
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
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
GRANT EXECUTE ON FUNCTION public.admin_free_account(uuid) TO authenticated;

-- Delete Account (Soft Delete Profile)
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
    IF public.get_user_role() != 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    SELECT id, organization_id
    INTO v_profile
    FROM public.profiles
    WHERE id = p_user_id;

    IF v_profile IS NULL THEN
        RAISE EXCEPTION 'Profile % not found', p_user_id;
    END IF;

    UPDATE public.profiles
    SET deleted_at = now()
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
GRANT EXECUTE ON FUNCTION public.admin_delete_account(uuid) TO authenticated;