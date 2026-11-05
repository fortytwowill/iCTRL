import { Router, type Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { locations } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgWrite } from "../lib/org-write-guard.js";

const router = Router();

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
      .orderBy(asc(locations.name));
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
    console.error("PATCH /api/locations/:id failed", error);
    res.status(500).json({ error: "Failed to update location" });
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const [deleted] = await db
      .delete(locations)
      .where(
        and(
          eq(locations.id, String(req.params.id)),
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
