import { Router, type Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { categories } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgWrite } from "../lib/org-write-guard.js";
import { isUniqueViolation } from "../lib/unique-violation.js";

const router = Router();

const DUPLICATE_NAME_MESSAGE = "A category with that name already exists";

// The client reads these fields verbatim off the JSON (src/types/inventory.ts),
// so every select aliases drizzle's camelCase columns back to snake_case.
const categoryColumns = {
  id: categories.id,
  organization_id: categories.organizationId,
  name: categories.name,
  description: categories.description,
  created_at: categories.createdAt,
  updated_at: categories.updatedAt,
};

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(categoryColumns)
      .from(categories)
      .where(eq(categories.organizationId, req.organizationId!))
      // A catalogue of names an org creates one at a time: bounded in
      // practice, but capped so no client can pull an unbounded table.
      .orderBy(asc(categories.name))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    console.error("GET /api/categories failed", error);
    res.status(500).json({ error: "Failed to fetch categories" });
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
      .insert(categories)
      .values({
        id: randomUUID(),
        organizationId: req.organizationId!,
        name,
        description: typeof req.body?.description === "string" ? req.body.description : null,
      })
      .returning(categoryColumns);
    res.status(201).json(created);
  } catch (error) {
    if (isUniqueViolation(error, "categories_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    console.error("POST /api/categories failed", error);
    res.status(500).json({ error: "Failed to create category" });
  }
});

router.patch("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const updates: { name?: string; description?: string | null } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (req.body && "description" in req.body) {
      updates.description =
        typeof req.body.description === "string" ? req.body.description : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    const [updated] = await db
      .update(categories)
      .set(updates)
      .where(
        and(
          eq(categories.id, String(req.params.id)),
          eq(categories.organizationId, req.organizationId!),
        ),
      )
      .returning(categoryColumns);

    if (!updated) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    if (isUniqueViolation(error, "categories_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    console.error("PATCH /api/categories/:id failed", error);
    res.status(500).json({ error: "Failed to update category" });
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const [deleted] = await db
      .delete(categories)
      .where(
        and(
          eq(categories.id, String(req.params.id)),
          eq(categories.organizationId, req.organizationId!),
        ),
      )
      .returning({ id: categories.id });

    if (!deleted) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json({ id: deleted.id });
  } catch (error) {
    console.error("DELETE /api/categories/:id failed", error);
    res.status(500).json({ error: "Failed to delete category" });
  }
});

export default router;
