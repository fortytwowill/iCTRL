-- Diagnostic RPC: verify auth.uid() vs JWT claims extraction in SECURITY DEFINER context
CREATE OR REPLACE FUNCTION public.admin_debug_auth()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_uid_via_auth uuid;
    v_uid_via_jwt text;
    v_role public.user_role;
BEGIN
    -- Method 1: auth.uid()
    v_uid_via_auth := auth.uid();

    -- Method 2: Direct JWT claims extraction
    v_uid_via_jwt := current_setting('request.jwt.claims', true)::json->>'sub';

    -- Try to get role using whichever UID is available
    IF v_uid_via_auth IS NOT NULL THEN
        SELECT role INTO v_role FROM public.profiles WHERE id = v_uid_via_auth;
    ELSIF v_uid_via_jwt IS NOT NULL THEN
        SELECT role INTO v_role FROM public.profiles WHERE id = v_uid_via_jwt::uuid;
    END IF;

    RETURN jsonb_build_object(
        'uid_via_auth', v_uid_via_auth,
        'uid_via_jwt', v_uid_via_jwt,
        'role', v_role,
        'auth_uid_is_null', v_uid_via_auth IS NULL,
        'jwt_uid_is_null', v_uid_via_jwt IS NULL
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_debug_auth() TO authenticated;