import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { items, vendors } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { orgRouter } from "../lib/org-router.js";
import { isNameTaken } from "../lib/name-taken.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { requireTextWithin } from "../lib/request-values.js";
import { ConflictError, sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const VENDOR_TEXT = { name: "name", contact_info: "description" } as const;

const NAMES = {
  table: vendors,
  id: vendors.id,
  organizationId: vendors.organizationId,
  name: vendors.name,
};

const DUPLICATE_NAME_MESSAGE = "A vendor with that name already exists";

// The client reads these fields verbatim off the JSON (src/types/inventory.ts),
// so every select aliases drizzle's camelCase columns back to snake_case.
const vendorColumns = {
  id: vendors.id,
  organization_id: vendors.organizationId,
  name: vendors.name,
  contact_info: vendors.contactInfo,
  created_at: vendors.createdAt,
  updated_at: vendors.updatedAt,
};

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(vendorColumns)
      .from(vendors)
      .where(eq(vendors.organizationId, req.organizationId!))
      // Bounded reference data, capped so no client can pull an unbounded table.
      .orderBy(asc(vendors.name))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "GET /api/vendors", "Failed to fetch vendors");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, VENDOR_TEXT);
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }

    if (await isNameTaken(NAMES, req.organizationId!, name)) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [created] = await db
      .insert(vendors)
      .values({
        id: randomUUID(),
        organizationId: req.organizationId!,
        name,
        contactInfo: typeof req.body?.contact_info === "string" ? req.body.contact_info : null,
      })
      .returning(vendorColumns);
    res.status(201).json(created);
  } catch (error) {
    if (isUniqueViolation(error, "vendors_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    sendRouteError(res, error, "POST /api/vendors", "Failed to create vendor");
  }
});

router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, VENDOR_TEXT);
    const updates: { name?: string; contactInfo?: string | null } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (req.body && "contact_info" in req.body) {
      updates.contactInfo = typeof req.body.contact_info === "string" ? req.body.contact_info : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    if (updates.name && (await isNameTaken(NAMES, req.organizationId!, updates.name, String(req.params.id)))) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [updated] = await db
      .update(vendors)
      .set(updates)
      .where(and(eq(vendors.id, String(req.params.id)), eq(vendors.organizationId, req.organizationId!)))
      .returning(vendorColumns);

    if (!updated) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    if (isUniqueViolation(error, "vendors_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    sendRouteError(res, error, "PATCH /api/vendors/:id", "Failed to update vendor");
  }
});

/**
 * How many blocking item codes the refusal names before it summarises. Enough
 * for the user to recognise what is in the way, short enough to read.
 */
const REPORTED_BLOCKING_ITEMS = 5;

/**
 * Deleting a vendor that inventory still points at is refused.
 *
 * `items.vendor_id` references this table with `ON DELETE SET NULL`, so the
 * database will not stop it: the items keep their name and code but lose the
 * vendor, and the vendor code stored alongside the foreign key becomes
 * dangling. There is no way back from that through the UI. This mirrors the
 * refusal on deleting a location, which has the same FK rule.
 */
router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const vendorId = String(req.params.id);
    const vendorRow = and(eq(vendors.id, vendorId), eq(vendors.organizationId, req.organizationId!));

    const found = await db.transaction(async (tx) => {
      // Locked so an item assigned in between waits, then is refused, instead of
      // silently losing its vendor to ON DELETE SET NULL.
      const [vendor] = await tx.select({ id: vendors.id }).from(vendors).where(vendorRow).limit(1).for("update");
      if (!vendor) return false;

      // One more than reported, so the message can tell "exactly five" from
      // "more than five" without a second COUNT query.
      const blocking = await tx
        .select({ itemCode: items.itemCode })
        .from(items)
        .where(and(eq(items.organizationId, req.organizationId!), eq(items.vendorId, vendorId)))
        .limit(REPORTED_BLOCKING_ITEMS + 1);

      if (blocking.length > 0) {
        const named = blocking.slice(0, REPORTED_BLOCKING_ITEMS).map((row) => row.itemCode);
        const scale =
          blocking.length > REPORTED_BLOCKING_ITEMS
            ? `more than ${REPORTED_BLOCKING_ITEMS} items`
            : `${blocking.length} item${blocking.length === 1 ? "" : "s"}`;
        throw new ConflictError(
          `This vendor is still assigned to ${scale} (${named.join(", ")}` +
            `${blocking.length > REPORTED_BLOCKING_ITEMS ? ", …" : ""}). ` +
            "Reassign those items before deleting.",
        );
      }

      await tx.delete(vendors).where(vendorRow);
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json({ id: vendorId });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/vendors/:id", "Failed to delete vendor");
  }
});

export default router;
