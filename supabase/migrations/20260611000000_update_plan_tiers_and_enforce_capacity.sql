-- Update plan tiers and enforce user/item capacity limits across workflows.

-- 1) Refresh plan limits for current commercial tiers.
INSERT INTO public.plan_limits (plan, max_users, max_items, max_locations, user_roles, api_access)
VALUES
  ('trial',      2,    100,  NULL, TRUE,  FALSE),
  ('starter',    5,    200,  NULL, TRUE,  FALSE),
  ('business',   25,   700,  NULL, TRUE,  FALSE),
  ('enterprise', NULL, NULL, NULL, TRUE,  FALSE)
ON CONFLICT (plan) DO UPDATE SET
  max_users     = EXCLUDED.max_users,
  max_items     = EXCLUDED.max_items,
  max_locations = EXCLUDED.max_locations,
  user_roles    = EXCLUDED.user_roles,
  api_access    = EXCLUDED.api_access;

-- 2) Helper: effective plan for a specific organization.
CREATE OR REPLACE FUNCTION public.get_effective_plan_for_org(p_org_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  org_sub RECORD;
  org_rec RECORD;
BEGIN
  IF p_org_id IS NULL THEN
    RETURN 'expired';
  END IF;

  SELECT s.plan, s.status, s.trial_ends_at
  INTO org_sub
  FROM public.subscriptions s
  WHERE s.organization_id = p_org_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    IF org_sub.status IN ('active', 'past_due') THEN
      RETURN org_sub.plan;
    END IF;
    IF org_sub.status = 'trialing' AND org_sub.trial_ends_at > NOW() THEN
      RETURN 'trial';
    END IF;
  END IF;

  SELECT o.subscription_status, o.trial_ends_at
  INTO org_rec
  FROM public.organizations o
  WHERE o.id = p_org_id;

  IF NOT FOUND THEN
    RETURN 'expired';
  END IF;

  IF org_rec.subscription_status = 'pending' THEN
    RETURN 'pending';
  END IF;

  IF org_rec.subscription_status = 'trialing' AND org_rec.trial_ends_at > NOW() THEN
    RETURN 'trial';
  END IF;

  RETURN 'expired';
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_effective_plan_for_org(UUID) TO authenticated;

-- 3) Enforce item limits at DB level (covers UI + bulk import + API paths).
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

  v_plan := public.get_effective_plan_for_org(NEW.organization_id);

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

-- 4) Enforce active user limits at DB level for profile creation.
CREATE OR REPLACE FUNCTION public.enforce_profile_plan_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_max_users INTEGER;
  v_current_users INTEGER;
BEGIN
  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_plan := public.get_effective_plan_for_org(NEW.organization_id);

  SELECT pl.max_users
    INTO v_max_users
  FROM public.plan_limits pl
  WHERE pl.plan = v_plan
  LIMIT 1;

  IF v_max_users IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)
    INTO v_current_users
  FROM public.profiles p
  WHERE p.organization_id = NEW.organization_id;

  IF v_current_users >= v_max_users THEN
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

-- 5) Recreate invite_user with user-limit enforcement (users + pending invites).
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
  v_current_profiles INTEGER;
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

  v_plan := public.get_effective_plan_for_org(v_inviter_org_id);

  SELECT pl.max_users
    INTO v_max_users
  FROM public.plan_limits pl
  WHERE pl.plan = v_plan
  LIMIT 1;

  IF v_max_users IS NOT NULL THEN
    SELECT COUNT(*) INTO v_current_profiles
    FROM public.profiles p
    WHERE p.organization_id = v_inviter_org_id;

    SELECT COUNT(*) INTO v_pending_invites
    FROM public.organization_invitations oi
    WHERE oi.organization_id = v_inviter_org_id
      AND oi.status = 'pending';

    IF (v_current_profiles + v_pending_invites) >= v_max_users THEN
      RAISE EXCEPTION 'Plan user limit reached (% users). Upgrade your plan to invite more users.', v_max_users;
    END IF;
  END IF;

  UPDATE public.organization_invitations oi
  SET status = 'expired', updated_at = now()
  WHERE oi.organization_id = v_inviter_org_id
    AND lower(oi.email) = v_email
    AND oi.status = 'pending';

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
