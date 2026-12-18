-- Backfill check: existing rows must be clean before the new constraints exist.
-- This runs first so a dirty database fails before any DDL is applied.
DO $$
DECLARE
  bad integer;
BEGIN
  SELECT count(*) INTO bad
  FROM "session" s
  LEFT JOIN "organization" o ON o.id = s.active_organization_id
  WHERE s.active_organization_id IS NOT NULL
    AND o.id IS NULL;
  IF bad > 0 THEN
    RAISE EXCEPTION 'session check failed: % sessions point at a missing organization; set active_organization_id to null on them before applying 0008', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM (
    SELECT organization_id, name
    FROM "vendors"
    GROUP BY 1, 2
    HAVING count(*) > 1
  ) duplicates;
  IF bad > 0 THEN
    RAISE EXCEPTION 'vendor check failed: % organizations have duplicate vendor names; rename or remove them before applying 0008', bad;
  END IF;

  SELECT count(*) INTO bad
  FROM (
    SELECT organization_id, project_name
    FROM "projects"
    GROUP BY 1, 2
    HAVING count(*) > 1
  ) duplicates;
  IF bad > 0 THEN
    RAISE EXCEPTION 'project check failed: % organizations have duplicate project names; rename or remove them before applying 0008', bad;
  END IF;
END $$;--> statement-breakpoint
DROP INDEX "organization_slug_uidx";--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_active_organization_id_organization_id_fk" FOREIGN KEY ("active_organization_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "projects_org_name_idx" ON "projects" USING btree ("organization_id","project_name");--> statement-breakpoint
CREATE UNIQUE INDEX "vendors_org_name_idx" ON "vendors" USING btree ("organization_id","name");
