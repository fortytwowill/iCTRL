-- Fix get_organization_invitations():
--   1. INNER JOIN → LEFT JOIN on profiles so invitations are never silently
--      dropped if the inviting user's profile is missing.
--   2. Add status = 'pending' filter so only actionable invitations are
--      returned (accepted/expired invitations are not shown in the UI list).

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
  LEFT JOIN public.profiles p
    ON p.id = oi.invited_by
  WHERE oi.organization_id = (
    SELECT p2.organization_id
    FROM public.profiles p2
    WHERE p2.id = auth.uid()
    LIMIT 1
  )
  AND oi.status = 'pending'
  ORDER BY oi.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_organization_invitations() TO authenticated;
