CREATE TABLE "transaction_log_history" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid()::text NOT NULL,
	"organization_id" text NOT NULL,
	"log_id" text NOT NULL,
	"operation" text NOT NULL,
	"changed_by" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"old_row" jsonb NOT NULL,
	"new_row" jsonb
);
--> statement-breakpoint
ALTER TABLE "transaction_log_history" ADD CONSTRAINT "transaction_log_history_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transaction_log_history_org_log_idx" ON "transaction_log_history" USING btree ("organization_id","log_id","changed_at");