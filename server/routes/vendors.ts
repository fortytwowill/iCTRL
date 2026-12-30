import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { items, vendors } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { ConflictError } from "../lib/errors.js";
import { refuseWhileInUse } from "../lib/items-in-use.js";
import { requireFreeName } from "../lib/name-taken.js";
import { orgRouter } from "../lib/org-router.js";
import { requireTextWithin, toRouteParam, toTrimmedString } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const VENDOR_TEXT = { name: "name", contact_info: "description" } as const;

const NAMES = {
  table: vendors,
  id: vendors.id,
  organizationId: vendors.organizationId,
  name: vendors.name,
  taken: new ConflictError("A vendor with that name already exists"),
};

/** The same refusal, for two identical names arriving at once. */
const CONSTRAINTS = { vendors_org_name_idx: NAMES.taken };

const vendorRow = (req: AuthRequest) =>
  and(eq(vendors.id, toRouteParam(req.params.id)), eq(vendors.organizationId, req.organizationId!));

// The client reads these names verbatim off the JSON (src/types/inventory.ts).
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
    const name = toTrimmedString(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }
    await requireFreeName(NAMES, req.organizationId!, name);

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
    sendRouteError(res, error, "POST /api/vendors", "Failed to create vendor", CONSTRAINTS);
  }
});

router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, VENDOR_TEXT);
    const updates: { name?: string; contactInfo?: string | null } = {};
    const name = toTrimmedString(req.body?.name);
    if (name) updates.name = name;
    if (req.body && "contact_info" in req.body) {
      updates.contactInfo = typeof req.body.contact_info === "string" ? req.body.contact_info : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }
    if (name) await requireFreeName(NAMES, req.organizationId!, name, toRouteParam(req.params.id));

    const [updated] = await db.update(vendors).set(updates).where(vendorRow(req)).returning(vendorColumns);

    if (!updated) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/vendors/:id", "Failed to update vendor", CONSTRAINTS);
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const found = await db.transaction(async (tx) => {
      // Locked, so an item assigned in between waits and is refused, instead of silently
      // losing its vendor to ON DELETE SET NULL.
      const [vendor] = await tx.select({ id: vendors.id }).from(vendors).where(vendorRow(req)).limit(1).for("update");
      if (!vendor) return false;

      await refuseWhileInUse(tx, req.organizationId!, {
        uses: eq(items.vendorId, vendor.id),
        what: "vendor",
        advice: "Reassign those items before deleting.",
      });

      await tx.delete(vendors).where(vendorRow(req));
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json({ id: toRouteParam(req.params.id) });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/vendors/:id", "Failed to delete vendor");
  }
});

export default router;
