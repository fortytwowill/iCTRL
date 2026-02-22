-- Audit hotfix: remove ambiguous identifier usage in RETURNS TABLE RPCs.
-- This prevents PostgREST 42702 runtime errors caused by collisions between
-- output column names (e.g. id, role) and unqualified table columns.

CREATE OR REPLACE FUNCTION public.get_organization_users()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  email TEXT,
  role public.user_role,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
) AS $$
DECLARE
  current_user_id UUID := auth.uid();
  current_organization_id UUID;
BEGIN
  SELECT p.organization_id
  INTO current_organization_id
  FROM public.profiles p
  WHERE p.id = current_user_id;

  IF current_organization_id IS NULL THEN
    RAISE EXCEPTION 'User not associated with any organization';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    u.email,
    p.role,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  JOIN auth.users u ON p.id = u.id
  WHERE p.organization_id = current_organization_id
  ORDER BY p.created_at ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_organization_invitations()
RETURNS TABLE (
  id UUID,
  email TEXT,
  role TEXT,
  status TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  invited_by_name TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    oi.id,
    oi.email,
    oi.role,
    oi.status,
    oi.expires_at,
    oi.created_at,
    p.full_name AS invited_by_name
  FROM public.organization_invitations oi
  JOIN public.profiles p
    ON p.id = oi.invited_by
  WHERE oi.organization_id = (
    SELECT p2.organization_id
    FROM public.profiles p2
    WHERE p2.id = auth.uid()
    LIMIT 1
  )
  ORDER BY oi.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.invite_user(
  p_email TEXT,
  p_organization_id UUID,
  p_role TEXT DEFAULT 'read_only'
)
RETURNS TABLE (invitation_id UUID, token TEXT) AS $$
DECLARE
  v_invitation_id UUID;
  v_token TEXT;
  v_invited_by UUID;
BEGIN
  SELECT p.id
  INTO v_invited_by
  FROM public.profiles p
  WHERE p.id = auth.uid();

  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO public.organization_invitations (
    organization_id,
    invited_by,
    email,
    token,
    role,
    expires_at
  )
  VALUES (
    p_organization_id,
    v_invited_by,
    p_email,
    v_token,
    p_role,
    NOW() + INTERVAL '7 days'
  )
  RETURNING organization_invitations.id
  INTO v_invitation_id;

  RETURN QUERY
  SELECT v_invitation_id, v_token;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.check_organization_name_exists(p_org_name TEXT)
RETURNS TABLE(org_exists BOOLEAN) AS $$
BEGIN
  RETURN QUERY
  SELECT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE LOWER(o.name) = LOWER(p_org_name)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

ALTER FUNCTION public.get_organization_users()
  SET search_path = public;

ALTER FUNCTION public.get_organization_invitations()
  SET search_path = public;

ALTER FUNCTION public.invite_user(TEXT, UUID, TEXT)
  SET search_path = public;

ALTER FUNCTION public.check_organization_name_exists(TEXT)
  SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_organization_invitations() TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_user(TEXT, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_organization_name_exists(TEXT) TO authenticated;
