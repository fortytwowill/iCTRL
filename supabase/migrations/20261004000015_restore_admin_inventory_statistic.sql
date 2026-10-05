-- Preserve the existing Total Items card with a real platform-wide count.
-- Migration 014 is already applied; keep its role separation and metric keys.
CREATE OR REPLACE FUNCTION public.admin_get_statistics()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Not authorized: platform admin required'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'total_organizations', (SELECT count(*) FROM public.organizations WHERE deleted_at IS NULL),
    'total_users', (SELECT count(*) FROM public.profiles WHERE deleted_at IS NULL),
    'active_trials', (SELECT count(*) FROM public.subscriptions WHERE status = 'trialing' AND trial_ends_at > now()),
    'platform_admins', (SELECT count(*) FROM public.profiles WHERE is_platform_admin AND deleted_at IS NULL),
    'total_items', (
      SELECT count(*) FROM public.items i
      JOIN public.organizations o ON o.id = i.organization_id
      WHERE o.deleted_at IS NULL
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_statistics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_statistics() TO authenticated;
