-- Allow Admin/Master Admin transaction log edits through RLS.
-- Required for update_transaction_log() which uses SELECT ... FOR UPDATE and UPDATE.

DROP POLICY IF EXISTS "logs_update_admin" ON public.transaction_logs;
DROP POLICY IF EXISTS "Org admins can update transaction_logs" ON public.transaction_logs;

CREATE POLICY "logs_update_admin" ON public.transaction_logs
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (
      SELECT role
      FROM public.profiles
      WHERE id = (SELECT auth.uid())
      LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));
