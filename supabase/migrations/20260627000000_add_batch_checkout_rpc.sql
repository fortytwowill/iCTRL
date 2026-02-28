-- Atomic batch checkout for scanner multi-item checkout sessions.
CREATE OR REPLACE FUNCTION public.checkout_items_batch(
  p_project_id UUID,
  p_items JSONB
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_entry JSONB;
  v_item_code TEXT;
  v_quantity INTEGER;
  v_log_id UUID;
  v_results JSONB := '[]'::jsonb;
  v_locked_count INTEGER;
  v_expected_count INTEGER;
  v_total_quantity INTEGER := 0;
  v_row RECORD;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one checkout item is required';
  END IF;

  v_org_id := public.get_current_organization_id();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated or no organization assigned';
  END IF;

  PERFORM 1
  FROM public.projects p
  WHERE p.project_id = p_project_id
    AND p.organization_id = v_org_id
    AND COALESCE(p.is_active, TRUE) = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not available for checkout';
  END IF;

  CREATE TEMP TABLE _batch_checkout_items (
    item_code TEXT PRIMARY KEY,
    quantity INTEGER NOT NULL
  ) ON COMMIT DROP;

  FOR v_entry IN
    SELECT value
    FROM jsonb_array_elements(p_items)
  LOOP
    v_item_code := btrim(COALESCE(v_entry->>'item_code', ''));

    IF v_item_code = '' THEN
      RAISE EXCEPTION 'Each checkout item must include an item_code';
    END IF;

    IF COALESCE(jsonb_typeof(v_entry->'quantity'), '') <> 'number' THEN
      RAISE EXCEPTION 'Each checkout item must include a numeric quantity';
    END IF;

    v_quantity := (v_entry->>'quantity')::INTEGER;

    IF v_quantity <= 0 THEN
      RAISE EXCEPTION 'Checkout quantity must be greater than zero for item %', v_item_code;
    END IF;

    BEGIN
      INSERT INTO _batch_checkout_items (item_code, quantity)
      VALUES (v_item_code, v_quantity);
    EXCEPTION
      WHEN unique_violation THEN
        RAISE EXCEPTION 'Duplicate item in batch: %', v_item_code;
    END;
  END LOOP;

  SELECT COUNT(*)
  INTO v_expected_count
  FROM _batch_checkout_items;

  PERFORM 1
  FROM public.items i
  JOIN _batch_checkout_items b ON b.item_code = i.item_code
  WHERE i.organization_id = v_org_id
  FOR UPDATE;

  SELECT COUNT(*)
  INTO v_locked_count
  FROM public.items i
  JOIN _batch_checkout_items b ON b.item_code = i.item_code
  WHERE i.organization_id = v_org_id;

  IF v_locked_count <> v_expected_count THEN
    SELECT b.item_code
    INTO v_item_code
    FROM _batch_checkout_items b
    LEFT JOIN public.items i
      ON i.item_code = b.item_code
     AND i.organization_id = v_org_id
    WHERE i.item_code IS NULL
    LIMIT 1;

    RAISE EXCEPTION 'Item not found: %', v_item_code
      USING ERRCODE = 'P0002';
  END IF;

  SELECT i.item_code, i.amount, b.quantity
  INTO v_row
  FROM public.items i
  JOIN _batch_checkout_items b ON b.item_code = i.item_code
  WHERE i.organization_id = v_org_id
    AND i.amount < b.quantity
  ORDER BY i.item_code
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Insufficient stock for %. Available: %, Requested: %',
      v_row.item_code,
      v_row.amount,
      v_row.quantity
      USING ERRCODE = 'P0001';
  END IF;

  FOR v_row IN
    UPDATE public.items i
    SET amount = i.amount - b.quantity,
        updated_at = NOW()
    FROM _batch_checkout_items b
    WHERE i.item_code = b.item_code
      AND i.organization_id = v_org_id
    RETURNING i.item_code, b.quantity, i.amount AS new_amount
  LOOP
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
      v_row.item_code,
      v_row.quantity,
      'checkout',
      'checkout',
      v_org_id
    )
    RETURNING id INTO v_log_id;

    v_total_quantity := v_total_quantity + v_row.quantity;
    v_results := v_results || jsonb_build_array(
      jsonb_build_object(
        'item_code', v_row.item_code,
        'quantity', v_row.quantity,
        'new_amount', v_row.new_amount,
        'log_id', v_log_id
      )
    );
  END LOOP;

  RETURN json_build_object(
    'success', TRUE,
    'project_id', p_project_id,
    'total_unique_items', v_expected_count,
    'total_quantity', v_total_quantity,
    'results', v_results
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.checkout_items_batch(UUID, JSONB) TO authenticated;
