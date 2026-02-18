-- Migration: Subscriptions table for Stripe billing integration

-- 1. Create plan enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'subscription_plan') THEN
    CREATE TYPE public.subscription_plan AS ENUM ('starter', 'business', 'enterprise');
  END IF;
END $$;

-- 2. Create subscriptions table
CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  stripe_customer_id       TEXT        UNIQUE,
  stripe_subscription_id   TEXT        UNIQUE,
  plan                     TEXT        NOT NULL DEFAULT 'starter',   -- starter | business | enterprise
  status                   TEXT        NOT NULL DEFAULT 'trialing',  -- trialing | active | past_due | canceled | unpaid
  trial_ends_at            TIMESTAMPTZ,
  current_period_start     TIMESTAMPTZ,
  current_period_end       TIMESTAMPTZ,
  cancel_at_period_end     BOOLEAN     NOT NULL DEFAULT FALSE,
  -- Migration add-on tracking
  migration_addon_status   TEXT        DEFAULT NULL,                 -- NULL | 'pending_payment' | 'paid' | 'completed'
  migration_addon_tier     TEXT        DEFAULT NULL,                 -- 'tier1' | 'tier2' | 'tier3' | 'custom'
  migration_addon_items    INTEGER     DEFAULT NULL,                 -- actual item count imported
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Index for fast lookup
CREATE INDEX IF NOT EXISTS idx_subscriptions_organization ON public.subscriptions(organization_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_customer ON public.subscriptions(stripe_customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_sub ON public.subscriptions(stripe_subscription_id);

-- 4. Trigger to auto-update updated_at
DROP TRIGGER IF EXISTS update_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER update_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. Enable RLS
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read their own organization's subscription
DROP POLICY IF EXISTS "Users can view own subscription" ON public.subscriptions;
CREATE POLICY "Users can view own subscription" ON public.subscriptions
  FOR SELECT
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- Only service role (Edge Functions) can insert/update subscriptions
-- The webhook Edge Function runs as service_role so it bypasses RLS

-- 6. Helper RPC: get full subscription info for current user's org
CREATE OR REPLACE FUNCTION public.get_org_subscription()
RETURNS TABLE (
  plan                   TEXT,
  status                 TEXT,
  trial_ends_at          TIMESTAMPTZ,
  current_period_end     TIMESTAMPTZ,
  cancel_at_period_end   BOOLEAN,
  migration_addon_status TEXT,
  migration_addon_tier   TEXT
) AS $$
  SELECT
    s.plan,
    s.status,
    s.trial_ends_at,
    s.current_period_end,
    s.cancel_at_period_end,
    s.migration_addon_status,
    s.migration_addon_tier
  FROM public.subscriptions s
  JOIN public.profiles p ON p.organization_id = s.organization_id
  WHERE p.id = auth.uid()
  LIMIT 1;
$$ LANGUAGE SQL SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_org_subscription() TO authenticated;

-- 7. Plan limits reference table (used by frontend + edge functions for enforcement)
CREATE TABLE IF NOT EXISTS public.plan_limits (
  plan         TEXT PRIMARY KEY,
  max_users    INTEGER,          -- NULL = unlimited
  max_items    INTEGER,          -- NULL = unlimited
  max_locations INTEGER,         -- NULL = unlimited
  user_roles   BOOLEAN NOT NULL DEFAULT FALSE,  -- can manage user roles?
  api_access   BOOLEAN NOT NULL DEFAULT FALSE
);

-- Insert plan definitions
INSERT INTO public.plan_limits (plan, max_users, max_items, max_locations, user_roles, api_access)
VALUES
  ('trial',      2,    100, 1,    FALSE, FALSE),
  ('starter',    5,    200, 1,    FALSE, FALSE),
  ('business',   25,   700, 5,    TRUE,  FALSE),
  ('enterprise', NULL, NULL, NULL, TRUE,  TRUE)
ON CONFLICT (plan) DO UPDATE SET
  max_users     = EXCLUDED.max_users,
  max_items     = EXCLUDED.max_items,
  max_locations = EXCLUDED.max_locations,
  user_roles    = EXCLUDED.user_roles,
  api_access    = EXCLUDED.api_access;

-- Enable RLS (read-only for authenticated users)
ALTER TABLE public.plan_limits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view plan limits" ON public.plan_limits;
CREATE POLICY "Anyone can view plan limits" ON public.plan_limits
  FOR SELECT USING (TRUE);

GRANT SELECT ON public.plan_limits TO authenticated;
GRANT ALL ON public.subscriptions TO authenticated;

-- 8. Helper: get effective plan for current user (returns 'trial' if still trialing and no paid sub)
CREATE OR REPLACE FUNCTION public.get_effective_plan()
RETURNS TEXT AS $$
DECLARE
  org_sub RECORD;
  org_rec RECORD;
BEGIN
  -- Check for a paid subscription first
  SELECT s.plan, s.status, s.trial_ends_at
  INTO org_sub
  FROM public.subscriptions s
  JOIN public.profiles p ON p.organization_id = s.organization_id
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF FOUND THEN
    IF org_sub.status IN ('active', 'past_due') THEN
      RETURN org_sub.plan;
    END IF;
    IF org_sub.status = 'trialing' AND org_sub.trial_ends_at > NOW() THEN
      RETURN 'trial';
    END IF;
    RETURN 'expired';
  END IF;

  -- Fall back to organization-level trial tracking
  SELECT subscription_status, trial_ends_at
  INTO org_rec
  FROM public.organizations
  WHERE id = (
    SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
  );

  IF FOUND AND org_rec.subscription_status = 'trialing' AND org_rec.trial_ends_at > NOW() THEN
    RETURN 'trial';
  END IF;

  RETURN 'expired';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.get_effective_plan() TO authenticated;
