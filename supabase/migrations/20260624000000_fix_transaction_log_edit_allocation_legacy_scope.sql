-- Fix transaction log edit allocation checks for legacy rows with missing organization_id.
-- Allocation math now includes NULL-organization historical logs when item+project
-- both belong to the editor's organization.

-- Backfill organization_id on legacy transaction logs when possible.
UPDATE public.transaction_logs tl
SET organization_id = i.organization_id
FROM public.items i
WHERE tl.organization_id IS NULL
  AND tl.item_code = i.item_code
  AND i.organization_id IS NOT NULL;

UPDATE public.transaction_logs tl
SET organization_id = p.organization_id
FROM public.projects p
WHERE tl.organization_id IS NULL
  AND tl.project_id = p.project_id
  AND p.organization_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.update_transaction_log(
  p_log_id UUID,
  p_item_code TEXT,
  p_project_id UUID,
  p_quantity INTEGER,
  p_transaction_type TEXT,
  p_entry_type TEXT DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL,
  p_item_category TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_role public.user_role;
  v_log_org_id UUID;
  v_old_item_code TEXT;
  v_old_project_id UUID;
  v_old_quantity INTEGER;
  v_old_transaction_type TEXT;
  v_old_entry_type TEXT;
  v_old_item_amount INTEGER;
  v_new_item_amount INTEGER;
  v_old_effect INTEGER;
  v_new_effect INTEGER;
  v_old_item_base INTEGER;
  v_old_item_final INTEGER;
  v_new_item_final INTEGER;
  v_allocation INTEGER;
  v_new_contribution INTEGER;
  v_normalized_entry_type TEXT;
  v_has_entry_type_enum BOOLEAN;
BEGIN
  IF p_log_id IS NULL THEN
    RAISE EXCEPTION 'Transaction log id is required';
  END IF;

  IF p_item_code IS NULL OR btrim(p_item_code) = '' THEN
    RAISE EXCEPTION 'Item code is required';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF p_transaction_type IS NULL THEN
    RAISE EXCEPTION 'Transaction type is required';
  END IF;

  v_org_id := public.get_current_organization_id();
  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated or no organization assigned';
  END IF;

  SELECT p.role
  INTO v_role
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_role NOT IN ('admin', 'master_admin') THEN
    RAISE EXCEPTION 'Only admin or master_admin can edit transaction logs';
  END IF;

  p_item_code := btrim(p_item_code);
  p_transaction_type := lower(btrim(p_transaction_type));

  IF p_entry_type IS NOT NULL THEN
    p_entry_type := lower(btrim(p_entry_type));
  END IF;

  IF p_transaction_type NOT IN ('checkout', 'restock') THEN
    RAISE EXCEPTION 'Invalid transaction_type: %', p_transaction_type;
  END IF;

  IF p_entry_type IS NULL OR p_entry_type = '' THEN
    v_normalized_entry_type := CASE
      WHEN p_transaction_type = 'checkout' THEN 'checkout'
      ELSE 'restock'
    END;
  ELSE
    v_normalized_entry_type := p_entry_type;
  END IF;

  IF v_normalized_entry_type NOT IN ('added_item', 'restock', 'checkout', 'return') THEN
    RAISE EXCEPTION 'Invalid entry_type: %', v_normalized_entry_type;
  END IF;

  IF p_transaction_type = 'checkout' AND v_normalized_entry_type <> 'checkout' THEN
    RAISE EXCEPTION 'Checkout transactions must use entry_type checkout';
  END IF;

  IF p_transaction_type = 'restock' AND v_normalized_entry_type = 'checkout' THEN
    RAISE EXCEPTION 'Restock transactions cannot use entry_type checkout';
  END IF;

  IF v_normalized_entry_type IN ('checkout', 'return') AND p_project_id IS NULL THEN
    RAISE EXCEPTION 'Project is required for checkout/return transactions';
  END IF;

  IF p_project_id IS NOT NULL THEN
    PERFORM 1
    FROM public.projects pr
    WHERE pr.project_id = p_project_id
      AND pr.organization_id = v_org_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Project not found in organization';
    END IF;
  END IF;

  SELECT
    tl.organization_id,
    tl.item_code,
    tl.project_id,
    tl.quantity,
    tl.transaction_type,
    tl.entry_type::text
  INTO
    v_log_org_id,
    v_old_item_code,
    v_old_project_id,
    v_old_quantity,
    v_old_transaction_type,
    v_old_entry_type
  FROM public.transaction_logs tl
  WHERE tl.id = p_log_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction log not found: %', p_log_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_log_org_id IS NULL THEN
    PERFORM 1
    FROM public.items i
    WHERE i.item_code = v_old_item_code
      AND i.organization_id = v_org_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Transaction log not found: %', p_log_id
        USING ERRCODE = 'P0002';
    END IF;

    IF v_old_project_id IS NOT NULL THEN
      PERFORM 1
      FROM public.projects p
      WHERE p.project_id = v_old_project_id
        AND p.organization_id = v_org_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction log not found: %', p_log_id
          USING ERRCODE = 'P0002';
      END IF;
    END IF;
  ELSIF v_log_org_id <> v_org_id THEN
    RAISE EXCEPTION 'Transaction log not found: %', p_log_id
      USING ERRCODE = 'P0002';
  END IF;

  SELECT i.amount
  INTO v_old_item_amount
  FROM public.items i
  WHERE i.item_code = v_old_item_code
    AND i.organization_id = v_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original item not found: %', v_old_item_code
      USING ERRCODE = 'P0002';
  END IF;

  IF v_old_item_code = p_item_code THEN
    v_new_item_amount := v_old_item_amount;
  ELSE
    SELECT i.amount
    INTO v_new_item_amount
    FROM public.items i
    WHERE i.item_code = p_item_code
      AND i.organization_id = v_org_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Target item not found: %', p_item_code
        USING ERRCODE = 'P0002';
    END IF;
  END IF;

  v_old_effect := CASE
    WHEN v_old_transaction_type = 'checkout' THEN -v_old_quantity
    ELSE v_old_quantity
  END;

  v_new_effect := CASE
    WHEN p_transaction_type = 'checkout' THEN -p_quantity
    ELSE p_quantity
  END;

  IF v_old_item_code = p_item_code THEN
    v_old_item_base := v_old_item_amount - v_old_effect;
    v_new_item_final := v_old_item_base + v_new_effect;

    IF v_new_item_final < 0 THEN
      RAISE EXCEPTION 'Edit would make item stock negative for %. Result: %', p_item_code, v_new_item_final
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.items
    SET amount = v_new_item_final,
        updated_at = now()
    WHERE item_code = p_item_code
      AND organization_id = v_org_id;
  ELSE
    v_old_item_final := v_old_item_amount - v_old_effect;
    v_new_item_final := v_new_item_amount + v_new_effect;

    IF v_old_item_final < 0 THEN
      RAISE EXCEPTION 'Edit would make item stock negative for %. Result: %', v_old_item_code, v_old_item_final
        USING ERRCODE = 'P0001';
    END IF;

    IF v_new_item_final < 0 THEN
      RAISE EXCEPTION 'Edit would make item stock negative for %. Result: %', p_item_code, v_new_item_final
        USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.items
    SET amount = v_old_item_final,
        updated_at = now()
    WHERE item_code = v_old_item_code
      AND organization_id = v_org_id;

    UPDATE public.items
    SET amount = v_new_item_final,
        updated_at = now()
    WHERE item_code = p_item_code
      AND organization_id = v_org_id;
  END IF;

  v_new_contribution := CASE
    WHEN v_normalized_entry_type = 'checkout' THEN p_quantity
    WHEN v_normalized_entry_type = 'return' THEN -p_quantity
    ELSE 0
  END;

  IF p_project_id IS NOT NULL THEN
    SELECT COALESCE(
      SUM(
        CASE
          WHEN tl.entry_type::text = 'checkout'
            OR (tl.entry_type IS NULL AND tl.transaction_type = 'checkout') THEN tl.quantity
          WHEN tl.entry_type::text = 'return' THEN -tl.quantity
          ELSE 0
        END
      ),
      0
    )
    INTO v_allocation
    FROM public.transaction_logs tl
    WHERE (
        tl.organization_id = v_org_id
        OR (
          tl.organization_id IS NULL
          AND EXISTS (
            SELECT 1
            FROM public.items i_scope
            WHERE i_scope.item_code = tl.item_code
              AND i_scope.organization_id = v_org_id
          )
          AND EXISTS (
            SELECT 1
            FROM public.projects p_scope
            WHERE p_scope.project_id = tl.project_id
              AND p_scope.organization_id = v_org_id
          )
        )
      )
      AND tl.item_code = p_item_code
      AND tl.project_id = p_project_id
      AND tl.id <> p_log_id;

    v_allocation := v_allocation + v_new_contribution;

    IF v_allocation < 0 THEN
      RAISE EXCEPTION 'Edit would make allocation negative. Item: %, Project: %, Result: %', p_item_code, p_project_id, v_allocation
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_old_project_id IS NOT NULL
     AND (v_old_project_id <> p_project_id OR v_old_item_code <> p_item_code) THEN
    SELECT COALESCE(
      SUM(
        CASE
          WHEN tl.entry_type::text = 'checkout'
            OR (tl.entry_type IS NULL AND tl.transaction_type = 'checkout') THEN tl.quantity
          WHEN tl.entry_type::text = 'return' THEN -tl.quantity
          ELSE 0
        END
      ),
      0
    )
    INTO v_allocation
    FROM public.transaction_logs tl
    WHERE (
        tl.organization_id = v_org_id
        OR (
          tl.organization_id IS NULL
          AND EXISTS (
            SELECT 1
            FROM public.items i_scope
            WHERE i_scope.item_code = tl.item_code
              AND i_scope.organization_id = v_org_id
          )
          AND EXISTS (
            SELECT 1
            FROM public.projects p_scope
            WHERE p_scope.project_id = tl.project_id
              AND p_scope.organization_id = v_org_id
          )
        )
      )
      AND tl.item_code = v_old_item_code
      AND tl.project_id = v_old_project_id
      AND tl.id <> p_log_id;

    IF v_allocation < 0 THEN
      RAISE EXCEPTION 'Edit would leave invalid negative allocation. Item: %, Project: %, Result: %', v_old_item_code, v_old_project_id, v_allocation
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'transaction_logs'
      AND c.column_name = 'entry_type'
      AND c.udt_name = 'entry_type'
  )
  INTO v_has_entry_type_enum;

  IF v_has_entry_type_enum THEN
    UPDATE public.transaction_logs
    SET item_code = p_item_code,
        project_id = p_project_id,
        quantity = p_quantity,
        transaction_type = p_transaction_type,
        entry_type = v_normalized_entry_type::public.entry_type,
        created_at = COALESCE(p_created_at, created_at),
        organization_id = COALESCE(organization_id, v_org_id)
    WHERE id = p_log_id;
  ELSE
    UPDATE public.transaction_logs
    SET item_code = p_item_code,
        project_id = p_project_id,
        quantity = p_quantity,
        transaction_type = p_transaction_type,
        entry_type = v_normalized_entry_type,
        created_at = COALESCE(p_created_at, created_at),
        organization_id = COALESCE(organization_id, v_org_id)
    WHERE id = p_log_id;
  END IF;

  IF p_item_category IS NOT NULL AND btrim(p_item_category) <> '' THEN
    UPDATE public.items
    SET category = btrim(p_item_category),
        updated_at = now()
    WHERE item_code = p_item_code
      AND organization_id = v_org_id;
  END IF;

  RETURN json_build_object(
    'success', true,
    'log_id', p_log_id,
    'item_code', p_item_code,
    'project_id', p_project_id,
    'quantity', p_quantity,
    'transaction_type', p_transaction_type,
    'entry_type', v_normalized_entry_type
  );
END;
$$;
