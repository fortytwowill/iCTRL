CREATE INDEX "items_org_location_idx" ON "items" USING btree ("organization_id","location_id");--> statement-breakpoint
CREATE INDEX "items_org_category_idx" ON "items" USING btree ("organization_id","category");--> statement-breakpoint
CREATE INDEX "transaction_logs_org_item_project_idx" ON "transaction_logs" USING btree ("organization_id","item_code","project_id");