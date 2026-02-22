-- ============================================================
-- Migration: Remove personnel feature and project_barcode column
-- Checkout now uses auth.uid() instead of a personnel record.
-- ============================================================

-- 1. Drop the person_id FK constraint from transaction_logs
--    (prevents CASCADE delete of log rows when we drop personnel)
ALTER TABLE public.transaction_logs
  DROP CONSTRAINT IF EXISTS transaction_logs_person_id_fkey;

-- 2. Add user_id referencing profiles (nullable — system events have no user)
ALTER TABLE public.transaction_logs
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

-- 3. Drop person_id column (no longer needed)
ALTER TABLE public.transaction_logs
  DROP COLUMN IF EXISTS person_id;

-- 4. Drop personnel table (safe now — no FK left pointing at it)
DROP TABLE IF EXISTS public.personnel CASCADE;

-- 5. Make project_barcode nullable first (so any in-flight inserts without it
--    won't be rejected), then drop the column entirely.
DO $$
BEGIN
  ALTER TABLE public.projects ALTER COLUMN project_barcode DROP NOT NULL;
EXCEPTION WHEN undefined_column THEN
  NULL; -- column already removed, nothing to do
END;
$$;

ALTER TABLE public.projects
  DROP COLUMN IF EXISTS project_barcode;

-- 6. Replace checkout_item with new 3-parameter signature.
--    Uses SECURITY INVOKER (same as the original) so RLS on items still applies.
--    Explicitly filters by organization_id for belt-and-suspenders safety.
--    Uses auth.uid() for user_id in the log row instead of a personnel FK.
DROP FUNCTION IF EXISTS public.checkout_item(TEXT, INTEGER, UUID, UUID);

CREATE OR REPLACE FUNCTION public.checkout_item(
  p_item_code  TEXT,
  p_quantity   INTEGER,
  p_project_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_current_amount  INTEGER;
  v_new_amount      INTEGER;
  v_log_id          UUID;
  v_org_id          UUID;
BEGIN
  -- Resolve the caller's organisation (same helper the original used)
  v_org_id := public.get_current_organization_id();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated or no organization assigned';
  END IF;

  -- Lock the item row within this org (SELECT FOR UPDATE prevents concurrent checkouts)
  SELECT amount INTO v_current_amount
  FROM public.items
  WHERE item_code       = p_item_code
    AND organization_id = v_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found: %', p_item_code
      USING ERRCODE = 'P0002';
  END IF;

  IF v_current_amount < p_quantity THEN
    RAISE EXCEPTION 'Insufficient stock. Available: %, Requested: %', v_current_amount, p_quantity
      USING ERRCODE = 'P0001';
  END IF;

  -- Atomically decrement stock
  v_new_amount := v_current_amount - p_quantity;
  UPDATE public.items
  SET    amount     = v_new_amount,
         updated_at = NOW()
  WHERE  item_code       = p_item_code
    AND  organization_id = v_org_id;

  -- Write audit log: user_id comes from auth.uid() (no more person_id FK)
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
    'checkout',
    'checkout',
    v_org_id
  )
  RETURNING id INTO v_log_id;

  RETURN json_build_object(
    'success',    TRUE,
    'new_amount', v_new_amount,
    'log_id',     v_log_id
  );
END;
$$;

-- 7. Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION public.checkout_item(TEXT, INTEGER, UUID) TO authenticated;

-- 8. Drop get_or_create_system_personnel (no longer needed)
DROP FUNCTION IF EXISTS public.get_or_create_system_personnel();
