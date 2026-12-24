CREATE INDEX "bug_reports_org_idx" ON "bug_reports" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "bug_reports_user_id_idx" ON "bug_reports" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "items_vendor_id_idx" ON "items" USING btree ("vendor_id");--> statement-breakpoint
CREATE INDEX "items_location_id_idx" ON "items" USING btree ("location_id");--> statement-breakpoint
CREATE INDEX "transaction_logs_project_id_idx" ON "transaction_logs" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "transaction_logs_user_id_idx" ON "transaction_logs" USING btree ("user_id");
