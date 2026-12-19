-- Preflight: a case-only collision would fail the index mid-migration; abort
-- first so the schema is never left half-updated.
DO $$
DECLARE
  bad integer;
BEGIN
  SELECT count(*) INTO bad
  FROM (
    SELECT "organization_id", lower("item_code")
    FROM "items"
    GROUP BY 1, 2
    HAVING count(*) > 1
  ) duplicates;
  IF bad > 0 THEN
    RAISE EXCEPTION 'case-insensitive item_code check failed: % organizations have item codes differing only by case; rename them before applying 0009', bad;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "items_org_code_lower_idx" ON "items" USING btree ("organization_id",lower("item_code"));