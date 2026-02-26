-- Keep Organization Users focused on fully joined accounts.
-- Pending invitations remain visible only via get_organization_invitations().

CREATE OR REPLACE FUNCTION public.get_organization_users()
RETURNS TABLE(
  id UUID,
  full_name TEXT,
  email TEXT,
  role public.user_role,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    u.email::TEXT,
    p.role,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  JOIN auth.users u ON p.id = u.id
  WHERE p.organization_id = (
    SELECT p_self.organization_id
    FROM public.profiles p_self
    WHERE p_self.id = auth.uid()
    LIMIT 1
  )
    AND u.email_confirmed_at IS NOT NULL
  ORDER BY p.created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;
