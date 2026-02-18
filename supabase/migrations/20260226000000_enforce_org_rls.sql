-- Migration: Enforce organization-scoped Row Level Security
-- Replaces the permissive "Allow all" policies with per-org data isolation.
-- Also sets automatic organization_id defaults on all tables so frontend
-- inserts never have to explicitly provide the column.

-- ─── 1. Data migration: assign existing NULL org_id rows to the first org ────
-- (Prevents existing data from becoming inaccessible after enforcing RLS)
DO $$
DECLARE
  default_org_id UUID;
BEGIN
  SELECT id INTO default_org_id
  FROM public.organizations
  ORDER BY created_at ASC
  LIMIT 1;

  IF default_org_id IS NOT NULL THEN
    UPDATE public.items          SET organization_id = default_org_id WHERE organization_id IS NULL;
    UPDATE public.personnel      SET organization_id = default_org_id WHERE organization_id IS NULL;
    UPDATE public.projects       SET organization_id = default_org_id WHERE organization_id IS NULL;
    UPDATE public.categories     SET organization_id = default_org_id WHERE organization_id IS NULL;
    UPDATE public.settings       SET organization_id = default_org_id WHERE organization_id IS NULL;
    UPDATE public.transaction_logs SET organization_id = default_org_id WHERE organization_id IS NULL;
  END IF;
END $$;

-- ─── 2. Auto-fill organization_id on INSERT via column DEFAULT ────────────────
-- get_current_organization_id() returns the org of the authenticated user.
-- Any INSERT that omits organization_id will automatically get the right value.
ALTER TABLE public.items
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());
ALTER TABLE public.personnel
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());
ALTER TABLE public.projects
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());
ALTER TABLE public.categories
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());
ALTER TABLE public.settings
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());
ALTER TABLE public.transaction_logs
  ALTER COLUMN organization_id SET DEFAULT (public.get_current_organization_id());

-- ─── 3. Fix barcode uniqueness to be per-org (was globally unique) ────────────
-- Without this, two different orgs cannot have a person/project with the same barcode.
-- Also fixes the "SYSTEM" personnel issue: each org can now have its own SYSTEM entry.
ALTER TABLE public.personnel DROP CONSTRAINT IF EXISTS personnel_person_barcode_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_personnel_barcode_org
  ON public.personnel(person_barcode, organization_id);

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_project_barcode_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_barcode_org
  ON public.projects(project_barcode, organization_id);

-- ─── 4. Helper expression reused in policies ─────────────────────────────────
-- We use a subquery in each policy instead of the RPC so Postgres can inline it.

-- ─── 5. ITEMS ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on items" ON public.items;
CREATE POLICY "Org scoped items" ON public.items
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 6. PERSONNEL ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on personnel" ON public.personnel;
CREATE POLICY "Org scoped personnel" ON public.personnel
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 7. PROJECTS ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on projects" ON public.projects;
CREATE POLICY "Org scoped projects" ON public.projects
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 8. TRANSACTION LOGS ──────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on transaction_logs" ON public.transaction_logs;
CREATE POLICY "Org scoped transaction_logs" ON public.transaction_logs
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 9. CATEGORIES ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on categories" ON public.categories;
CREATE POLICY "Org scoped categories" ON public.categories
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 10. SETTINGS ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow all operations on settings" ON public.settings;
CREATE POLICY "Org scoped settings" ON public.settings
  FOR ALL
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  )
  WITH CHECK (
    organization_id = (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid() LIMIT 1
    )
  );

-- ─── 11. Org-scoped profile viewing (allow admins to see org members) ─────────
-- Keep existing "view own profile" policy, add one for same-org viewing
DROP POLICY IF EXISTS "Users can view org profiles" ON public.profiles;
CREATE POLICY "Users can view org profiles" ON public.profiles
  FOR SELECT
  USING (
    organization_id = (
      SELECT organization_id FROM public.profiles p2
      WHERE p2.id = auth.uid()
      LIMIT 1
    )
  );
