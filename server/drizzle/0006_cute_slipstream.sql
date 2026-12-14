ALTER TABLE "bug_reports" ADD COLUMN "screenshot_mime" text;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD COLUMN "screenshot_data" text;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD COLUMN "screenshot_size" integer;