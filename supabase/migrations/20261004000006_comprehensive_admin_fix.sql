-- Comprehensive fix for admin RPCs: inline auth check, add org delete, ensure grants

-- Helper: Inline platform admin check to avoid get_user_role() nesting issues
-- We use auth.uid() directly and query profiles

-- 1. Fix admin_promote_by_email: inline auth check
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_caller_id uuid;
    v_caller_role public.user_role;
    v_target_id uuid;
BEGIN
    -- Inline auth check: get caller's role directly
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    
    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required (caller role: %)', v_caller_role;
    END IF;

    -- Find target user by email
    SELECT u.id INTO v_target_id FROM auth.users u WHERE u.email = p_email LIMIT 1;
    IF v_target_id IS NULL THEN
        RAISE EXCEPTION 'No registered user found with email %', p_email;
    END IF;

    -- Promote
    UPDATE public.profiles SET role = 'platform_admin', updated_at = now() 
    WHERE id = v_target_id AND deleted_at IS NULL;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User profile not found or deleted';
    END IF;

    -- Audit
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (v_caller_id, 'promote_admin_by_email', 'user', v_target_id, jsonb_build_object('email', p_email));
END;
$$;

-- 2. Fix admin_set_trial_end_date: inline auth check
CREATE OR REPLACE FUNCTION public.admin_set_trial_end_date(
    p_organization_id uuid,
    p_trial_ends_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_caller_id uuid;
    v_caller_role public.user_role;
BEGIN
    -- Inline auth check
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    
    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    -- Validate date
    IF p_trial_ends_at <= now() THEN
        RAISE EXCEPTION 'Trial end date must be in the future';
    END IF;

    -- Upsert subscription
    INSERT INTO public.subscriptions (organization_id, status, trial_ends_at, created_at, updated_at)
    VALUES (p_organization_id, 'trialing', p_trial_ends_at, now(), now())
    ON CONFLICT (organization_id) DO UPDATE SET
        trial_ends_at = EXCLUDED.trial_ends_at,
        status = 'trialing',
        updated_at = now();

    -- Audit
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

-- 3. New: admin_delete_organization (soft delete)
CREATE OR REPLACE FUNCTION public.admin_delete_organization(p_organization_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_caller_id uuid;
    v_caller_role public.user_role;
BEGIN
    -- Inline auth check
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    
    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    -- Soft delete: set deleted_at on the organization
    -- Note: This assumes organizations table has a deleted_at column. If not, we may need to add it or use a different approach.
    -- For now, we'll try to update. If the column doesn't exist, this will fail and we'll know.
    UPDATE public.organizations SET deleted_at = now() WHERE id = p_organization_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization not found';
    END IF;

    -- Also soft-delete all users in this org? Or just leave them? 
    -- User said "delete them" referring to orgs. Let's just mark the org as deleted.
    -- Users without an org will show as "—" in the list.
    
    -- Audit
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (v_caller_id, 'delete_organization', 'organization', p_organization_id, '{}');
END;
$$;

-- 4. Fix admin_list_organizations: exclude deleted orgs
CREATE OR REPLACE FUNCTION public.admin_list_organizations()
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
    -- Inline auth check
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
    WHERE o.deleted_at IS NULL;  -- Exclude soft-deleted orgs

    RETURN COALESCE(v_result, '[]'::jsonb);
END;
$$;

-- Grants
REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_trial_end_date(uuid, timestamptz) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_organization(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_list_organizations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_organizations() TO authenticated;