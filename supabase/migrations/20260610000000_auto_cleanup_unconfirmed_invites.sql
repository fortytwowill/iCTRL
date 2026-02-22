-- Automatically clean up stale invited accounts that never confirmed email.
-- Policy: delete unconfirmed invited auth users older than N days (default 7).
-- This removes them from organization user lists as profiles cascade on auth.users delete.

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.cleanup_stale_unconfirmed_invited_users(p_older_than_days INTEGER DEFAULT 7)
RETURNS TABLE(deleted_users INTEGER, deleted_invitations INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_deleted_users INTEGER := 0;
  v_deleted_invitations INTEGER := 0;
BEGIN
  IF p_older_than_days < 1 THEN
    RAISE EXCEPTION 'p_older_than_days must be >= 1';
  END IF;

  -- Delete stale unconfirmed invited auth users.
  WITH stale_users AS (
    SELECT u.id
    FROM auth.users u
    WHERE u.email_confirmed_at IS NULL
      AND u.created_at < now() - make_interval(days => p_older_than_days)
      AND COALESCE(NULLIF(TRIM(u.raw_user_meta_data->>'invited_org_id'), ''), '') <> ''
  )
  DELETE FROM auth.users u
  USING stale_users s
  WHERE u.id = s.id;

  GET DIAGNOSTICS v_deleted_users = ROW_COUNT;

  -- Remove expired pending invitations (housekeeping).
  DELETE FROM public.organization_invitations oi
  WHERE oi.status = 'pending'
    AND oi.expires_at < now();

  GET DIAGNOSTICS v_deleted_invitations = ROW_COUNT;

  RETURN QUERY SELECT v_deleted_users, v_deleted_invitations;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_stale_unconfirmed_invited_users(INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_unconfirmed_invited_users(INTEGER) TO service_role;

DO $$
DECLARE
  v_job_id BIGINT;
BEGIN
  SELECT j.jobid
  INTO v_job_id
  FROM cron.job j
  WHERE j.jobname = 'cleanup-stale-unconfirmed-invited-users'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  -- Runs daily at 03:17 UTC.
  PERFORM cron.schedule(
    'cleanup-stale-unconfirmed-invited-users',
    '17 3 * * *',
    $cron$SELECT public.cleanup_stale_unconfirmed_invited_users(7);$cron$
  );
END;
$$;
