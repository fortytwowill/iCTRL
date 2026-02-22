-- Fix invitation flow end-to-end
-- 1) Ensure pgcrypto is available
-- 2) Remove dependency on gen_random_bytes() in invite_user token generation
-- 3) Enforce inviter permissions and org scoping in invite_user
-- 4) Make handle_new_user support invited users (join existing org + assigned role)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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

  -- Invalidate existing pending invite(s) for same email in this org
  UPDATE public.organization_invitations oi
  SET status = 'expired', updated_at = now()
  WHERE oi.organization_id = v_inviter_org_id
    AND lower(oi.email) = v_email
    AND oi.status = 'pending';

  -- Extension-free token generation (works even when gen_random_bytes is unavailable)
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

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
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

  -- Invitation-aware path: invited users join an existing org with assigned role
  invited_org_id := NULL;
  IF NULLIF(TRIM(NEW.raw_user_meta_data->>'invited_org_id'), '') IS NOT NULL THEN
    BEGIN
      invited_org_id := (NEW.raw_user_meta_data->>'invited_org_id')::UUID;
    EXCEPTION WHEN OTHERS THEN
      invited_org_id := NULL;
    END;
  END IF;

  invited_role := lower(coalesce(NULLIF(TRIM(NEW.raw_user_meta_data->>'invited_role'), ''), 'read_only'));
  IF invited_role NOT IN ('admin', 'user', 'read_only', 'master_admin') THEN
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

    UPDATE public.organization_invitations oi
    SET status = 'accepted', updated_at = now()
    WHERE oi.organization_id = invited_org_id
      AND lower(oi.email) = lower(NEW.email)
      AND oi.status = 'pending';

    RETURN NEW;
  END IF;

  -- Default signup path: create a new organization + regular user profile
  org_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'organization_name'), ''),
    full_name_value,
    split_part(NEW.email, '@', 1),
    'My Organization'
  );

  INSERT INTO public.organizations (name, subscription_status, trial_ends_at)
  VALUES (org_name, 'pending', NULL)
  RETURNING id INTO org_id;

  INSERT INTO public.profiles (id, organization_id, role, full_name)
  VALUES (
    NEW.id,
    org_id,
    'user'::public.user_role,
    full_name_value
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
