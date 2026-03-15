-- Hide and reconcile stale pending invitation rows once the invited user has
-- already completed registration and joined the organization.

UPDATE public.organization_invitations oi
SET
  status = 'accepted',
  updated_at = NOW()
FROM auth.users u
JOIN public.profiles p
  ON p.id = u.id
WHERE oi.status = 'pending'
  AND oi.organization_id = p.organization_id
  AND LOWER(oi.email) = LOWER(u.email)
  AND u.email_confirmed_at IS NOT NULL;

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
    AND NOT EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.profiles accepted_profile
        ON accepted_profile.id = u.id
      WHERE accepted_profile.organization_id = oi.organization_id
        AND LOWER(u.email) = LOWER(oi.email)
        AND u.email_confirmed_at IS NOT NULL
    )
  ORDER BY oi.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION public.get_organization_invitations() TO authenticated;
