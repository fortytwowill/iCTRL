-- Scheduled downgrade metadata + immediate limit enforcement plan.
-- 1) Add pending downgrade fields to subscriptions.
-- 2) Extend get_org_subscription() with pending downgrade metadata.
-- 3) Add get_limit_enforcement_plan_for_org() + wrapper.
-- 4) Re-point item/profile/invite capacity enforcement to enforcement plan.

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS pending_downgrade_plan TEXT,
  ADD COLUMN IF NOT EXISTS pending_downgrade_effective_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS stripe_schedule_id TEXT;

-- Deterministic org subscription snapshot with pending downgrade metadata.
DROP FUNCTION IF EXISTS public.get_org_subscription();

CREATE OR REPLACE FUNCTION public.get_org_subscription()
RETURNS TABLE (
  plan                          TEXT,
  status                        TEXT,
  trial_ends_at                 TIMESTAMPTZ,
  current_period_end            TIMESTAMPTZ,
  cancel_at_period_end          BOOLEAN,
  migration_addon_status        TEXT,
  migration_addon_tier          TEXT,
  pending_downgrade_plan        TEXT,
  pending_downgrade_effective_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
BEGIN
  SELECT p.organization_id
    INTO v_org_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    s.plan,
    s.status,
    s.trial_ends_at,
    s.current_period_end,
    s.cancel_at_period_end,
    s.migration_addon_status,
    s.migration_addon_tier,
    s.pending_downgrade_plan,
    s.pending_downgrade_effective_at
  FROM public.subscriptions s
  WHERE s.organization_id = v_org_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC, s.id DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_org_subscription() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_limit_enforcement_plan_for_org(p_org_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_effective_plan TEXT;
  v_pending_plan TEXT;
  v_effective_rank INTEGER;
  v_pending_rank INTEGER;
BEGIN
  IF p_org_id IS NULL THEN
    RETURN 'expired';
  END IF;

  v_effective_plan := public.get_effective_plan_for_org(p_org_id);

  SELECT s.pending_downgrade_plan
    INTO v_pending_plan
  FROM public.subscriptions s
  WHERE s.organization_id = p_org_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC, s.id DESC
  LIMIT 1;

  IF v_pending_plan NOT IN ('starter', 'business', 'enterprise') THEN
    RETURN v_effective_plan;
  END IF;

  IF v_effective_plan NOT IN ('starter', 'business', 'enterprise') THEN
    RETURN v_effective_plan;
  END IF;

  v_effective_rank := CASE v_effective_plan
    WHEN 'starter' THEN 1
    WHEN 'business' THEN 2
    WHEN 'enterprise' THEN 3
    ELSE 0
  END;

  v_pending_rank := CASE v_pending_plan
    WHEN 'starter' THEN 1
    WHEN 'business' THEN 2
    WHEN 'enterprise' THEN 3
    ELSE 0
  END;

  IF v_pending_rank > 0 AND v_pending_rank < v_effective_rank THEN
    RETURN v_pending_plan;
  END IF;

  RETURN v_effective_plan;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_limit_enforcement_plan_for_org(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_limit_enforcement_plan()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
BEGIN
  SELECT p.organization_id
    INTO v_org_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN 'pending';
  END IF;

  RETURN public.get_limit_enforcement_plan_for_org(v_org_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_limit_enforcement_plan() TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_item_plan_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_max_items INTEGER;
  v_current_items INTEGER;
BEGIN
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_plan := public.get_limit_enforcement_plan_for_org(NEW.organization_id);

  SELECT pl.max_items
    INTO v_max_items
  FROM public.plan_limits pl
  WHERE pl.plan = v_plan
  LIMIT 1;

  IF v_max_items IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)
    INTO v_current_items
  FROM public.items i
  WHERE i.organization_id = NEW.organization_id;

  IF v_current_items >= v_max_items THEN
    RAISE EXCEPTION 'Plan item limit reached (% items). Upgrade your plan to add more items.', v_max_items;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_item_plan_limit ON public.items;
CREATE TRIGGER trg_enforce_item_plan_limit
  BEFORE INSERT ON public.items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_item_plan_limit();

CREATE OR REPLACE FUNCTION public.enforce_profile_plan_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_max_users INTEGER;
  v_confirmed_users INTEGER;
BEGIN
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_plan := public.get_limit_enforcement_plan_for_org(NEW.organization_id);

  SELECT pl.max_users
    INTO v_max_users
  FROM public.plan_limits pl
  WHERE pl.plan = v_plan
  LIMIT 1;

  IF v_max_users IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)
    INTO v_confirmed_users
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.organization_id = NEW.organization_id
    AND u.email_confirmed_at IS NOT NULL;

  IF v_confirmed_users >= v_max_users THEN
    RAISE EXCEPTION 'Plan user limit reached (% users). Upgrade your plan to add more users.', v_max_users;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_profile_plan_limit ON public.profiles;
CREATE TRIGGER trg_enforce_profile_plan_limit
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_plan_limit();

CREATE OR REPLACE FUNCTION public.invite_user(
  p_email TEXT,
  p_organization_id UUID,
  p_role TEXT DEFAULT 'read_only'
)
RETURNS TABLE(invitation_id UUID, token TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inviter_id UUID;
  v_inviter_org_id UUID;
  v_inviter_role TEXT;
  v_invitation_id UUID;
  v_token TEXT;
  v_email TEXT;
  v_role TEXT;
  v_plan TEXT;
  v_max_users INTEGER;
  v_confirmed_users INTEGER;
  v_pending_invites INTEGER;
BEGIN
  v_email := lower(trim(p_email));
  v_role := lower(trim(p_role));

  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Email is required';
  END IF;

  IF v_role NOT IN ('admin', 'user', 'read_only') THEN
    RAISE EXCEPTION 'Invalid role: %', p_role;
  END IF;

  SELECT p.id, p.organization_id, p.role::TEXT
  INTO v_inviter_id, v_inviter_org_id, v_inviter_role
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_inviter_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF v_inviter_role <> 'master_admin' THEN
    RAISE EXCEPTION 'Only master_admin can invite users';
  END IF;

  IF p_organization_id IS NOT NULL AND p_organization_id <> v_inviter_org_id THEN
    RAISE EXCEPTION 'Cannot invite users to another organization';
  END IF;

  IF v_inviter_org_id IS NULL THEN
    RAISE EXCEPTION 'No organization found for inviter';
  END IF;

  UPDATE public.organization_invitations oi
  SET status = 'expired', updated_at = now()
  WHERE oi.organization_id = v_inviter_org_id
    AND lower(oi.email) = v_email
    AND oi.status = 'pending';

  v_plan := public.get_limit_enforcement_plan_for_org(v_inviter_org_id);

  SELECT pl.max_users
    INTO v_max_users
  FROM public.plan_limits pl
  WHERE pl.plan = v_plan
  LIMIT 1;

  IF v_max_users IS NOT NULL THEN
    SELECT COUNT(*)
      INTO v_confirmed_users
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.organization_id = v_inviter_org_id
      AND u.email_confirmed_at IS NOT NULL;

    SELECT COUNT(*)
      INTO v_pending_invites
    FROM public.organization_invitations oi
    WHERE oi.organization_id = v_inviter_org_id
      AND oi.status = 'pending';

    IF (v_confirmed_users + v_pending_invites) >= v_max_users THEN
      RAISE EXCEPTION 'Plan user limit reached (% users). Upgrade your plan to invite more users.', v_max_users;
    END IF;
  END IF;

  v_token := md5(random()::TEXT || clock_timestamp()::TEXT || coalesce(auth.uid()::TEXT, '') || v_email)
          || md5(txid_current()::TEXT || random()::TEXT || v_email);

  INSERT INTO public.organization_invitations (
    organization_id,
    invited_by,
    email,
    token,
    role,
    status,
    expires_at
  ) VALUES (
    v_inviter_org_id,
    v_inviter_id,
    v_email,
    v_token,
    v_role,
    'pending',
    now() + interval '7 days'
  )
  RETURNING id INTO v_invitation_id;

  RETURN QUERY SELECT v_invitation_id, v_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.invite_user(TEXT, UUID, TEXT) TO authenticated;
