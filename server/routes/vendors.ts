import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { vendors } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { orgRouter } from "../lib/org-router.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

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
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (!name) {
      res.status(400).json({ error: "name is required" });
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
    const updates: { name?: string; contactInfo?: string | null } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (req.body && "contact_info" in req.body) {
      updates.contactInfo =
        typeof req.body.contact_info === "string" ? req.body.contact_info : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    const [updated] = await db
      .update(vendors)
      .set(updates)
      .where(
        and(
          eq(vendors.id, String(req.params.id)),
          eq(vendors.organizationId, req.organizationId!),
        ),
      )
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

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const [deleted] = await db
      .delete(vendors)
      .where(
        and(
          eq(vendors.id, String(req.params.id)),
          eq(vendors.organizationId, req.organizationId!),
        ),
      )
      .returning({ id: vendors.id });

    if (!deleted) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json({ id: deleted.id });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/vendors/:id", "Failed to delete vendor");
  }
});

export default router;
