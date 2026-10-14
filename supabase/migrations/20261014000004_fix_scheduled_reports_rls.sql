-- Fix OWASP A01: Add organization scope to scheduled_reports write policy
-- Previous policy allowed users to manage reports from any org they belonged to

DROP POLICY IF EXISTS "Users can manage their own scheduled reports" ON public.scheduled_reports;

CREATE POLICY "Users can manage their own scheduled reports"
  ON public.scheduled_reports
  FOR ALL
  USING (
    user_id = auth.uid()
    AND organization_id = (SELECT organization_id FROM public.profiles WHERE id = auth.uid())
  );