-- ═══════════════════════════════════════════════════════════════════════════
-- Migration: Security Hardening
-- Date: 2026-03-01
-- Purpose:
--   1. Add RLS policies for the `organizations` table (was unprotected)
--   2. Add RLS policies for the `subscriptions` table (was unprotected)
--   3. Add role-based write guards: only admin/master_admin can DELETE items,
--      personnel, projects, categories, and can modify settings
--   4. Replace the TOCTOU checkout pattern with an atomic Postgres function
--      that uses SELECT FOR UPDATE to prevent race conditions and ensures
--      the stock decrement + transaction_log INSERT happen in one transaction
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. ORGANIZATIONS TABLE ──────────────────────────────────────────────────
-- Enable RLS if not already on
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- Drop any stale policies
DROP POLICY IF EXISTS "Org members can view own org"   ON public.organizations;
DROP POLICY IF EXISTS "Master admin can update own org" ON public.organizations;

-- Users can only read the org they belong to
CREATE POLICY "Org members can view own org" ON public.organizations
  FOR SELECT
  USING (id = public.get_current_organization_id());

-- Only master_admin can update org details (name, etc.)
CREATE POLICY "Master admin can update own org" ON public.organizations
  FOR UPDATE
  USING (
    id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid()
      LIMIT 1
    ) = 'master_admin'
  )
  WITH CHECK (
    id = public.get_current_organization_id()
  );

-- No INSERT / DELETE from client (orgs are created via the signup flow, server-side)

-- ─── 2. SUBSCRIPTIONS TABLE ──────────────────────────────────────────────────
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view own subscription"    ON public.subscriptions;
DROP POLICY IF EXISTS "Admin can manage own subscription"        ON public.subscriptions;

-- All org members can read the subscription (to gate feature access)
CREATE POLICY "Org members can view own subscription" ON public.subscriptions
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

-- Only admin/master_admin can update subscription records from the client.
-- (The Stripe webhook uses the service_role key which bypasses RLS entirely.)
CREATE POLICY "Admin can manage own subscription" ON public.subscriptions
  FOR ALL
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid()
      LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (
    organization_id = public.get_current_organization_id()
  );

-- ─── 3. ROLE-BASED WRITE GUARDS ──────────────────────────────────────────────
-- The existing "Org scoped X" policies use FOR ALL, which lets any org member
-- write. We tighten destructive operations (DELETE) and settings mutations
-- to admin/master_admin only.
--
-- Strategy: drop the current FOR ALL policy and replace with:
--   a) FOR SELECT/INSERT — all org members (existing behaviour)
--   b) FOR UPDATE/DELETE — admin/master_admin only

-- Helper: true if the current user is admin or master_admin in their org
-- (Inline subquery so Postgres can plan it optimally)

-- ── ITEMS ────────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped items" ON public.items;

CREATE POLICY "Org members can read/create items" ON public.items
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Org members can insert items" ON public.items
  FOR INSERT
  WITH CHECK (organization_id = public.get_current_organization_id());

CREATE POLICY "Org members can update items" ON public.items
  FOR UPDATE
  USING (organization_id = public.get_current_organization_id())
  WITH CHECK (organization_id = public.get_current_organization_id());

-- DELETE restricted to admin/master_admin
CREATE POLICY "Admins can delete items" ON public.items
  FOR DELETE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

-- ── PERSONNEL ────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped personnel" ON public.personnel;

CREATE POLICY "Org members can read personnel" ON public.personnel
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can manage personnel" ON public.personnel
  FOR INSERT
  WITH CHECK (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

CREATE POLICY "Admins can update personnel" ON public.personnel
  FOR UPDATE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can delete personnel" ON public.personnel
  FOR DELETE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

-- ── PROJECTS ─────────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped projects" ON public.projects;

CREATE POLICY "Org members can read projects" ON public.projects
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can insert projects" ON public.projects
  FOR INSERT
  WITH CHECK (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

CREATE POLICY "Admins can update projects" ON public.projects
  FOR UPDATE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can delete projects" ON public.projects
  FOR DELETE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

-- ── CATEGORIES ───────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Org scoped categories" ON public.categories;

CREATE POLICY "Org members can read categories" ON public.categories
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can manage categories" ON public.categories
  FOR INSERT
  WITH CHECK (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

CREATE POLICY "Admins can update categories" ON public.categories
  FOR UPDATE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can delete categories" ON public.categories
  FOR DELETE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

-- ── SETTINGS ─────────────────────────────────────────────────────────────────
-- Settings are admin-only for all writes
DROP POLICY IF EXISTS "Org scoped settings" ON public.settings;

CREATE POLICY "Org members can read settings" ON public.settings
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Admins can manage settings" ON public.settings
  FOR INSERT
  WITH CHECK (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  );

CREATE POLICY "Admins can update settings" ON public.settings
  FOR UPDATE
  USING (
    organization_id = public.get_current_organization_id()
    AND (
      SELECT role FROM public.profiles
      WHERE id = auth.uid() LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = public.get_current_organization_id());

-- ── TRANSACTION LOGS ─────────────────────────────────────────────────────────
-- All org members can read; all org members can insert (checkout events).
-- Nobody can update or delete logs — they are append-only audit records.
DROP POLICY IF EXISTS "Org scoped transaction_logs" ON public.transaction_logs;

CREATE POLICY "Org members can read transaction_logs" ON public.transaction_logs
  FOR SELECT
  USING (organization_id = public.get_current_organization_id());

CREATE POLICY "Org members can insert transaction_logs" ON public.transaction_logs
  FOR INSERT
  WITH CHECK (organization_id = public.get_current_organization_id());

-- No UPDATE or DELETE policies → logs are immutable from the client.

-- ─── 4. ATOMIC CHECKOUT FUNCTION ─────────────────────────────────────────────
-- Replaces the two-step read→write pattern in useInventory.ts that was
-- vulnerable to race conditions (TOCTOU). Uses SELECT FOR UPDATE to lock
-- the row, then decrements and writes the log — all in one transaction.
CREATE OR REPLACE FUNCTION public.checkout_item(
  p_item_code  TEXT,
  p_quantity   INTEGER,
  p_person_id  UUID,
  p_project_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY INVOKER  -- runs as the calling user, so RLS still applies
AS $$
DECLARE
  v_item        RECORD;
  v_new_amount  INTEGER;
  v_log_id      UUID;
  v_org_id      UUID;
BEGIN
  -- Resolve the caller's organization
  v_org_id := public.get_current_organization_id();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated or no organization assigned';
  END IF;

  -- Lock the target row for this transaction to prevent concurrent checkouts
  SELECT item_code, amount
  INTO   v_item
  FROM   public.items
  WHERE  item_code      = p_item_code
    AND  organization_id = v_org_id
  FOR UPDATE;  -- row-level lock: no other transaction can modify this row until we commit

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found: %', p_item_code
      USING ERRCODE = 'P0002';
  END IF;

  IF v_item.amount < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock. Available: %, Requested: %', v_item.amount, p_quantity
      USING ERRCODE = 'P0001';
  END IF;

  v_new_amount := v_item.amount - p_quantity;

  -- Atomically decrement stock
  UPDATE public.items
  SET    amount = v_new_amount
  WHERE  item_code      = p_item_code
    AND  organization_id = v_org_id;

  -- Atomically write the audit log (same transaction — either both succeed or both rollback)
  INSERT INTO public.transaction_logs (
    person_id,
    project_id,
    item_code,
    quantity,
    transaction_type,
    entry_type,
    organization_id
  ) VALUES (
    p_person_id,
    p_project_id,
    p_item_code,
    p_quantity,
    'checkout',
    'checkout',
    v_org_id
  )
  RETURNING id INTO v_log_id;

  RETURN json_build_object(
    'success',     true,
    'new_amount',  v_new_amount,
    'log_id',      v_log_id
  );
END;
$$;

-- Grant execute to authenticated users (RLS inside the function still applies)
GRANT EXECUTE ON FUNCTION public.checkout_item(TEXT, INTEGER, UUID, UUID)
  TO authenticated;

-- ─── 5. SYSTEM PERSONNEL UPSERT FUNCTION ─────────────────────────────────────
-- Replaces the check-then-insert race condition in getSystemPersonnel().
-- This function is SECURITY DEFINER so it can always insert the SYSTEM row
-- without being blocked by the admin-only INSERT policy on personnel.
CREATE OR REPLACE FUNCTION public.get_or_create_system_personnel()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER  -- bypasses RLS; safe because we scope to the caller's org
SET search_path = public
AS $$
DECLARE
  v_org_id    UUID;
  v_person_id UUID;
BEGIN
  v_org_id := public.get_current_organization_id();

  -- Upsert the SYSTEM personnel row for this org (atomic — no race condition)
  INSERT INTO public.personnel (name, person_barcode, organization_id)
  VALUES ('System', 'SYSTEM', v_org_id)
  ON CONFLICT (person_barcode, organization_id) DO NOTHING;

  -- Retrieve the id (whether just inserted or already existing)
  SELECT person_id INTO v_person_id
  FROM   public.personnel
  WHERE  person_barcode  = 'SYSTEM'
    AND  organization_id = v_org_id
  LIMIT  1;

  RETURN v_person_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_or_create_system_personnel()
  TO authenticated;
