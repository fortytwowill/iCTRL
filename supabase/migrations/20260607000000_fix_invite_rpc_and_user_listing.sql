-- Fix user listing RPC type mismatch and invitation status transition behavior

CREATE OR REPLACE FUNCTION public.get_organization_users()
RETURNS TABLE(
  id UUID,
  full_name TEXT,
  email TEXT,
  role public.user_role,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    u.email::TEXT,
    p.role,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  JOIN auth.users u ON p.id = u.id
  WHERE p.organization_id = (
    SELECT organization_id
    FROM public.profiles
    WHERE id = auth.uid()
    LIMIT 1
  )
  ORDER BY p.created_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_organization_users() TO authenticated;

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

    -- Mark invitation accepted only once user email is confirmed.
    IF NEW.email_confirmed_at IS NOT NULL THEN
      UPDATE public.organization_invitations oi
      SET status = 'accepted', updated_at = now()
      WHERE oi.organization_id = invited_org_id
        AND lower(oi.email) = lower(NEW.email)
        AND oi.status = 'pending';
    END IF;

    RETURN NEW;
  END IF;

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
