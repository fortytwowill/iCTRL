import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { items, locations } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { ConflictError } from "../lib/errors.js";
import { refuseWhileInUse } from "../lib/items-in-use.js";
import { requireFreeName } from "../lib/name-taken.js";
import { orgRouter } from "../lib/org-router.js";
import { requireTextWithin, toRouteParam, toTrimmedString } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const LOCATION_TEXT = { name: "name", address: "description" } as const;

const NAMES = {
  table: locations,
  id: locations.id,
  organizationId: locations.organizationId,
  name: locations.name,
  taken: new ConflictError("A location with that name already exists"),
};

/** The same refusal, for two identical names arriving at once. */
const CONSTRAINTS = { locations_org_name_idx: NAMES.taken };

const locationRow = (req: AuthRequest) =>
  and(eq(locations.id, toRouteParam(req.params.id)), eq(locations.organizationId, req.organizationId!));

// The client reads these names verbatim off the JSON (src/types/inventory.ts).
const locationColumns = {
  id: locations.id,
  organization_id: locations.organizationId,
  name: locations.name,
  address: locations.address,
  is_active: locations.isActive,
  created_at: locations.createdAt,
  updated_at: locations.updatedAt,
};

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(locationColumns)
      .from(locations)
      .where(eq(locations.organizationId, req.organizationId!))
      .orderBy(asc(locations.name))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "GET /api/locations", "Failed to fetch locations");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, LOCATION_TEXT);
    const name = toTrimmedString(req.body?.name);
    if (!name) {
      res.status(400).json({ error: "name is required" });
      return;
    }
    await requireFreeName(NAMES, req.organizationId!, name);

    const [created] = await db
      .insert(locations)
      .values({
        id: randomUUID(),
        organizationId: req.organizationId!,
        name,
        address: typeof req.body?.address === "string" ? req.body.address : null,
        // Not coerced: Boolean("false") is true.
        isActive: typeof req.body?.is_active === "boolean" ? req.body.is_active : true,
      })
      .returning(locationColumns);
    res.status(201).json(created);
  } catch (error) {
    sendRouteError(res, error, "POST /api/locations", "Failed to create location", CONSTRAINTS);
  }
});

router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, LOCATION_TEXT);
    const updates: { name?: string; address?: string | null; isActive?: boolean } = {};
    const name = toTrimmedString(req.body?.name);
    if (name) updates.name = name;
    if (req.body && "address" in req.body) {
      updates.address = typeof req.body.address === "string" ? req.body.address : null;
    }
    // Not coerced: Boolean("false") is true.
    if (typeof req.body?.is_active === "boolean") updates.isActive = req.body.is_active;

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }
    if (name) await requireFreeName(NAMES, req.organizationId!, name, toRouteParam(req.params.id));

    const [updated] = await db.update(locations).set(updates).where(locationRow(req)).returning(locationColumns);

    if (!updated) {
      res.status(404).json({ error: "Location not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/locations/:id", "Failed to update location", CONSTRAINTS);
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const found = await db.transaction(async (tx) => {
      // Locked, so an item assigned in between waits and is refused, instead of silently
      // losing its location to ON DELETE SET NULL.
      const [location] = await tx.select({ id: locations.id }).from(locations).where(locationRow(req)).limit(1).for("update");
      if (!location) return false;

      await refuseWhileInUse(tx, req.organizationId!, {
        uses: eq(items.locationId, location.id),
        what: "location",
        advice: "Move those items to another location before deleting it.",
      });

      await tx.delete(locations).where(locationRow(req));
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Location not found" });
      return;
    }
    res.json({ id: toRouteParam(req.params.id) });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/locations/:id", "Failed to delete location");
  }
});

export default router;
