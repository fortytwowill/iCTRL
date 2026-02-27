-- Billing ownership + deterministic subscription resolution hardening.
-- 1) Track billing owner for re-subscribe continuity.
-- 2) Enforce one subscription row per organization.
-- 3) Make subscription RPCs deterministic on latest subscription state.

-- 1) Add billing owner tracking on organizations.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS billing_owner_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

-- Backfill billing owner:
-- - Prefer latest master_admin per org
-- - Fallback to earliest profile in org
WITH latest_master_admin AS (
  SELECT DISTINCT ON (p.organization_id)
    p.organization_id,
    p.id AS user_id
  FROM public.profiles p
  WHERE p.organization_id IS NOT NULL
    AND p.role = 'master_admin'
  ORDER BY p.organization_id, p.updated_at DESC NULLS LAST, p.created_at DESC, p.id
),
earliest_profile AS (
  SELECT DISTINCT ON (p.organization_id)
    p.organization_id,
    p.id AS user_id
  FROM public.profiles p
  WHERE p.organization_id IS NOT NULL
  ORDER BY p.organization_id, p.created_at ASC, p.id
),
resolved_owner AS (
  SELECT
    ep.organization_id,
    COALESCE(lma.user_id, ep.user_id) AS user_id
  FROM earliest_profile ep
  LEFT JOIN latest_master_admin lma
    ON lma.organization_id = ep.organization_id
)
UPDATE public.organizations o
SET
  billing_owner_user_id = ro.user_id,
  updated_at = NOW()
FROM resolved_owner ro
WHERE o.id = ro.organization_id
  AND (
    o.billing_owner_user_id IS NULL
    OR o.billing_owner_user_id IS DISTINCT FROM ro.user_id
  );

-- 2) Ensure one subscription row per organization.
WITH ranked AS (
  SELECT
    s.id,
    ROW_NUMBER() OVER (
      PARTITION BY s.organization_id
      ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC NULLS LAST, s.id DESC
    ) AS rn
  FROM public.subscriptions s
)
DELETE FROM public.subscriptions s
USING ranked r
WHERE s.id = r.id
  AND r.rn > 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'subscriptions_organization_id_key'
      AND conrelid = 'public.subscriptions'::regclass
  ) THEN
    ALTER TABLE public.subscriptions
      ADD CONSTRAINT subscriptions_organization_id_key UNIQUE (organization_id);
  END IF;
END $$;

-- 3) Deterministic org subscription snapshot (latest row wins).
CREATE OR REPLACE FUNCTION public.get_org_subscription()
RETURNS TABLE (
  plan                   TEXT,
  status                 TEXT,
  trial_ends_at          TIMESTAMPTZ,
  current_period_end     TIMESTAMPTZ,
  cancel_at_period_end   BOOLEAN,
  migration_addon_status TEXT,
  migration_addon_tier   TEXT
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
    s.migration_addon_tier
  FROM public.subscriptions s
  WHERE s.organization_id = v_org_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC, s.id DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_org_subscription() TO authenticated;

-- Delegate current-user plan lookup to org-level deterministic resolver.
CREATE OR REPLACE FUNCTION public.get_effective_plan()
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

  RETURN public.get_effective_plan_for_org(v_org_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_effective_plan() TO authenticated;
