-- Migration: Use organization_name from signup metadata + add trial tracking
-- Updates the handle_new_user trigger to use the organization_name field
-- provided during sign-up instead of defaulting to the user's full name.

-- 1. Add trial/subscription status to organizations table
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'trialing',
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ;

-- Populate trial_ends_at for any existing orgs that don't have it set
UPDATE public.organizations
SET trial_ends_at = created_at + INTERVAL '14 days'
WHERE trial_ends_at IS NULL;

-- 2. Replace the handle_new_user trigger function to:
--    a) Use organization_name from metadata (falls back to full_name, then 'My Organization')
--    b) Set a 14-day trial period on the new organization
--    c) Keep the user role as 'user' until they subscribe (role promoted by webhook)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  org_id UUID;
  org_name TEXT;
BEGIN
  -- Prefer organization_name from metadata, fall back to full_name, then generic default
  org_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'organization_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    'My Organization'
  );

  INSERT INTO public.organizations (name, subscription_status, trial_ends_at)
  VALUES (org_name, 'trialing', NOW() + INTERVAL '14 days')
  RETURNING id INTO org_id;

  INSERT INTO public.profiles (id, organization_id, role, full_name)
  VALUES (
    NEW.id,
    org_id,
    'user'::public.user_role,
    NEW.raw_user_meta_data->>'full_name'
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Ensure the trigger is still attached (idempotent)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Helper function: check if the current user's org has an active subscription or valid trial
CREATE OR REPLACE FUNCTION public.get_subscription_status()
RETURNS TEXT AS $$
  SELECT subscription_status
  FROM public.organizations
  WHERE id = (
    SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
  )
  LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_trial_ends_at()
RETURNS TIMESTAMPTZ AS $$
  SELECT trial_ends_at
  FROM public.organizations
  WHERE id = (
    SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
  )
  LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;

-- 4. Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_subscription_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_trial_ends_at() TO authenticated;
