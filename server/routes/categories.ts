import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { categories, items } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { orgRouter } from "../lib/org-router.js";
import { isNameTaken } from "../lib/name-taken.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { requireTextWithin } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const CATEGORY_TEXT = { name: "name", description: "description" } as const;

const NAMES = {
  table: categories,
  id: categories.id,
  organizationId: categories.organizationId,
  name: categories.name,
};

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

router.get("/", async (req: AuthRequest, res: Response) => {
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
    sendRouteError(res, error, "GET /api/categories", "Failed to fetch categories");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, CATEGORY_TEXT);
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
    sendRouteError(res, error, "POST /api/categories", "Failed to create category");
  }
});

/**
 * How many blocking item codes the refusal names before it summarises. Enough
 * for the user to recognise what is in the way, short enough to read.
 */
const REPORTED_BLOCKING_ITEMS = 5;

/**
 * `items.category` is free text, not a foreign key: unlike a vendor or a
 * location, the database cannot keep it in step with this table. A rename has
 * to carry the items with it, and a delete has to refuse while any item still
 * holds the old name — otherwise the item's category becomes a dead label.
 */
router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, CATEGORY_TEXT);
    const updates: { name?: string; description?: string | null } = {};
    if (typeof req.body?.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (req.body && "description" in req.body) {
      updates.description = typeof req.body.description === "string" ? req.body.description : null;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    if (updates.name && (await isNameTaken(NAMES, req.organizationId!, updates.name, String(req.params.id)))) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const categoryId = String(req.params.id);
    const orgId = req.organizationId!;
    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(and(eq(categories.id, categoryId), eq(categories.organizationId, orgId)))
        .limit(1);
      if (!current) return null;

      const [row] = await tx
        .update(categories)
        .set(updates)
        .where(and(eq(categories.id, categoryId), eq(categories.organizationId, orgId)))
        .returning(categoryColumns);

      if (updates.name && updates.name !== current.name) {
        await tx
          .update(items)
          .set({ category: updates.name })
          .where(and(eq(items.organizationId, orgId), eq(items.category, current.name)));
      }
      return row;
    });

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
    sendRouteError(res, error, "PATCH /api/categories/:id", "Failed to update category");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const categoryId = String(req.params.id);
    const orgId = req.organizationId!;
    const [current] = await db
      .select({ name: categories.name })
      .from(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.organizationId, orgId)))
      .limit(1);
    if (!current) {
      res.status(404).json({ error: "Category not found" });
      return;
    }

    // One more than reported, so the message can tell "exactly five" from
    // "more than five" without a second COUNT query.
    const blocking = await db
      .select({ itemCode: items.itemCode })
      .from(items)
      .where(and(eq(items.organizationId, orgId), eq(items.category, current.name)))
      .limit(REPORTED_BLOCKING_ITEMS + 1);

    if (blocking.length > 0) {
      const named = blocking.slice(0, REPORTED_BLOCKING_ITEMS).map((row) => row.itemCode);
      const scale =
        blocking.length > REPORTED_BLOCKING_ITEMS
          ? `more than ${REPORTED_BLOCKING_ITEMS} items`
          : `${blocking.length} item${blocking.length === 1 ? "" : "s"}`;
      res.status(409).json({
        error:
          `This category is still assigned to ${scale} (${named.join(", ")}` +
          `${blocking.length > REPORTED_BLOCKING_ITEMS ? ", …" : ""}). ` +
          "Reassign those items before deleting.",
      });
      return;
    }

    const [deleted] = await db
      .delete(categories)
      .where(and(eq(categories.id, categoryId), eq(categories.organizationId, orgId)))
      .returning({ id: categories.id });

    if (!deleted) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.json({ id: deleted.id });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/categories/:id", "Failed to delete category");
  }
});

export default router;
