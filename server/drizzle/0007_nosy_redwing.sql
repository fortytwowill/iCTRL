-- Backfill check: existing rows must be clean before the new constraints can exist.
-- This runs first so a dirty database fails before any DDL is applied.
DO $$
DECLARE
  bad integer;
BEGIN
  SELECT count(*) INTO bad
  FROM "items" i
  JOIN "vendors" v ON v.id = i.vendor_id
  WHERE v.organization_id <> i.organization_id;
  IF bad > 0 THEN
    RAISE EXCEPTION 'org isolation check failed: % items reference a vendor from another organization; fix them before applying 0007', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM "items" i
  JOIN "locations" l ON l.id = i.location_id
  WHERE l.organization_id <> i.organization_id;
  IF bad > 0 THEN
    RAISE EXCEPTION 'org isolation check failed: % items reference a location from another organization; fix them before applying 0007', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM "transaction_logs" t
  JOIN "projects" p ON p.project_id = t.project_id
  WHERE p.organization_id <> t.organization_id;
  IF bad > 0 THEN
    RAISE EXCEPTION 'org isolation check failed: % transaction_logs reference a project from another organization; fix them before applying 0007', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM "transaction_logs" t
  LEFT JOIN "items" i
    ON i.organization_id = t.organization_id
   AND i.item_code = t.item_code
  WHERE i.id IS NULL;
  IF bad > 0 THEN
    RAISE EXCEPTION 'org isolation check failed: % transaction_logs have no matching item in their organization; fix them before applying 0007', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM (
    SELECT "organization_id", lower("email")
    FROM "invitation"
    WHERE "status" = 'pending'
    GROUP BY 1, 2
    HAVING count(*) > 1
  ) duplicates;
  IF bad > 0 THEN
    RAISE EXCEPTION 'invitation check failed: % organizations/email pairs have duplicate pending invitations; fix them before applying 0007', bad;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_org_pending_email_uidx" ON "invitation" USING btree ("organization_id",lower("email")) WHERE "invitation"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "locations_org_id_uidx" ON "locations" USING btree ("organization_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_org_project_id_uidx" ON "projects" USING btree ("organization_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vendors_org_id_uidx" ON "vendors" USING btree ("organization_id","id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_org_vendor_fk" FOREIGN KEY ("organization_id","vendor_id") REFERENCES "public"."vendors"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_org_location_fk" FOREIGN KEY ("organization_id","location_id") REFERENCES "public"."locations"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_logs" ADD CONSTRAINT "transaction_logs_org_item_fk" FOREIGN KEY ("organization_id","item_code") REFERENCES "public"."items"("organization_id","item_code") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "transaction_logs" ADD CONSTRAINT "transaction_logs_org_project_fk" FOREIGN KEY ("organization_id","project_id") REFERENCES "public"."projects"("organization_id","project_id") ON DELETE no action ON UPDATE no action;
