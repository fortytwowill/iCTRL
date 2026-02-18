-- Migration: Fix existing trial accounts
-- 1. Promote the first user of any trialing org from 'user' → 'master_admin'
--    (these accounts went through the old auto-trial trigger before migration 20260227)
-- 2. Re-assign any orphaned items/personnel/etc. to the correct organization
--    when items ended up in the wrong org after the 20260226 data migration

-- ─── 1. Promote trial org owners to master_admin ─────────────────────────────
-- Target: profiles with role = 'user' whose org is in 'trialing' status
-- Strategy: promote the OLDEST profile in each trialing org (the account creator)
WITH trialing_orgs AS (
  SELECT o.id AS org_id
  FROM public.organizations o
  WHERE o.subscription_status = 'trialing'
),
first_users AS (
  SELECT DISTINCT ON (p.organization_id)
    p.id AS profile_id
  FROM public.profiles p
  INNER JOIN trialing_orgs t ON t.org_id = p.organization_id
  WHERE p.role = 'user'
  ORDER BY p.organization_id, p.created_at ASC
)
UPDATE public.profiles
SET
  role       = 'master_admin'::public.user_role,
  updated_at = NOW()
WHERE id IN (SELECT profile_id FROM first_users);

-- ─── 2. Re-assign data rows that have a mismatched organization_id ────────────
-- Problem: migration 20260226 assigned NULL-org items to the FIRST org by date.
-- If the user's real org is different from that "first org", they can't see their data.
--
-- Safe fix: for each table, re-assign rows that belong to an org that has NO profiles
-- (i.e., rows that got assigned to a "ghost" org with no real users) to the correct org.
--
-- Step A: Find orgs that have at least one profile (real orgs)
-- Step B: Find orgs that have DATA but NO profiles (orphaned data orgs)
-- Step C: If there is exactly ONE real org, move all orphaned rows there

DO $$
DECLARE
  real_org_id     UUID;
  real_org_count  INTEGER;
BEGIN
  -- Count real orgs (orgs with at least one profile)
  -- UUID has no MAX(), so use a subquery with ORDER BY + LIMIT instead
  SELECT COUNT(*) INTO real_org_count
  FROM public.organizations o
  WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.organization_id = o.id);

  SELECT o.id INTO real_org_id
  FROM public.organizations o
  WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.organization_id = o.id)
  ORDER BY o.created_at ASC
  LIMIT 1;

  -- Only auto-fix if there's exactly ONE real org (development/single-tenant scenario)
  IF real_org_count = 1 THEN

    -- Re-assign items that belong to an org with no profiles
    UPDATE public.items
    SET organization_id = real_org_id, updated_at = NOW()
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = items.organization_id
      );

    -- Re-assign personnel
    UPDATE public.personnel
    SET organization_id = real_org_id, updated_at = NOW()
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = personnel.organization_id
      );

    -- Re-assign projects
    UPDATE public.projects
    SET organization_id = real_org_id, updated_at = NOW()
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = projects.organization_id
      );

    -- Re-assign categories
    UPDATE public.categories
    SET organization_id = real_org_id, updated_at = NOW()
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = categories.organization_id
      );

    -- Re-assign settings
    UPDATE public.settings
    SET organization_id = real_org_id, updated_at = NOW()
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = settings.organization_id
      );

    -- Re-assign transaction_logs
    UPDATE public.transaction_logs
    SET organization_id = real_org_id
    WHERE organization_id IS DISTINCT FROM real_org_id
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.organization_id = transaction_logs.organization_id
      );

    RAISE NOTICE 'Re-assigned orphaned data rows to org: %', real_org_id;

  ELSIF real_org_count > 1 THEN
    RAISE NOTICE 'Multiple real orgs found (%). Skipping auto-reassign — manual review needed.', real_org_count;
  ELSE
    RAISE NOTICE 'No real orgs found (no orgs with profiles). Nothing to reassign.';
  END IF;
END $$;

-- ─── 3. Also assign any remaining NULL org_id rows to the single real org ─────
DO $$
DECLARE
  real_org_id    UUID;
  real_org_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO real_org_count
  FROM public.organizations o
  WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.organization_id = o.id);

  SELECT o.id INTO real_org_id
  FROM public.organizations o
  WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.organization_id = o.id)
  ORDER BY o.created_at ASC
  LIMIT 1;

  IF real_org_count = 1 THEN
    UPDATE public.items          SET organization_id = real_org_id, updated_at = NOW() WHERE organization_id IS NULL;
    UPDATE public.personnel      SET organization_id = real_org_id, updated_at = NOW() WHERE organization_id IS NULL;
    UPDATE public.projects       SET organization_id = real_org_id, updated_at = NOW() WHERE organization_id IS NULL;
    UPDATE public.categories     SET organization_id = real_org_id, updated_at = NOW() WHERE organization_id IS NULL;
    UPDATE public.settings       SET organization_id = real_org_id, updated_at = NOW() WHERE organization_id IS NULL;
    UPDATE public.transaction_logs SET organization_id = real_org_id WHERE organization_id IS NULL;
  END IF;
END $$;
