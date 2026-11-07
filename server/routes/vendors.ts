import { Router, type Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { vendors } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgWrite } from "../lib/org-write-guard.js";

const router = Router();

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

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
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
    console.error("GET /api/vendors failed", error);
    res.status(500).json({ error: "Failed to fetch vendors" });
  }
});

router.post("/", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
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
    console.error("POST /api/vendors failed", error);
    res.status(500).json({ error: "Failed to create vendor" });
  }
});

router.patch("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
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
    console.error("PATCH /api/vendors/:id failed", error);
    res.status(500).json({ error: "Failed to update vendor" });
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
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
    console.error("DELETE /api/vendors/:id failed", error);
    res.status(500).json({ error: "Failed to delete vendor" });
  }
});

export default router;
