CREATE TABLE "former_members" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "former_members_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "former_members" ADD CONSTRAINT "former_members_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "former_members" ADD CONSTRAINT "former_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "former_members_user_id_idx" ON "former_members" USING btree ("user_id");--> statement-breakpoint
-- People removed before this table existed keep the name they have now.
INSERT INTO "former_members" ("organization_id", "user_id", "name")
SELECT DISTINCT l."organization_id", u."id", u."name"
FROM "transaction_logs" l
JOIN "user" u ON u."id" = l."user_id"
WHERE NOT EXISTS (SELECT 1 FROM "member" m WHERE m."organization_id" = l."organization_id" AND m."user_id" = u."id");
