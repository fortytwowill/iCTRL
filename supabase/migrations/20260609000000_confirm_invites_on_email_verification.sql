-- Ensure invitation status transitions to accepted when invited users verify email.

CREATE OR REPLACE FUNCTION public.mark_invitation_accepted_on_confirm()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invited_org_id UUID;
BEGIN
  IF NEW.email_confirmed_at IS NULL OR OLD.email_confirmed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_invited_org_id := NULL;
  IF NULLIF(TRIM(NEW.raw_user_meta_data->>'invited_org_id'), '') IS NOT NULL THEN
    BEGIN
      v_invited_org_id := (NEW.raw_user_meta_data->>'invited_org_id')::UUID;
    EXCEPTION WHEN OTHERS THEN
      v_invited_org_id := NULL;
    END;
  END IF;

  UPDATE public.organization_invitations oi
  SET status = 'accepted', updated_at = NOW()
  WHERE LOWER(oi.email) = LOWER(NEW.email)
    AND oi.status = 'pending'
    AND (v_invited_org_id IS NULL OR oi.organization_id = v_invited_org_id);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_email_confirmed
  AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.mark_invitation_accepted_on_confirm();

-- Backfill existing cases where user already confirmed but invitation stayed pending.
UPDATE public.organization_invitations oi
SET status = 'accepted', updated_at = NOW()
FROM auth.users u
JOIN public.profiles p ON p.id = u.id
WHERE LOWER(oi.email) = LOWER(u.email)
  AND oi.organization_id = p.organization_id
  AND oi.status = 'pending'
  AND u.email_confirmed_at IS NOT NULL;
