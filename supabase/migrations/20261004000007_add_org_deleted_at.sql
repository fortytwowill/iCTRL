-- Add deleted_at column to organizations for soft-delete support
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- Re-create admin_delete_organization now that the column exists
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
    v_caller_id := auth.uid();
    IF v_caller_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    SELECT role INTO v_caller_role FROM public.profiles WHERE id = v_caller_id;
    IF v_caller_role IS DISTINCT FROM 'platform_admin' THEN
        RAISE EXCEPTION 'Not authorized: platform_admin role required';
    END IF;

    UPDATE public.organizations SET deleted_at = now() WHERE id = p_organization_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Organization not found or already deleted';
    END IF;

    INSERT INTO public.platform_admin_audit_log (admin_id, action, target_type, target_id, details)
    VALUES (v_caller_id, 'delete_organization', 'organization', p_organization_id, '{}');
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_organization(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_organization(uuid) TO authenticated;