-- Exclude stale completed invitations from seat enforcement.
-- These rows can remain pending after invite completion edge cases and should
-- not block new invites once the user is already confirmed in the organization.

UPDATE public.organization_invitations oi
SET
  status = 'accepted',
  updated_at = NOW()
FROM auth.users u
JOIN public.profiles p
  ON p.id = u.id
WHERE oi.status = 'pending'
  AND oi.organization_id = p.organization_id
  AND LOWER(oi.email) = LOWER(u.email)
  AND u.email_confirmed_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.invite_user(
  p_email TEXT,
  p_organization_id UUID DEFAULT NULL,
  p_role TEXT DEFAULT 'read_only'
)
RETURNS TABLE (
  invitation_id UUID,
  token TEXT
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
  SET status = 'expired', updated_at = NOW()
  WHERE oi.organization_id = v_inviter_org_id
    AND LOWER(oi.email) = v_email
    AND oi.status = 'pending'
    AND NOT EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.profiles p
        ON p.id = u.id
      WHERE p.organization_id = oi.organization_id
        AND LOWER(u.email) = LOWER(oi.email)
        AND u.email_confirmed_at IS NOT NULL
    );

  UPDATE public.organization_invitations oi
  SET status = 'accepted', updated_at = NOW()
  WHERE oi.organization_id = v_inviter_org_id
    AND LOWER(oi.email) = v_email
    AND oi.status = 'pending'
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.profiles p
        ON p.id = u.id
      WHERE p.organization_id = oi.organization_id
        AND LOWER(u.email) = LOWER(oi.email)
        AND u.email_confirmed_at IS NOT NULL
    );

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
      AND oi.status = 'pending'
      AND NOT EXISTS (
        SELECT 1
        FROM auth.users u
        JOIN public.profiles p
          ON p.id = u.id
        WHERE p.organization_id = oi.organization_id
          AND LOWER(u.email) = LOWER(oi.email)
          AND u.email_confirmed_at IS NOT NULL
      );

    IF (v_confirmed_users + v_pending_invites) >= v_max_users THEN
      RAISE EXCEPTION 'Plan user limit reached (% users). Upgrade your plan to invite more users.', v_max_users;
    END IF;
  END IF;

  v_token := md5(random()::TEXT || clock_timestamp()::TEXT || COALESCE(auth.uid()::TEXT, '') || v_email)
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
    NOW() + interval '7 days'
  )
  RETURNING id INTO v_invitation_id;

  RETURN QUERY SELECT v_invitation_id, v_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.invite_user(TEXT, UUID, TEXT) TO authenticated;
