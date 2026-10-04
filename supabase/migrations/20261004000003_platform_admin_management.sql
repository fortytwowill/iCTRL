-- Platform Admin Management RPCs

-- List all active platform admins
CREATE OR REPLACE FUNCTION public.admin_list_platform_admins()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized';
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

-- Promote existing user to platform admin by user ID
CREATE OR REPLACE FUNCTION public.admin_promote_to_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized';
    END IF;
    UPDATE public.profiles SET role = 'platform_admin', updated_at = now() WHERE id = p_user_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'User not found or already deleted';
    END IF;
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (auth.uid(), 'promote_admin', 'user', p_user_id, '{}');
END;
$$;

-- Promote existing user to platform admin by email
CREATE OR REPLACE FUNCTION public.admin_promote_by_email(p_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

-- Delete (soft) a platform admin — protected admin cannot be removed
CREATE OR REPLACE FUNCTION public.admin_delete_platform_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF public.get_user_role() IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized';
    END IF;
    IF p_user_id = 'f7b58bef-704e-4f82-9344-85efde3a611f'::uuid THEN
        RAISE EXCEPTION 'Cannot delete the primary platform administrator';
    END IF;
    UPDATE public.profiles SET deleted_at = now(), role = 'user', updated_at = now() WHERE id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Admin not found';
    END IF;
    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (auth.uid(), 'delete_admin', 'user', p_user_id, '{}');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_platform_admins() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_platform_admins() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_promote_to_platform_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_to_platform_admin(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_promote_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_by_email(text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_platform_admin(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_platform_admin(uuid) TO authenticated;