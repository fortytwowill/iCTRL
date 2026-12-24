import "dotenv/config";
import { asc } from "drizzle-orm";
import { openOwnerDb } from "../server/db/owner.js";
import { categories, organization } from "../server/db/schema.js";

/**
 * Seeds the category list a development database needs.
 *
 * The dashboard's Category filter reads this table, not the free-text category
 * on items, so a freshly migrated database offers no categories at all and the
 * filter looks broken.
 *
 * Seeded into every organisation rather than one guess: the organisation a
 * sign-in starts in is the user's earliest membership, which is not the same as
 * the earliest organisation once there is more than one, and picking wrong
 * would leave the account being used with an empty filter. Safe to re-run.
 */
const CATEGORY_NAMES = ["Adapters", "Cables", "Consumables", "Docks", "Peripherals", "Storage"];

// As the database owner: it seeds every organisation.
const { db } = openOwnerDb();

const orgs = await db
  .select({ id: organization.id, name: organization.name })
  .from(organization)
  .orderBy(asc(organization.createdAt));

if (orgs.length === 0) {
  console.error("No organisation found. Create one via POST /api/auth/organization/create, then re-run.");
  process.exit(1);
}

for (const org of orgs) {
  const inserted = await db
    .insert(categories)
    .values(
      CATEGORY_NAMES.map((name) => ({
        id: crypto.randomUUID(),
        organizationId: org.id,
        name,
      })),
    )
    .onConflictDoNothing({ target: [categories.organizationId, categories.name] })
    .returning({ name: categories.name });

  console.log(
    `Seeded ${inserted.length} of ${CATEGORY_NAMES.length} categories into "${org.name}"` +
      (inserted.length < CATEGORY_NAMES.length ? " (the rest already existed)" : ""),
  );
}
process.exit(0);
