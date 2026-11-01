import { Router } from "express";
import { eq, and } from "drizzle-orm";
import { db } from "../db/index.js";
import { locations } from "../db/schema.js";
import type { AuthRequest } from "../middleware/auth.js";
import { requireAuth, requireOrg } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res) => {
  try {
    const result = await db
      .select()
      .from(locations)
      .where(eq(locations.organizationId, req.organizationId!))
      .orderBy(locations.name);
    res.json(result);
  } catch (err) {
    console.error("GET /locations error:", err);
    res.status(500).json({ error: "Failed to fetch locations" });
  }
});

router.post("/", requireAuth, requireOrg, async (req: AuthRequest, res) => {
  try {
    const { name, description } = req.body;
    const [location] = await db.insert(locations).values({
      id: crypto.randomUUID(),
      name,
      description: description ?? null,
      organizationId: req.organizationId!,
    }).returning();
    res.status(201).json(location);
  } catch (err) {
    console.error("POST /locations error:", err);
    res.status(500).json({ error: "Failed to create location" });
  }
});

router.patch("/:id", requireAuth, requireOrg, async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const [existing] = await db.select().from(locations)
      .where(and(eq(locations.id, id), eq(locations.organizationId, req.organizationId!)))
      .limit(1);
    if (!existing) { res.status(404).json({ error: "Location not found" }); return; }
    const { name, description } = req.body;
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    const [updated] = await db.update(locations)
      .set(updates)
      .where(eq(locations.id, id)).returning();
    res.json(updated);
  } catch (err) {
    console.error("PATCH /locations/:id error:", err);
    res.status(500).json({ error: "Failed to update location" });
  }
});

router.delete("/:id", requireAuth, requireOrg, async (req: AuthRequest, res) => {
  try {
    const id = req.params.id as string;
    const [existing] = await db.select().from(locations)
      .where(and(eq(locations.id, id), eq(locations.organizationId, req.organizationId!)))
      .limit(1);
    if (!existing) { res.status(404).json({ error: "Location not found" }); return; }
    await db.delete(locations).where(eq(locations.id, id));
    res.json({ success: true });
  } catch (err) {
    console.error("DELETE /locations/:id error:", err);
    res.status(500).json({ error: "Failed to delete location" });
  }
});

export default router;