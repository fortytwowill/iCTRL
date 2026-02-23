-- Enforce trial lifecycle behavior:
-- - Trial caps match Starter (5 users, 200 items)
-- - Provide recipient lookup helper for lifecycle notifications
-- - Persist sent notification events (dedupe)
-- - Schedule daily trial notification dispatcher

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Trial should match Starter limits.
INSERT INTO public.plan_limits (plan, max_users, max_items, max_locations, user_roles, api_access)
VALUES
  ('trial',      5,    200,  NULL, TRUE, FALSE),
  ('starter',    5,    200,  NULL, TRUE, FALSE),
  ('business',   25,   700,  NULL, TRUE, FALSE),
  ('enterprise', NULL, NULL, NULL, TRUE, FALSE)
ON CONFLICT (plan) DO UPDATE SET
  max_users     = EXCLUDED.max_users,
  max_items     = EXCLUDED.max_items,
  max_locations = EXCLUDED.max_locations,
  user_roles    = EXCLUDED.user_roles,
  api_access    = EXCLUDED.api_access;

CREATE TABLE IF NOT EXISTS public.trial_email_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('warning_3d', 'warning_2d', 'warning_1d', 'expired')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, email, notification_type)
);

ALTER TABLE public.trial_email_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "trial_email_notifications_none" ON public.trial_email_notifications;
CREATE POLICY "trial_email_notifications_none"
ON public.trial_email_notifications
FOR ALL
USING (false)
WITH CHECK (false);

REVOKE ALL ON TABLE public.trial_email_notifications FROM anon, authenticated;
GRANT ALL ON TABLE public.trial_email_notifications TO service_role;

CREATE OR REPLACE FUNCTION public.get_org_user_emails(p_org_id UUID)
RETURNS TABLE(
  user_id UUID,
  email TEXT,
  role public.user_role,
  full_name TEXT
)
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    p.id AS user_id,
    u.email::TEXT AS email,
    p.role,
    p.full_name
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.organization_id = p_org_id
    AND u.email_confirmed_at IS NOT NULL
  ORDER BY
    CASE p.role
      WHEN 'master_admin' THEN 0
      WHEN 'admin' THEN 1
      WHEN 'user' THEN 2
      ELSE 3
    END,
    p.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_org_user_emails(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_org_user_emails(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.invoke_trial_lifecycle_notifier()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url TEXT;
BEGIN
  v_url := nullif(current_setting('app.settings.supabase_url', true), '');

  IF v_url IS NULL THEN
    RAISE NOTICE 'invoke_trial_lifecycle_notifier: app.settings.supabase_url not configured';
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_url || '/functions/v1/trial-lifecycle-notifier',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := '{}'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_trial_lifecycle_notifier() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invoke_trial_lifecycle_notifier() TO service_role;

DO $$
DECLARE
  v_job_id BIGINT;
BEGIN
  SELECT j.jobid
  INTO v_job_id
  FROM cron.job j
  WHERE j.jobname = 'trial-lifecycle-notifier-daily'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  -- Runs daily at 08:10 UTC.
  PERFORM cron.schedule(
    'trial-lifecycle-notifier-daily',
    '10 8 * * *',
    $cron$SELECT public.invoke_trial_lifecycle_notifier();$cron$
  );
END;
$$;
