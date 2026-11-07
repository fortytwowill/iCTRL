import { Router, type Response } from "express";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { items, locations } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgWrite } from "../lib/org-write-guard.js";
import { isUniqueViolation } from "../lib/unique-violation.js";

const router = Router();

const DUPLICATE_NAME_MESSAGE = "A location with that name already exists";

/**
 * Two locations with the same name are indistinguishable everywhere they are
 * shown: the dashboard filter, the item's location column and the transaction
 * log all display `locations.name` and nothing else, so stock could be moved
 * to the wrong "Warehouse" with no way to tell which one was picked.
 *
 * Compared case-insensitively, because "Warehouse" and "warehouse" read as the
 * same place. `categories` has carried a unique index on
 * (organization_id, name) from the first migration; `locations` now has one
 * too. This check enforces the case-insensitive rule, which the case-sensitive
 * index cannot; two identical names arriving at once both pass it, and the
 * index's refusal of the second is caught in the handlers and answered 409 as
 * well.
 */
async function isNameTaken(
  organizationId: string,
  name: string,
  exceptId?: string,
): Promise<boolean> {
  const conditions = [
    eq(locations.organizationId, organizationId),
    sql`lower(${locations.name}) = lower(${name})`,
  ];
  if (exceptId) conditions.push(ne(locations.id, exceptId));

  const [row] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(...conditions))
    .limit(1);
  return Boolean(row);
}

// The client reads these fields verbatim off the JSON (src/types/inventory.ts),
// so every select aliases drizzle's camelCase columns back to snake_case.
const locationColumns = {
  id: locations.id,
  organization_id: locations.organizationId,
  name: locations.name,
  address: locations.address,
  is_active: locations.isActive,
  created_at: locations.createdAt,
  updated_at: locations.updatedAt,
};

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(locationColumns)
      .from(locations)
      .where(eq(locations.organizationId, req.organizationId!))
      // Bounded reference data (an org creates these one at a time), capped
      // so no client can pull an unbounded table.
      .orderBy(asc(locations.name))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    console.error("GET /api/locations failed", error);
    res.status(500).json({ error: "Failed to fetch locations" });
  }
});

router.post("/", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }

    if (await isNameTaken(req.organizationId!, name)) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [created] = await db
      .insert(locations)
      .values({
        id: randomUUID(),
        organizationId: req.organizationId!,
        name,
        address: typeof req.body?.address === "string" ? req.body.address : null,
        // Only a real boolean counts. Boolean("false") is true, so coercing
        // would activate a location the form had switched off.
        isActive: typeof req.body?.is_active === "boolean" ? req.body.is_active : true,
      })
      .returning(locationColumns);
    res.status(201).json(created);
  } catch (error) {
    if (isUniqueViolation(error, "locations_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    console.error("POST /api/locations failed", error);
    res.status(500).json({ error: "Failed to create location" });
  }
});

router.patch("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const updates: { name?: string; address?: string | null; isActive?: boolean } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (req.body && "address" in req.body) {
      updates.address = typeof req.body.address === "string" ? req.body.address : null;
    }
    // A non-boolean is treated as absent rather than coerced, so a stray
    // "false" cannot flip the location back on.
    if (typeof req.body?.is_active === "boolean") {
      updates.isActive = req.body.is_active;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    if (
      updates.name !== undefined &&
      (await isNameTaken(req.organizationId!, updates.name, String(req.params.id)))
    ) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [updated] = await db
      .update(locations)
      .set(updates)
      .where(
        and(
          eq(locations.id, String(req.params.id)),
          eq(locations.organizationId, req.organizationId!),
        ),
      )
      .returning(locationColumns);

    if (!updated) {
      res.status(404).json({ error: "Location not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    if (isUniqueViolation(error, "locations_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    console.error("PATCH /api/locations/:id failed", error);
    res.status(500).json({ error: "Failed to update location" });
  }
});

/**
 * How many blocking item codes the refusal names before it summarises. Enough
 * for the user to recognise what is in the way, short enough to read.
 */
const REPORTED_BLOCKING_ITEMS = 5;

/**
 * Deleting a location that inventory still points at is refused.
 *
 * `items.location_id` references this table with `ON DELETE SET NULL`, so the
 * database will not stop it: the referencing items silently lose their
 * location, and because the transaction-log join reads the location through the
 * item, every past movement for those items starts reporting no location too.
 * There is no way back from that, and the confirmation modal could only say
 * "This action cannot be undone".
 *
 * So the route checks first, and names what is in the way. This mirrors the
 * refusal on deleting an item that has movement history.
 */
router.delete("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const locationId = String(req.params.id);

    // One more than reported, so the message can tell "exactly five" from
    // "more than five" without a second COUNT query.
    const blocking = await db
      .select({ itemCode: items.itemCode })
      .from(items)
      .where(
        and(
          eq(items.organizationId, req.organizationId!),
          eq(items.locationId, locationId),
        ),
      )
      .limit(REPORTED_BLOCKING_ITEMS + 1);

    if (blocking.length > 0) {
      const named = blocking.slice(0, REPORTED_BLOCKING_ITEMS).map((row) => row.itemCode);
      const scale =
        blocking.length > REPORTED_BLOCKING_ITEMS
          ? `more than ${REPORTED_BLOCKING_ITEMS} items`
          : `${blocking.length} item${blocking.length === 1 ? "" : "s"}`;
      res.status(409).json({
        error:
          `This location is still assigned to ${scale} (${named.join(", ")}` +
          `${blocking.length > REPORTED_BLOCKING_ITEMS ? ", …" : ""}). ` +
          "Move those items to another location before deleting it.",
      });
      return;
    }

    const [deleted] = await db
      .delete(locations)
      .where(
        and(
          eq(locations.id, locationId),
          eq(locations.organizationId, req.organizationId!),
        ),
      )
      .returning({ id: locations.id });

    if (!deleted) {
      res.status(404).json({ error: "Location not found" });
      return;
    }
    res.json({ id: deleted.id });
  } catch (error) {
    console.error("DELETE /api/locations/:id failed", error);
    res.status(500).json({ error: "Failed to delete location" });
  }
});

export default router;
