-- Ensure Organization Users never includes accounts that still have a pending invitation.
-- Flow enforced:
-- - Pending invitation => shown only in Pending Invitations
-- - Invitation accepted/completed => shown in Organization Users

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
    AND NOT EXISTS (
      SELECT 1
      FROM public.organization_invitations oi
      WHERE oi.organization_id = p.organization_id
        AND LOWER(TRIM(oi.email)) = LOWER(TRIM(u.email))
        AND oi.status = 'pending'
    )
  ORDER BY p.created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;
