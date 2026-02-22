-- Hotfix: resolve ambiguous column reference in get_organization_users() (SQLSTATE 42702)
-- Cause: output column name "id" in RETURNS TABLE collides with unqualified WHERE id = ...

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

ALTER FUNCTION public.get_organization_users()
  SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;
