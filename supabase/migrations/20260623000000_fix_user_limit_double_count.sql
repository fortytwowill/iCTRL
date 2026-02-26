-- Fix user seat counting to avoid double-counting invited users.
-- Policy: confirmed users + pending invitations (pending counts once).

-- 1) Enforce active user limit using confirmed users only.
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

-- 2) Recreate invite_user with seat counting that avoids double-counting:
--    confirmed users + pending invites, after expiring same-email pending rows.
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

  -- Replace same-email pending invite instead of counting it twice.
  UPDATE public.organization_invitations oi
  SET status = 'expired', updated_at = now()
  WHERE oi.organization_id = v_inviter_org_id
    AND lower(oi.email) = v_email
    AND oi.status = 'pending';

  v_plan := public.get_effective_plan_for_org(v_inviter_org_id);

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
