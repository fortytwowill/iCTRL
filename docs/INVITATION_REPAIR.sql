-- One-off repair script for accounts created from invitations but linked to wrong org/role.
-- Run manually in Supabase SQL Editor after deploying invitation fixes.

-- 1) Preview impacted users (no changes):
WITH ranked_pending AS (
  SELECT
    oi.id AS invitation_id,
    oi.organization_id,
    oi.role AS invited_role,
    oi.email AS invitation_email,
    oi.created_at,
    u.id AS user_id,
    u.email AS auth_email,
    p.organization_id AS current_org_id,
    p.role AS current_role,
    ROW_NUMBER() OVER (
      PARTITION BY u.id
      ORDER BY oi.created_at DESC
    ) AS rn
  FROM public.organization_invitations oi
  JOIN auth.users u
    ON lower(u.email) = lower(oi.email)
  JOIN public.profiles p
    ON p.id = u.id
  WHERE oi.status = 'pending'
)
SELECT
  invitation_id,
  user_id,
  invitation_email,
  auth_email,
  organization_id AS invited_org_id,
  current_org_id,
  invited_role,
  current_role
FROM ranked_pending
WHERE rn = 1
  AND (organization_id <> current_org_id OR invited_role <> current_role::text);

-- 2) Apply repair (changes data):
BEGIN;

WITH ranked_pending AS (
  SELECT
    oi.id AS invitation_id,
    oi.organization_id,
    oi.role AS invited_role,
    u.id AS user_id,
    ROW_NUMBER() OVER (
      PARTITION BY u.id
      ORDER BY oi.created_at DESC
    ) AS rn
  FROM public.organization_invitations oi
  JOIN auth.users u
    ON lower(u.email) = lower(oi.email)
  WHERE oi.status = 'pending'
),
to_fix AS (
  SELECT invitation_id, organization_id, invited_role, user_id
  FROM ranked_pending
  WHERE rn = 1
)
UPDATE public.profiles p
SET
  organization_id = tf.organization_id,
  role = CASE
    WHEN tf.invited_role IN ('read_only', 'user', 'admin', 'master_admin')
      THEN tf.invited_role::public.user_role
    ELSE p.role
  END,
  updated_at = NOW()
FROM to_fix tf
WHERE p.id = tf.user_id;

UPDATE public.organization_invitations oi
SET
  status = 'accepted',
  updated_at = NOW()
WHERE oi.id IN (
  SELECT invitation_id FROM (
    SELECT
      oi2.id AS invitation_id,
      u2.id AS user_id,
      ROW_NUMBER() OVER (
        PARTITION BY u2.id
        ORDER BY oi2.created_at DESC
      ) AS rn
    FROM public.organization_invitations oi2
    JOIN auth.users u2
      ON lower(u2.email) = lower(oi2.email)
    WHERE oi2.status = 'pending'
  ) ranked
  WHERE rn = 1
);

COMMIT;
