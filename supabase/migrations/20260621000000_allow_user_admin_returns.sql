-- Ensure return transactions are available to user/admin/master_admin roles.
-- Read-only accounts must not be able to execute return_item.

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
  v_user_role public.user_role;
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

  SELECT p.role
  INTO v_user_role
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;

  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'User profile not found';
  END IF;

  IF v_user_role = 'read_only' THEN
    RAISE EXCEPTION 'Read-only users cannot return items';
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
