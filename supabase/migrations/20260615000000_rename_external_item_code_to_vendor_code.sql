-- Rename legacy items column external_item_code -> vendor_code.
-- Kept idempotent so it is safe across existing and fresh environments.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'items'
      AND column_name = 'external_item_code'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'items'
      AND column_name = 'vendor_code'
  ) THEN
    ALTER TABLE public.items
      RENAME COLUMN external_item_code TO vendor_code;
  END IF;
END $$;
