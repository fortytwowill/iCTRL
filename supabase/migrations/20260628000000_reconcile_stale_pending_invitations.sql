-- Reconcile invitations that remained pending even though the invited
-- account was already created and assigned to the organization.
UPDATE public.organization_invitations oi
SET status = 'accepted',
    updated_at = NOW()
FROM auth.users u
JOIN public.profiles p ON p.id = u.id
WHERE oi.status = 'pending'
  AND LOWER(oi.email) = LOWER(u.email)
  AND oi.organization_id = p.organization_id
  AND u.email_confirmed_at IS NOT NULL;
