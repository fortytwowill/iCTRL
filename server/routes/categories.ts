import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { categories, items } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { ConflictError } from "../lib/errors.js";
import { refuseWhileInUse } from "../lib/items-in-use.js";
import { requireFreeName } from "../lib/name-taken.js";
import { orgRouter } from "../lib/org-router.js";
import { requireTextWithin, toRouteParam, toTrimmedString } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const CATEGORY_TEXT = { name: "name", description: "description" } as const;

const NAMES = {
  table: categories,
  id: categories.id,
  organizationId: categories.organizationId,
  name: categories.name,
  taken: new ConflictError("A category with that name already exists"),
};

/** The same refusal, for two identical names arriving at once. */
const CONSTRAINTS = { categories_org_name_idx: NAMES.taken };

const categoryRow = (req: AuthRequest) =>
  and(eq(categories.id, toRouteParam(req.params.id)), eq(categories.organizationId, req.organizationId!));

// The client reads these names verbatim off the JSON (src/types/inventory.ts).
const categoryColumns = {
  id: categories.id,
  organization_id: categories.organizationId,
  name: categories.name,
  description: categories.description,
  created_at: categories.createdAt,
  updated_at: categories.updatedAt,
};

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(categoryColumns)
      .from(categories)
      .where(eq(categories.organizationId, req.organizationId!))
      .orderBy(asc(categories.name))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "GET /api/categories", "Failed to fetch categories");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, CATEGORY_TEXT);
    const name = toTrimmedString(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }
    await requireFreeName(NAMES, req.organizationId!, name);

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
    sendRouteError(res, error, "POST /api/categories", "Failed to create category", CONSTRAINTS);
  }
});

/**
 * `items.category` is free text, not a foreign key, so the database cannot keep it in step:
 * a rename carries the items with it, and a delete refuses while an item holds the name.
 */
router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, CATEGORY_TEXT);
    const updates: { name?: string; description?: string | null } = {};
    const name = toTrimmedString(req.body?.name);
    if (name) updates.name = name;
    if (req.body && "description" in req.body) {
      updates.description = typeof req.body.description === "string" ? req.body.description : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }
    if (name) await requireFreeName(NAMES, req.organizationId!, name, toRouteParam(req.params.id));

    const updated = await db.transaction(async (tx) => {
      // Locked, so a second rename waits and then reads the name this one leaves on the items.
      const [current] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(categoryRow(req))
        .limit(1)
        .for("update");
      if (!current) return undefined;

      const [row] = await tx.update(categories).set(updates).where(categoryRow(req)).returning(categoryColumns);
      if (name && name !== current.name) {
        await tx
          .update(items)
          .set({ category: name })
          .where(and(eq(items.organizationId, req.organizationId!), eq(items.category, current.name)));
      }
      return row;
    });

    if (!updated) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/categories/:id", "Failed to update category", CONSTRAINTS);
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const found = await db.transaction(async (tx) => {
      // Locked, so a rename cannot move the items to another name after the check.
      const [category] = await tx.select({ name: categories.name }).from(categories).where(categoryRow(req)).limit(1).for("update");
      if (!category) return false;

      await refuseWhileInUse(tx, req.organizationId!, {
        uses: eq(items.category, category.name),
        what: "category",
        advice: "Reassign those items before deleting.",
      });

      await tx.delete(categories).where(categoryRow(req));
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json({ id: toRouteParam(req.params.id) });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/categories/:id", "Failed to delete category");
  }
});

export default router;
