-- Backfill invited users who completed registration but were left with
-- auth.users.email_confirmed_at unset, which keeps them out of Organization Users.

UPDATE auth.users u
SET
  email_confirmed_at = COALESCE(u.email_confirmed_at, NOW()),
  updated_at = NOW()
FROM public.profiles p
JOIN public.organization_invitations oi
  ON oi.organization_id = p.organization_id
WHERE u.id = p.id
  AND LOWER(u.email) = LOWER(oi.email)
  AND oi.status = 'accepted'
  AND u.email_confirmed_at IS NULL;
