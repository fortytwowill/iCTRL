-- Add vendor management and inventory return workflow support.

-- 1) Vendors table
CREATE TABLE IF NOT EXISTS public.vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact_info TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendors_org ON public.vendors(organization_id);
CREATE INDEX IF NOT EXISTS idx_vendors_name ON public.vendors(organization_id, name);

-- Prevent duplicate vendor names inside the same organization
CREATE UNIQUE INDEX IF NOT EXISTS uq_vendors_org_lower_name
  ON public.vendors(organization_id, lower(name));

-- Keep vendor timestamps aligned with the rest of the schema
DROP TRIGGER IF EXISTS update_vendors_updated_at ON public.vendors;
CREATE TRIGGER update_vendors_updated_at
  BEFORE UPDATE ON public.vendors
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vendors_select" ON public.vendors;
DROP POLICY IF EXISTS "vendors_insert" ON public.vendors;
DROP POLICY IF EXISTS "vendors_update" ON public.vendors;
DROP POLICY IF EXISTS "vendors_delete" ON public.vendors;

CREATE POLICY "vendors_select" ON public.vendors
  FOR SELECT
  USING (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "vendors_insert" ON public.vendors
  FOR INSERT
  WITH CHECK (
    organization_id = (SELECT public.get_current_organization_id())
    AND (
      SELECT role
      FROM public.profiles
      WHERE id = (SELECT auth.uid())
      LIMIT 1
    ) IN ('admin', 'master_admin')
  );

CREATE POLICY "vendors_update" ON public.vendors
  FOR UPDATE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (
      SELECT role
      FROM public.profiles
      WHERE id = (SELECT auth.uid())
      LIMIT 1
    ) IN ('admin', 'master_admin')
  )
  WITH CHECK (organization_id = (SELECT public.get_current_organization_id()));

CREATE POLICY "vendors_delete" ON public.vendors
  FOR DELETE
  USING (
    organization_id = (SELECT public.get_current_organization_id())
    AND (
      SELECT role
      FROM public.profiles
      WHERE id = (SELECT auth.uid())
      LIMIT 1
    ) IN ('admin', 'master_admin')
  );

-- 2) Item-to-vendor association
ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.vendors(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_items_vendor_id ON public.items(vendor_id);

-- 3) Return entry type for audit logging
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'entry_type'
  ) THEN
    ALTER TYPE public.entry_type ADD VALUE IF NOT EXISTS 'return';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

-- 4) Atomic return function
CREATE OR REPLACE FUNCTION public.return_item(
  p_item_code TEXT,
  p_project_id UUID,
  p_quantity INTEGER
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_current_amount INTEGER;
  v_allocated INTEGER;
  v_new_amount INTEGER;
  v_remaining_allocation INTEGER;
  v_log_id UUID;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Return quantity must be greater than zero';
  END IF;

  v_org_id := public.get_current_organization_id();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated or no organization assigned';
  END IF;

  PERFORM 1
  FROM public.projects p
  WHERE p.project_id = p_project_id
    AND p.organization_id = v_org_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found in organization';
  END IF;

  SELECT i.amount
  INTO v_current_amount
  FROM public.items i
  WHERE i.item_code = p_item_code
    AND i.organization_id = v_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found: %', p_item_code
      USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(
    SUM(
      CASE
        WHEN tl.entry_type = 'checkout'
          OR (tl.entry_type IS NULL AND tl.transaction_type = 'checkout') THEN tl.quantity
        WHEN tl.entry_type = 'return' THEN -tl.quantity
        ELSE 0
      END
    ),
    0
  )
  INTO v_allocated
  FROM public.transaction_logs tl
  WHERE tl.organization_id = v_org_id
    AND tl.item_code = p_item_code
    AND tl.project_id = p_project_id;

  IF v_allocated < p_quantity THEN
    RAISE EXCEPTION 'Return quantity exceeds allocated quantity. Allocated: %, Requested: %', v_allocated, p_quantity
      USING ERRCODE = 'P0001';
  END IF;

  v_new_amount := v_current_amount + p_quantity;
  v_remaining_allocation := v_allocated - p_quantity;

  UPDATE public.items
  SET amount = v_new_amount,
      updated_at = now()
  WHERE item_code = p_item_code
    AND organization_id = v_org_id;

  INSERT INTO public.transaction_logs (
    user_id,
    project_id,
    item_code,
    quantity,
    transaction_type,
    entry_type,
    organization_id
  ) VALUES (
    auth.uid(),
    p_project_id,
    p_item_code,
    p_quantity,
    'restock',
    'return',
    v_org_id
  )
  RETURNING id INTO v_log_id;

  RETURN json_build_object(
    'success', true,
    'new_amount', v_new_amount,
    'remaining_allocation', v_remaining_allocation,
    'log_id', v_log_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.return_item(TEXT, UUID, INTEGER) TO authenticated;
