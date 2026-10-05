-- ============================================================================
-- 20261005000016_fix_promote_missing_profile.sql
--
-- Fixes "Failed to promote user" error when promoting users who exist in
-- auth.users but lack a profiles row (pre-login, trigger-missed signup, or
-- manual auth creation). Both admin_promote_by_email and
-- admin_promote_to_platform_admin now use INSERT ... ON CONFLICT DO UPDATE
-- instead of bare UPDATE, so promotion succeeds regardless of profile state.
--
-- Root cause: migration 014's promote RPCs did UPDATE public.profiles
-- WHERE id = v_target_id, which returns zero rows when the profile doesn't
-- exist, triggering the NOT FOUND exception.
--
-- Fix: upsert the profile row with is_platform_admin = true, preserving
-- existing organization_id, role, and full_name if the row already exists.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Fix admin_promote_to_platform_admin (flag-only promotion by user ID)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_promote_to_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_profile_exists boolean;
BEGIN
    IF NOT public.is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized: platform admin required'
            USING ERRCODE = '42501';
    END IF;

    -- Verify the user exists in auth.users
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
        RAISE EXCEPTION 'User not found in auth.users';
    END IF;

    -- Check if profile exists and is not deleted
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = p_user_id AND deleted_at IS NULL
    ) INTO v_profile_exists;

    IF NOT v_profile_exists THEN
        -- Profile missing or soft-deleted: create minimal profile with flag
        -- organization_id and role will be populated by handle_new_user on
        -- first login, or remain NULL/'user' default until then
        INSERT INTO public.profiles (id, is_platform_admin, role, full_name)
        VALUES (p_user_id, true, 'user'::public.user_role, NULL)
        ON CONFLICT (id) DO UPDATE
        SET is_platform_admin = true,
            updated_at = now(),
            deleted_at = NULL;  -- un-soft-delete if previously deleted
    ELSE
        -- Profile exists: just set the flag
        UPDATE public.profiles
        SET is_platform_admin = true, updated_at = now()
        WHERE id = p_user_id;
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
-- 2. Fix admin_promote_by_email (flag-only promotion by email)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target_id uuid;
    v_profile_exists boolean;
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

    -- Check if profile exists and is not deleted
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = v_target_id AND deleted_at IS NULL
    ) INTO v_profile_exists;

    IF NOT v_profile_exists THEN
        -- Profile missing or soft-deleted: create minimal profile with flag
        INSERT INTO public.profiles (id, is_platform_admin, role, full_name)
        VALUES (v_target_id, true, 'user'::public.user_role, NULL)
        ON CONFLICT (id) DO UPDATE
        SET is_platform_admin = true,
            updated_at = now(),
            deleted_at = NULL;  -- un-soft-delete if previously deleted
    ELSE
        -- Profile exists: just set the flag
        UPDATE public.profiles
        SET is_platform_admin = true, updated_at = now()
        WHERE id = v_target_id;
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