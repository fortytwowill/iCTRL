-- Enforce a single immutable master_admin per organization.
-- The organization creator/earliest profile becomes the canonical owner.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Backfill owner_user_id from the earliest profile in each organization.
WITH earliest_profile AS (
  SELECT DISTINCT ON (p.organization_id)
    p.organization_id,
    p.id AS user_id
  FROM public.profiles p
  WHERE p.organization_id IS NOT NULL
  ORDER BY p.organization_id, p.created_at ASC, p.id ASC
)
UPDATE public.organizations o
SET
  owner_user_id = ep.user_id,
  updated_at = NOW()
FROM earliest_profile ep
WHERE o.id = ep.organization_id
  AND (
    o.owner_user_id IS NULL
    OR o.owner_user_id IS DISTINCT FROM ep.user_id
  );

-- The owner is always the only master_admin.
UPDATE public.profiles p
SET
  role = 'master_admin'::public.user_role,
  updated_at = NOW()
FROM public.organizations o
WHERE o.owner_user_id = p.id
  AND p.organization_id = o.id
  AND p.role IS DISTINCT FROM 'master_admin'::public.user_role;

UPDATE public.profiles p
SET
  role = 'admin'::public.user_role,
  updated_at = NOW()
FROM public.organizations o
WHERE p.organization_id = o.id
  AND p.role = 'master_admin'::public.user_role
  AND p.id IS DISTINCT FROM o.owner_user_id;

-- Pending invitations must never assign master_admin.
UPDATE public.organization_invitations
SET
  role = 'admin'::public.user_role,
  updated_at = NOW()
WHERE status = 'pending'
  AND role = 'master_admin'::public.user_role;

CREATE OR REPLACE FUNCTION public.enforce_organization_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.owner_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.owner_user_id IS NOT NULL
     AND NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
  THEN
    RAISE EXCEPTION 'Organization owner cannot be reassigned';
  END IF;

  IF TG_OP = 'UPDATE'
     AND NOT EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE p.id = NEW.owner_user_id
         AND p.organization_id = NEW.id
     )
  THEN
    RAISE EXCEPTION 'Organization owner must belong to the organization';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organizations_enforce_owner ON public.organizations;
CREATE TRIGGER organizations_enforce_owner
  BEFORE INSERT OR UPDATE OF owner_user_id
  ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_organization_owner();

CREATE OR REPLACE FUNCTION public.enforce_single_master_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_owner_user_id UUID;
  old_owner_user_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT o.owner_user_id
      INTO old_owner_user_id
    FROM public.organizations o
    WHERE o.id = OLD.organization_id;

    IF OLD.organization_id IS NOT NULL AND OLD.id = old_owner_user_id THEN
      RAISE EXCEPTION 'Cannot delete the organization owner profile';
    END IF;

    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.organization_id IS NOT NULL THEN
    SELECT o.owner_user_id
      INTO old_owner_user_id
    FROM public.organizations o
    WHERE o.id = OLD.organization_id;

    IF OLD.id = old_owner_user_id
       AND NEW.organization_id IS DISTINCT FROM OLD.organization_id
    THEN
      RAISE EXCEPTION 'Cannot move the organization owner to another organization';
    END IF;
  END IF;

  IF NEW.organization_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT o.owner_user_id
    INTO new_owner_user_id
  FROM public.organizations o
  WHERE o.id = NEW.organization_id;

  IF NEW.id = new_owner_user_id THEN
    IF NEW.role IS DISTINCT FROM 'master_admin'::public.user_role THEN
      RAISE EXCEPTION 'Organization owner must remain master_admin';
    END IF;
  ELSIF NEW.role = 'master_admin'::public.user_role THEN
    RAISE EXCEPTION 'Only the organization owner can be master_admin';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_enforce_single_master_admin ON public.profiles;
CREATE TRIGGER profiles_enforce_single_master_admin
  BEFORE INSERT OR UPDATE OR DELETE
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_single_master_admin();

CREATE OR REPLACE FUNCTION public.update_user_role(
  target_user_id UUID,
  new_role public.user_role
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_user_id UUID := auth.uid();
  current_user_role public.user_role;
  target_organization_id UUID;
  current_organization_id UUID;
  owner_user_id UUID;
BEGIN
  SELECT p.role, p.organization_id
    INTO current_user_role, current_organization_id
  FROM public.profiles p
  WHERE p.id = current_user_id;

  IF current_user_role != 'master_admin' THEN
    RAISE EXCEPTION 'Only master_admin can change user roles';
  END IF;

  SELECT p.organization_id
    INTO target_organization_id
  FROM public.profiles p
  WHERE p.id = target_user_id;

  IF target_organization_id IS NULL THEN
    RAISE EXCEPTION 'User not found in organization';
  END IF;

  IF target_organization_id != current_organization_id THEN
    RAISE EXCEPTION 'Cannot change role of user in different organization';
  END IF;

  IF new_role = 'master_admin'::public.user_role THEN
    RAISE EXCEPTION 'master_admin is reserved for the organization owner';
  END IF;

  SELECT o.owner_user_id
    INTO owner_user_id
  FROM public.organizations o
  WHERE o.id = current_organization_id;

  IF target_user_id = owner_user_id THEN
    RAISE EXCEPTION 'Cannot change the role of the organization owner';
  END IF;

  UPDATE public.profiles
  SET role = new_role, updated_at = NOW()
  WHERE id = target_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_user_as_master_admin(target_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'master_admin is reserved for the organization owner and cannot be reassigned';
END;
$$;

CREATE OR REPLACE FUNCTION public.set_first_user_as_master_admin()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'master_admin is assigned automatically when the organization is created';
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  org_id UUID;
  org_name TEXT;
  invited_org_id UUID;
  invited_role TEXT;
  full_name_value TEXT;
BEGIN
  full_name_value := NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), '');

  invited_org_id := NULL;
  IF NULLIF(TRIM(NEW.raw_user_meta_data->>'invited_org_id'), '') IS NOT NULL THEN
    BEGIN
      invited_org_id := (NEW.raw_user_meta_data->>'invited_org_id')::UUID;
    EXCEPTION WHEN OTHERS THEN
      invited_org_id := NULL;
    END;
  END IF;

  invited_role := LOWER(COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'invited_role'), ''), 'read_only'));
  IF invited_role NOT IN ('admin', 'user', 'read_only') THEN
    invited_role := 'read_only';
  END IF;

  IF invited_org_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.organizations o WHERE o.id = invited_org_id)
  THEN
    INSERT INTO public.profiles (id, organization_id, role, full_name)
    VALUES (
      NEW.id,
      invited_org_id,
      invited_role::public.user_role,
      full_name_value
    );

    RETURN NEW;
  END IF;

  org_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'organization_name'), ''),
    full_name_value,
    split_part(NEW.email, '@', 1),
    'My Organization'
  );

  INSERT INTO public.organizations (name, subscription_status, trial_ends_at, owner_user_id)
  VALUES (org_name, 'pending', NULL, NEW.id)
  RETURNING id INTO org_id;

  INSERT INTO public.profiles (id, organization_id, role, full_name)
  VALUES (
    NEW.id,
    org_id,
    'master_admin'::public.user_role,
    full_name_value
  );

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_trial()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  calling_user_id UUID := auth.uid();
  org_id UUID;
  current_status TEXT;
  owner_user_id UUID;
BEGIN
  IF calling_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT p.organization_id, o.subscription_status, o.owner_user_id
  INTO org_id, current_status, owner_user_id
  FROM public.profiles p
  JOIN public.organizations o ON o.id = p.organization_id
  WHERE p.id = calling_user_id
  LIMIT 1;

  IF org_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No organization found');
  END IF;

  IF calling_user_id IS DISTINCT FROM owner_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only the organization owner can start the trial');
  END IF;

  IF current_status != 'pending' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Trial can only be started once. Your current status is: ' || current_status
    );
  END IF;

  UPDATE public.organizations
  SET
    subscription_status = 'trialing',
    trial_ends_at = NOW() + INTERVAL '14 days',
    updated_at = NOW()
  WHERE id = org_id;

  UPDATE public.profiles
  SET
    role = 'master_admin'::public.user_role,
    updated_at = NOW()
  WHERE id = owner_user_id
    AND organization_id = org_id;

  RETURN jsonb_build_object('success', true, 'trial_ends_at', (NOW() + INTERVAL '14 days')::TEXT);
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_user(
  p_email TEXT,
  p_organization_id UUID DEFAULT NULL,
  p_role TEXT DEFAULT 'read_only'
)
RETURNS TABLE (
  invitation_id UUID,
  invitation_token TEXT
)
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

GRANT EXECUTE ON FUNCTION public.update_user_role(UUID, public.user_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_user(TEXT, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_trial() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_as_master_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_first_user_as_master_admin() TO authenticated;
