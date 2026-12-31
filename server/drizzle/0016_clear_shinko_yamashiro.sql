CREATE TABLE "ai_conversation_shares" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"shared_with_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ai_conversations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"owner_user_id" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ai_conversations_org_id_uidx" ON "ai_conversations" USING btree ("organization_id","id");--> statement-breakpoint
CREATE TABLE "ai_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"sequence" integer NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_messages_role_check" CHECK ("ai_messages"."role" IN ('user', 'assistant'))
);
--> statement-breakpoint
CREATE TABLE "ai_usage_monthly" (
	"organization_id" text NOT NULL,
	"month" text NOT NULL,
	"cap" integer DEFAULT 1000000 NOT NULL,
	"reserved_tokens" integer DEFAULT 0 NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"estimated_tokens" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "ai_usage_monthly_organization_id_month_pk" PRIMARY KEY("organization_id","month"),
	CONSTRAINT "ai_usage_monthly_nonnegative_check" CHECK ("ai_usage_monthly"."cap" >= 0 AND "ai_usage_monthly"."reserved_tokens" >= 0 AND "ai_usage_monthly"."input_tokens" >= 0 AND "ai_usage_monthly"."output_tokens" >= 0 AND "ai_usage_monthly"."estimated_tokens" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_conversation_shares" ADD CONSTRAINT "ai_conversation_shares_shared_with_user_id_user_id_fk" FOREIGN KEY ("shared_with_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversation_shares" ADD CONSTRAINT "ai_conversation_shares_org_conversation_fk" FOREIGN KEY ("organization_id","conversation_id") REFERENCES "public"."ai_conversations"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_org_conversation_fk" FOREIGN KEY ("organization_id","conversation_id") REFERENCES "public"."ai_conversations"("organization_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage_monthly" ADD CONSTRAINT "ai_usage_monthly_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_conversation_shares_conversation_recipient_uidx" ON "ai_conversation_shares" USING btree ("conversation_id","shared_with_user_id");--> statement-breakpoint
CREATE INDEX "ai_conversation_shares_org_recipient_idx" ON "ai_conversation_shares" USING btree ("organization_id","shared_with_user_id");--> statement-breakpoint
CREATE INDEX "ai_conversations_owner_updated_idx" ON "ai_conversations" USING btree ("organization_id","owner_user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ai_messages_conversation_sequence_uidx" ON "ai_messages" USING btree ("conversation_id","sequence");--> statement-breakpoint
CREATE INDEX "ai_messages_org_conversation_sequence_idx" ON "ai_messages" USING btree ("organization_id","conversation_id","sequence");