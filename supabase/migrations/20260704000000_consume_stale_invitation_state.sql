-- Repair invited accounts that completed setup but still carry stale pending
-- invitation rows or invite-specific auth metadata.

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
  AND u.email_confirmed_at IS NOT NULL
  AND COALESCE(NULLIF(TRIM(p.full_name), ''), NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), '')) IS NOT NULL;

UPDATE auth.users u
SET
  raw_user_meta_data = jsonb_strip_nulls(
    COALESCE(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
      'invitation_token', NULL,
      'invited_org_id', NULL,
      'invited_org_name', NULL,
      'invited_role', NULL,
      'invited_by_user_id', NULL,
      'invited_by_name', NULL,
      'organization_id', NULL,
      'organization_name', NULL
    )
  ),
  updated_at = NOW()
FROM public.profiles p
WHERE u.id = p.id
  AND NOT EXISTS (
    SELECT 1
    FROM public.organization_invitations oi
    WHERE oi.organization_id = p.organization_id
      AND LOWER(oi.email) = LOWER(u.email)
      AND oi.status = 'pending'
  )
  AND (
    u.raw_user_meta_data ? 'invitation_token'
    OR u.raw_user_meta_data ? 'invited_org_id'
    OR u.raw_user_meta_data ? 'invited_org_name'
    OR u.raw_user_meta_data ? 'invited_role'
    OR u.raw_user_meta_data ? 'invited_by_user_id'
    OR u.raw_user_meta_data ? 'invited_by_name'
    OR u.raw_user_meta_data ? 'organization_id'
    OR u.raw_user_meta_data ? 'organization_name'
  );
