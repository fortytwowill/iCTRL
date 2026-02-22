-- Fix organization_invitations RLS policy org-scoping and reduce duplicate pending invites.

DROP POLICY IF EXISTS "Organization members can view invitations" ON public.organization_invitations;
DROP POLICY IF EXISTS "Master admins can create invitations" ON public.organization_invitations;
DROP POLICY IF EXISTS "Master admins can delete invitations" ON public.organization_invitations;

CREATE POLICY "Organization members can view invitations"
  ON public.organization_invitations
  FOR SELECT
  USING (
    organization_invitations.organization_id = (
      SELECT p.organization_id
      FROM public.profiles p
      WHERE p.id = auth.uid()
      LIMIT 1
    )
  );

CREATE POLICY "Master admins can create invitations"
  ON public.organization_invitations
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'master_admin'
        AND p.organization_id = organization_invitations.organization_id
    )
  );

CREATE POLICY "Master admins can delete invitations"
  ON public.organization_invitations
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'master_admin'
        AND p.organization_id = organization_invitations.organization_id
    )
  );

WITH ranked_pending AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY organization_id, lower(email)
      ORDER BY created_at DESC, id DESC
    ) AS rn
  FROM public.organization_invitations
  WHERE status = 'pending'
)
DELETE FROM public.organization_invitations oi
USING ranked_pending rp
WHERE oi.id = rp.id
  AND rp.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_org_invitations_pending_unique_email_per_org
  ON public.organization_invitations (organization_id, lower(email))
  WHERE status = 'pending';
