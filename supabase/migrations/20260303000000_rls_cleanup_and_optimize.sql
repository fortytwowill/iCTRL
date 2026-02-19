-- ═══════════════════════════════════════════════════════════════════════════
-- Migration: RLS Cleanup & Performance Optimization
-- Date: 2026-03-03
-- Fixes:
--   1. Multiple permissive policies — drops ALL old + new duplicate policies
--   2. Auth RLS InitPlan — wraps all function calls in (SELECT ...) so
--      Postgres evaluates them once per query, not once per row
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── ORGANIZATIONS — drop all existing policies ───────────────────────────────
DROP POLICY IF EXISTS "Users can view their organization"   ON public.organizations;
DROP POLICY IF EXISTS "Org members can view own org"        ON public.organizations;
DROP POLICY IF EXISTS "Master admin can update own org"     ON public.organizations;

CREATE POLICY "org_select" ON public.organizations
  FOR SELECT USING (id = (SELECT public.get_current_organization_id()));

CREATE POLICY "org_update_master_admin" ON public.organizations
  FOR UPDATE
  USING (
    id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) = 'master_admin'
  )
  WITH CHECK (id = (SELECT public.get_current_organization_id()));

-- ─── SUBSCRIPTIONS — drop all existing policies ───────────────────────────────
DROP POLICY IF EXISTS "Users can view own subscription"         ON public.subscriptions;
DROP POLICY IF EXISTS "Org members can view own subscription"   ON public.subscriptions;
DROP POLICY IF EXISTS "Admin can manage own subscription"       ON public.subscriptions;

CREATE POLICY "sub_select" ON public.subscriptions
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "sub_admin_all" ON public.subscriptions
  FOR ALL
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

-- ─── ITEMS — drop all existing policies ──────────────────────────────────────
DROP POLICY IF EXISTS "Org items read"                ON public.items;
DROP POLICY IF EXISTS "Org items write"               ON public.items;
DROP POLICY IF EXISTS "Org items update"              ON public.items;
DROP POLICY IF EXISTS "Org items delete"              ON public.items;
DROP POLICY IF EXISTS "Org members can read/create items" ON public.items;
DROP POLICY IF EXISTS "Org members can insert items"  ON public.items;
DROP POLICY IF EXISTS "Org members can update items"  ON public.items;
DROP POLICY IF EXISTS "Admins can delete items"       ON public.items;

CREATE POLICY "items_select" ON public.items
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "items_insert" ON public.items
  FOR INSERT WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "items_update" ON public.items
  FOR UPDATE
  USING (organization_id = (SELECT public.get_current_organization_id()))
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "items_delete" ON public.items
  FOR DELETE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

-- ─── PERSONNEL — drop all existing policies ───────────────────────────────────
DROP POLICY IF EXISTS "Org personnel read"              ON public.personnel;
DROP POLICY IF EXISTS "Org personnel write"             ON public.personnel;
DROP POLICY IF EXISTS "Org personnel update"            ON public.personnel;
DROP POLICY IF EXISTS "Org personnel delete"            ON public.personnel;
DROP POLICY IF EXISTS "Org members can read personnel"  ON public.personnel;
DROP POLICY IF EXISTS "Admins can manage personnel"     ON public.personnel;
DROP POLICY IF EXISTS "Admins can update personnel"     ON public.personnel;
DROP POLICY IF EXISTS "Admins can delete personnel"     ON public.personnel;

CREATE POLICY "personnel_select" ON public.personnel
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "personnel_insert" ON public.personnel
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

CREATE POLICY "personnel_update" ON public.personnel
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "personnel_delete" ON public.personnel
  FOR DELETE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

-- ─── PROJECTS — drop all existing policies ────────────────────────────────────
DROP POLICY IF EXISTS "Org projects read"             ON public.projects;
DROP POLICY IF EXISTS "Org projects write"            ON public.projects;
DROP POLICY IF EXISTS "Org projects update"           ON public.projects;
DROP POLICY IF EXISTS "Org projects delete"           ON public.projects;
DROP POLICY IF EXISTS "Org members can read projects" ON public.projects;
DROP POLICY IF EXISTS "Admins can insert projects"    ON public.projects;
DROP POLICY IF EXISTS "Admins can update projects"    ON public.projects;
DROP POLICY IF EXISTS "Admins can delete projects"    ON public.projects;

CREATE POLICY "projects_select" ON public.projects
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "projects_insert" ON public.projects
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

CREATE POLICY "projects_update" ON public.projects
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "projects_delete" ON public.projects
  FOR DELETE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

-- ─── CATEGORIES — drop all existing policies ──────────────────────────────────
DROP POLICY IF EXISTS "Org categories read"               ON public.categories;
DROP POLICY IF EXISTS "Org categories write"              ON public.categories;
DROP POLICY IF EXISTS "Org categories update"             ON public.categories;
DROP POLICY IF EXISTS "Org categories delete"             ON public.categories;
DROP POLICY IF EXISTS "Org members can read categories"   ON public.categories;
DROP POLICY IF EXISTS "Admins can manage categories"      ON public.categories;
DROP POLICY IF EXISTS "Admins can update categories"      ON public.categories;
DROP POLICY IF EXISTS "Admins can delete categories"      ON public.categories;

CREATE POLICY "categories_select" ON public.categories
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "categories_insert" ON public.categories
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

CREATE POLICY "categories_update" ON public.categories
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "categories_delete" ON public.categories
  FOR DELETE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

-- ─── SETTINGS — drop all existing policies ────────────────────────────────────
DROP POLICY IF EXISTS "Org settings read"             ON public.settings;
DROP POLICY IF EXISTS "Org settings write"            ON public.settings;
DROP POLICY IF EXISTS "Org settings update"           ON public.settings;
DROP POLICY IF EXISTS "Org members can read settings" ON public.settings;
DROP POLICY IF EXISTS "Admins can manage settings"    ON public.settings;
DROP POLICY IF EXISTS "Admins can update settings"    ON public.settings;

CREATE POLICY "settings_select" ON public.settings
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "settings_insert" ON public.settings
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  );

CREATE POLICY "settings_update" ON public.settings
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (SELECT role FROM public.profiles WHERE id = (SELECT auth.uid()) LIMIT 1) IN ('admin','master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

-- ─── TRANSACTION LOGS — drop all existing policies ────────────────────────────
DROP POLICY IF EXISTS "Org logs read"                           ON public.transaction_logs;
DROP POLICY IF EXISTS "Org logs write"                          ON public.transaction_logs;
DROP POLICY IF EXISTS "Org members can read transaction_logs"   ON public.transaction_logs;
DROP POLICY IF EXISTS "Org members can insert transaction_logs" ON public.transaction_logs;

-- Logs are append-only: SELECT + INSERT only, no UPDATE or DELETE
CREATE POLICY "logs_select" ON public.transaction_logs
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "logs_insert" ON public.transaction_logs
  FOR INSERT WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

-- ─── PROFILES — drop all existing policies ────────────────────────────────────
DROP POLICY IF EXISTS "Users can view own profile"   ON public.profiles;
DROP POLICY IF EXISTS "Users can view org profiles"  ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

-- Own profile read — no subquery, no recursion
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT USING (id = (SELECT auth.uid()));

-- Org member read — SECURITY DEFINER function avoids recursion
CREATE POLICY "profiles_select_org" ON public.profiles
  FOR SELECT USING (organization_id = (SELECT public.get_current_organization_id()));

-- Own profile update
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));
