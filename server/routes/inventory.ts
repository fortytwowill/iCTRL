import type { Response } from "express";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../db/index.js";
import { formerMembers, items, locations, projects, transactionLogs, user, vendors } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgAdmin } from "../lib/org-role-guards.js";
import { orgRouter } from "../lib/org-router.js";
import { ConflictError, RequestError } from "../lib/errors.js";
import { AUTHOR_NAME, OUTSTANDING_QUANTITY, isFormerAuthor } from "../lib/ledger.js";
import { asRecord } from "../lib/org-settings.js";
import {
  requireTextWithin,
  toDate,
  toInt,
  toRouteParam,
  toStringList,
  toTrimmedString,
} from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";
import { dispatchStockAlerts } from "../lib/stock-alerts.js";
import {
  ITEM_FIELDS,
  LOG_FIELDS,
  itemRow,
  levelsOf,
  lockItem,
  moveStock,
  outstandingFor,
  recordInLedger,
} from "../lib/stock-movement.js";
import type { StockChange } from "../lib/stock-rules.js";
import { OPENING_ENTRY_TYPE, PROJECT_ENTRY_TYPES, movesProjectAllocation } from "../../shared/entry-types.js";

const router = orgRouter();

const ITEM_TEXT = {
  item_code: "code",
  description: "description",
  category: "name",
  vendor_code: "code",
} as const;

const ABC_CURVES = ["A", "B", "C"];
const TRANSACTION_TYPES = ["checkout", "restock"];
/** What an operator can still review; each line is a stock movement and may send a notification. */
const MAX_BATCH_LINES = 200;
/** One page of a listing, and what a client that never pages gets. */
const MAX_PAGE_ROWS = 1000;

const RESTOCK_LEVEL_MESSAGE = "restock_level cannot exceed optimal_inventory";

const itemCodeTaken = new ConflictError("An item with that item_code already exists");
const unknownVendor = new RequestError("Unknown vendor_id");
const unknownLocation = new RequestError("Unknown location_id");
const unknownProject = new RequestError("Unknown project_id");

/**
 * Ownership is read before each write; a reference deleted in between, or two identical
 * codes arriving at once, is refused by the database and answered the same way.
 */
const CONSTRAINTS = {
  items_org_code_idx: itemCodeTaken,
  items_org_code_lower_idx: itemCodeTaken,
  items_org_vendor_fk: unknownVendor,
  items_vendor_id_vendors_id_fk: unknownVendor,
  items_org_location_fk: unknownLocation,
  items_location_id_locations_id_fk: unknownLocation,
  transaction_logs_org_project_fk: unknownProject,
  transaction_logs_project_id_project_id_fk: unknownProject,
};

const VENDOR_FIELDS = { id: vendors.id, name: vendors.name, contact_info: vendors.contactInfo };

// Drizzle nests a selection one level deep only, so the item's vendor and location come back
// as siblings and are folded into `items` on the way out.
const LOG_FIELDS_WITH_RELATIONS = {
  ...LOG_FIELDS,
  profile: { id: user.id, full_name: AUTHOR_NAME },
  projects: {
    project_id: projects.projectId,
    project_name: projects.projectName,
    is_active: projects.isActive,
    created_at: projects.createdAt,
    updated_at: projects.updatedAt,
  },
  items: ITEM_FIELDS,
  item_vendor: VENDOR_FIELDS,
  item_location: { id: locations.id, name: locations.name },
};

/** An optimal level of 0 is the column default and means "not configured", not a ceiling of 0. */
function requireRestockLevelWithin(restockLevel: number, optimalInventory: number): void {
  if (optimalInventory > 0 && restockLevel > optimalInventory) throw new RequestError(RESTOCK_LEVEL_MESSAGE);
}

function requireUsableItemCode(itemCode: string): void {
  // As a path segment, a client resolves either one away before it sends the request.
  if (itemCode === "." || itemCode === "..") throw new RequestError('item_code cannot be "." or ".."');
}

function requireAbcCurve(value: string | null): string {
  if (!value || !ABC_CURVES.includes(value)) throw new RequestError("abc_curve must be A, B or C");
  return value;
}

function requireWholeNumber(field: string, value: unknown): number {
  const parsed = toInt(value, { min: 0 });
  if (parsed === null) throw new RequestError(`${field} must be a non-negative whole number`);
  return parsed;
}

function requireQuantity(value: unknown): number {
  const quantity = toInt(value, { min: 1 });
  if (quantity === null) throw new RequestError("quantity must be a positive whole number");
  return quantity;
}

async function requireOwnReferences(
  organizationId: string,
  vendorId: string | null,
  locationId: string | null,
): Promise<void> {
  const [vendorRows, locationRows] = await Promise.all([
    vendorId
      ? db
          .select({ id: vendors.id })
          .from(vendors)
          .where(and(eq(vendors.organizationId, organizationId), eq(vendors.id, vendorId)))
          .limit(1)
      : [],
    locationId
      ? db
          .select({ id: locations.id })
          .from(locations)
          .where(and(eq(locations.organizationId, organizationId), eq(locations.id, locationId)))
          .limit(1)
      : [],
  ]);
  if (vendorId && vendorRows.length === 0) throw unknownVendor;
  if (locationId && locationRows.length === 0) throw unknownLocation;
}

/** One of the foreign keys is satisfied by any organisation's project, so ownership is read here. */
async function requireOwnProject(organizationId: string, projectId: string): Promise<void> {
  const [row] = await db
    .select({ projectId: projects.projectId })
    .from(projects)
    .where(and(eq(projects.organizationId, organizationId), eq(projects.projectId, projectId)))
    .limit(1);
  if (!row) throw unknownProject;
}

function pageOf({ query }: AuthRequest): { limit: number; offset: number } {
  return {
    limit: Math.min(toInt(toTrimmedString(query.limit), { min: 1 }) ?? MAX_PAGE_ROWS, MAX_PAGE_ROWS),
    offset: toInt(toTrimmedString(query.offset), { min: 0 }) ?? 0,
  };
}

/** An unmatched left join yields an object of nulls, which would read as a present relation. */
function withVendor<V extends { id: string | null }, R extends { vendors: V | null }>(row: R) {
  return { ...row, vendors: row.vendors?.id ? row.vendors : null };
}

/** Every filter of the log screens except the period. */
function logFilters(req: AuthRequest): SQL[] {
  const { query } = req;
  const conditions: SQL[] = [eq(transactionLogs.organizationId, req.organizationId!)];

  const type = toTrimmedString(query.type);
  if (type) {
    if (!TRANSACTION_TYPES.includes(type)) throw new RequestError("Invalid type");
    conditions.push(eq(transactionLogs.transactionType, type));
  }
  const entryTypes = toStringList(query.entryType);
  if (entryTypes.length > 0) conditions.push(inArray(transactionLogs.entryType, entryTypes));

  // On the joined item: the ledger row does not hold it.
  const category = toTrimmedString(query.category);
  if (category) conditions.push(eq(items.category, category));

  const projectId = toTrimmedString(query.projectId);
  if (projectId) conditions.push(eq(transactionLogs.projectId, projectId));

  const itemCode = toTrimmedString(query.itemCode);
  if (itemCode) conditions.push(eq(transactionLogs.itemCode, itemCode));

  const userId = toTrimmedString(query.userId);
  if (userId) conditions.push(eq(transactionLogs.userId, userId));

  return conditions;
}

function logPeriod({ query }: AuthRequest): SQL[] {
  const conditions: SQL[] = [];
  if (query.startDate !== undefined) {
    const startDate = toDate(query.startDate);
    if (!startDate) throw new RequestError("Invalid startDate");
    conditions.push(gte(transactionLogs.createdAt, startDate));
  }
  if (query.endDate !== undefined) {
    const endDate = toDate(query.endDate);
    if (!endDate) throw new RequestError("Invalid endDate");
    // Exclusive: the client sends the local midnight after its last day
    // (getLogPeriodBounds in src/lib/logPeriod.ts), because only it knows the time zone.
    conditions.push(lt(transactionLogs.createdAt, endDate));
  }
  return conditions;
}

const itemOfLog = (organizationId: string) =>
  and(eq(items.organizationId, organizationId), eq(items.itemCode, transactionLogs.itemCode));

const vendorOfItem = (organizationId: string) =>
  and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, organizationId));

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const { limit, offset } = pageOf(req);

    const [rows, totals] = await Promise.all([
      db
        .select({ ...ITEM_FIELDS, vendors: VENDOR_FIELDS })
        .from(items)
        .leftJoin(vendors, vendorOfItem(organizationId))
        .where(eq(items.organizationId, organizationId))
        .orderBy(asc(items.itemCode))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(items).where(eq(items.organizationId, organizationId)),
    ]);

    res.setHeader("X-Total-Count", String(totals[0]?.total ?? 0));
    res.json(rows.map(withVendor));
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory", "Failed to fetch items");
  }
});

router.get("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const [row] = await db
      .select({ ...ITEM_FIELDS, vendors: VENDOR_FIELDS })
      .from(items)
      .leftJoin(vendors, vendorOfItem(organizationId))
      .where(
        and(
          eq(items.organizationId, organizationId),
          // Scanners uppercase codes; older labels carry a different case.
          sql`lower(${items.itemCode}) = lower(${toRouteParam(req.params.itemCode)})`,
        ),
      )
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    res.json(withVendor(row));
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/items/:itemCode", "Failed to fetch item");
  }
});

router.post("/items", async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    requireTextWithin(body, ITEM_TEXT);

    const itemCode = toTrimmedString(body.item_code);
    if (!itemCode) throw new RequestError("item_code is required");
    requireUsableItemCode(itemCode);

    const amount = toInt(body.amount ?? 0, { min: 0 });
    const initialQuantity = toInt(body.initial_quantity ?? amount ?? 0, { min: 0 });
    const restockLevel = toInt(body.restock_level ?? 0, { min: 0 });
    const optimalInventory = toInt(body.optimal_inventory ?? 0, { min: 0 });
    const unitValue = toInt(body.unit_value ?? 0, { min: 0 });
    if (
      amount === null ||
      initialQuantity === null ||
      restockLevel === null ||
      optimalInventory === null ||
      unitValue === null
    ) {
      throw new RequestError("Numeric fields must be non-negative whole numbers");
    }
    requireRestockLevelWithin(restockLevel, optimalInventory);
    const reorderPoint =
      body.reorder_point === undefined || body.reorder_point === null
        ? null
        : requireWholeNumber("reorder_point", body.reorder_point);
    const abcCurve = requireAbcCurve(toTrimmedString(body.abc_curve) ?? "C");

    const organizationId = req.organizationId!;
    const vendorId = toTrimmedString(body.vendor_id);
    const locationId = toTrimmedString(body.location_id);
    await requireOwnReferences(organizationId, vendorId, locationId);

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(items)
        .values({
          id: crypto.randomUUID(),
          organizationId,
          itemCode,
          description: toTrimmedString(body.description) ?? "",
          category: toTrimmedString(body.category) ?? "",
          vendorCode: toTrimmedString(body.vendor_code),
          vendorId,
          locationId,
          amount,
          initialQuantity,
          restockLevel,
          abcCurve,
          optimalInventory,
          unitValue,
          reorderPoint,
        })
        .returning(ITEM_FIELDS);
      if (amount > 0) {
        await recordInLedger(tx, {
          organizationId,
          userId: req.userId,
          itemCode,
          kind: OPENING_ENTRY_TYPE,
          quantity: amount,
        });
      }
      return row;
    });

    dispatchStockAlerts(organizationId, req.userId!, [
      { itemCode: created.item_code, description: created.description, before: null, after: levelsOf(created) },
    ]);
    res.status(201).json(created);
  } catch (error) {
    sendRouteError(res, error, "POST /api/inventory/items", "Failed to create item", CONSTRAINTS);
  }
});

router.patch("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    const patch: Partial<typeof items.$inferInsert> = {};
    requireTextWithin(body, ITEM_TEXT);

    if (body.item_code !== undefined) {
      const nextCode = toTrimmedString(body.item_code);
      if (!nextCode) throw new RequestError("item_code cannot be empty");
      requireUsableItemCode(nextCode);
      patch.itemCode = nextCode;
    }
    if (body.description !== undefined) patch.description = toTrimmedString(body.description) ?? "";
    if (body.category !== undefined) patch.category = toTrimmedString(body.category) ?? "";
    if (body.vendor_code !== undefined) patch.vendorCode = toTrimmedString(body.vendor_code);
    if (body.vendor_id !== undefined) patch.vendorId = toTrimmedString(body.vendor_id);
    if (body.location_id !== undefined) patch.locationId = toTrimmedString(body.location_id);
    await requireOwnReferences(req.organizationId!, patch.vendorId ?? null, patch.locationId ?? null);
    if (body.abc_curve !== undefined) patch.abcCurve = requireAbcCurve(toTrimmedString(body.abc_curve));

    let expectedAmount: number | null = null;
    if (body.amount !== undefined) {
      patch.amount = requireWholeNumber("amount", body.amount);
      // A count is only safe against the count it was taken from: a checkout landing between
      // loading the item and saving it would otherwise be undone without a word.
      expectedAmount = toInt(body.expected_amount, { min: 0 });
      if (expectedAmount === null) {
        throw new RequestError("expected_amount is required with amount: send the amount you last loaded");
      }
    }
    if (body.initial_quantity !== undefined) {
      patch.initialQuantity = requireWholeNumber("initial_quantity", body.initial_quantity);
    }
    if (body.restock_level !== undefined) {
      patch.restockLevel = requireWholeNumber("restock_level", body.restock_level);
    }
    if (body.optimal_inventory !== undefined) {
      patch.optimalInventory = requireWholeNumber("optimal_inventory", body.optimal_inventory);
    }
    if (body.unit_value !== undefined) patch.unitValue = requireWholeNumber("unit_value", body.unit_value);
    if (body.reorder_point !== undefined) {
      patch.reorderPoint =
        body.reorder_point === null ? null : requireWholeNumber("reorder_point", body.reorder_point);
    }
    if (Object.keys(patch).length === 0) throw new RequestError("No updatable fields provided");

    const organizationId = req.organizationId!;
    const currentCode = toRouteParam(req.params.itemCode);

    const updated = await db.transaction(async (tx) => {
      const current = await lockItem(tx, organizationId, currentCode);
      if (!current) return null;
      if (expectedAmount !== null && current.amount !== expectedAmount) {
        throw new ConflictError(
          `Stock for ${currentCode} changed since it was loaded: expected ${expectedAmount}, now ${current.amount}. Reload the item and enter the count again.`,
        );
      }
      // The merged row: either level alone can break the rule against the one already stored.
      requireRestockLevelWithin(
        patch.restockLevel ?? current.restockLevel,
        patch.optimalInventory ?? current.optimalInventory,
      );

      // A new code reaches the ledger by itself: transaction_logs_org_item_fk cascades.
      const [row] = await tx
        .update(items)
        .set(patch)
        .where(itemRow(organizationId, currentCode))
        .returning(ITEM_FIELDS);

      const delta = (patch.amount ?? current.amount) - current.amount;
      if (delta !== 0) {
        await recordInLedger(tx, {
          organizationId,
          userId: req.userId,
          itemCode: row.item_code,
          kind: delta > 0 ? "adjustment_in" : "adjustment_out",
          quantity: Math.abs(delta),
        });
      }
      return { row, before: current };
    });

    if (!updated) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    const { row, before } = updated;
    dispatchStockAlerts(organizationId, req.userId!, [
      { itemCode: row.item_code, description: row.description, before, after: levelsOf(row) },
    ]);
    res.json(row);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/inventory/items/:itemCode", "Failed to update item", CONSTRAINTS);
  }
});

router.delete("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const itemCode = toRouteParam(req.params.itemCode);

    const deleted = await db.transaction(async (tx) => {
      if (!(await lockItem(tx, organizationId, itemCode))) return null;

      const ledgerRows = and(
        eq(transactionLogs.organizationId, organizationId),
        eq(transactionLogs.itemCode, itemCode),
      );
      // The opening row describes the item, not a movement: without this exception a mistyped
      // code could never be taken back. A null entry_type predates the finer kinds and counts
      // as movement, because nothing records that it was not.
      const [movement] = await tx
        .select({ id: transactionLogs.id })
        .from(transactionLogs)
        .where(
          and(ledgerRows, or(isNull(transactionLogs.entryType), ne(transactionLogs.entryType, OPENING_ENTRY_TYPE))),
        )
        .limit(1);
      if (movement) {
        throw new ConflictError("This item has movement history and cannot be deleted. Retire it instead.");
      }

      // First, because transaction_logs_org_item_fk refuses to orphan them.
      await tx.delete(transactionLogs).where(ledgerRows);
      const [row] = await tx.delete(items).where(itemRow(organizationId, itemCode)).returning(ITEM_FIELDS);
      return row;
    });

    if (!deleted) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    dispatchStockAlerts(organizationId, req.userId!, [
      { itemCode: deleted.item_code, description: deleted.description, before: levelsOf(deleted), after: null },
    ]);
    res.json({ message: "Deleted", item_code: deleted.item_code });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/inventory/items/:itemCode", "Failed to delete item");
  }
});

router.post("/restock", async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    const organizationId = req.organizationId!;

    // This route takes camelCase as well, which is what the client sends.
    const itemCode = toTrimmedString(body.item_code ?? body.itemCode);
    if (!itemCode) throw new RequestError("item_code is required");
    const quantity = requireQuantity(body.quantity);
    const levelInput = body.restock_level ?? body.restockLevel;
    const restockLevel =
      levelInput === undefined || levelInput === null ? null : requireWholeNumber("restock_level", levelInput);

    const { change, ...result } = await db.transaction(async (tx) => {
      const moved = await moveStock(tx, { organizationId, userId: req.userId, itemCode, kind: "restock", quantity });
      if (restockLevel === null) return moved;

      requireRestockLevelWithin(restockLevel, moved.item.optimal_inventory);
      const [item] = await tx
        .update(items)
        .set({ restockLevel })
        .where(itemRow(organizationId, itemCode))
        .returning(ITEM_FIELDS);
      return { ...moved, item };
    });

    dispatchStockAlerts(organizationId, req.userId!, [change]);
    res.status(201).json(result);
  } catch (error) {
    sendRouteError(res, error, "POST /api/inventory/restock", "Failed to restock item");
  }
});

router.get("/logs", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const where = and(...logFilters(req), ...logPeriod(req));
    const { limit, offset } = pageOf(req);

    const [rows, totals] = await Promise.all([
      db
        .select(LOG_FIELDS_WITH_RELATIONS)
        .from(transactionLogs)
        .leftJoin(items, itemOfLog(organizationId))
        .leftJoin(vendors, vendorOfItem(organizationId))
        .leftJoin(
          locations,
          and(eq(locations.id, items.locationId), eq(locations.organizationId, organizationId)),
        )
        .leftJoin(
          projects,
          and(eq(projects.organizationId, organizationId), eq(projects.projectId, transactionLogs.projectId)),
        )
        .leftJoin(user, eq(user.id, transactionLogs.userId))
        .leftJoin(formerMembers, isFormerAuthor())
        .where(where)
        // One batch writes its rows at one instant, so the id keeps the pages from overlapping.
        .orderBy(desc(transactionLogs.createdAt), desc(transactionLogs.id))
        .limit(limit)
        .offset(offset),
      // The items join carries the category filter.
      db
        .select({ total: count() })
        .from(transactionLogs)
        .leftJoin(items, itemOfLog(organizationId))
        .where(where),
    ]);

    res.setHeader("X-Total-Count", String(totals[0]?.total ?? 0));
    // As in withVendor: a relation that is not there is null, not an object of nulls.
    res.json(
      rows.map(({ item_vendor, item_location, ...row }) => ({
        ...row,
        profile: row.profile?.id ? row.profile : null,
        projects: row.projects?.project_id ? row.projects : null,
        items: row.items?.item_code
          ? {
              ...row.items,
              vendors: item_vendor?.id ? item_vendor : null,
              locations: item_location?.id ? item_location : null,
            }
          : null,
      })),
    );
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/logs", "Failed to fetch transaction logs");
  }
});

/** The period the other filters can reach, so the period itself is not one of them. */
router.get("/logs/date-bounds", async (req: AuthRequest, res: Response) => {
  try {
    const where = and(...logFilters(req));

    // Two single-row reads rather than min() and max(): both walk the
    // (organization_id, created_at) index and come back as Dates.
    const boundary = (direction: typeof asc | typeof desc) =>
      db
        .select({ createdAt: transactionLogs.createdAt })
        .from(transactionLogs)
        .leftJoin(items, itemOfLog(req.organizationId!))
        .where(where)
        .orderBy(direction(transactionLogs.createdAt))
        .limit(1);
    const [[earliest], [latest]] = await Promise.all([boundary(asc), boundary(desc)]);

    res.json(earliest && latest ? { earliest: earliest.createdAt, latest: latest.createdAt } : null);
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/logs/date-bounds", "Failed to fetch log date bounds");
  }
});

router.patch("/logs/:id", requireOrgAdmin, async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    const patch: Partial<typeof transactionLogs.$inferInsert> = {};
    const organizationId = req.organizationId!;

    // items.amount follows from this ledger, so a row's stock side never changes: a correction
    // is a new, compensating movement.
    if (body.quantity !== undefined || body.item_code !== undefined || body.entry_type !== undefined) {
      throw new RequestError(
        "quantity, item_code and entry_type cannot be edited on a transaction log. Record a compensating movement (a return or a restock) instead.",
      );
    }
    if (body.project_id !== undefined) {
      patch.projectId = toTrimmedString(body.project_id);
      if (patch.projectId) await requireOwnProject(organizationId, patch.projectId);
    }
    if (body.created_at !== undefined) {
      const createdAt = toDate(body.created_at);
      if (!createdAt) throw new RequestError("Invalid created_at");
      patch.createdAt = createdAt;
    }
    if (Object.keys(patch).length === 0) throw new RequestError("No updatable fields provided");

    const logRow = and(
      eq(transactionLogs.organizationId, organizationId),
      eq(transactionLogs.id, toRouteParam(req.params.id)),
    );

    const updated = await db.transaction(async (tx) => {
      const [log] = await tx
        .select({ itemCode: transactionLogs.itemCode, entryType: transactionLogs.entryType })
        .from(transactionLogs)
        .where(logRow)
        .limit(1);
      if (!log) return null;

      const movesBalance = patch.projectId !== undefined && movesProjectAllocation(log.entryType);
      // Without its project, the units could never be returned.
      if (movesBalance && patch.projectId === null) {
        throw new RequestError("A checkout or return must stay on a project");
      }

      let previousProjectId: string | null = null;
      if (movesBalance) {
        // Under the lock every movement of the item takes, so no return lands between the
        // balance check below and the commit.
        if (!(await lockItem(tx, organizationId, log.itemCode))) {
          // The item was renamed between the two reads.
          throw new ConflictError("This movement's item changed while it was being edited. Reload and try again.");
        }
        // Read again: another edit of this row may have moved it.
        const [current] = await tx
          .select({ projectId: transactionLogs.projectId })
          .from(transactionLogs)
          .where(logRow)
          .limit(1);
        previousProjectId = current?.projectId ?? null;
      }

      const [row] = await tx.update(transactionLogs).set(patch).where(logRow).returning(LOG_FIELDS);
      if (!row) return null;

      if (movesBalance && patch.projectId !== previousProjectId) {
        for (const projectId of [previousProjectId, patch.projectId]) {
          if (!projectId) continue;
          // Below zero, one project would hold units it can return a second time.
          if ((await outstandingFor(tx, organizationId, log.itemCode, projectId)) < 0) {
            throw new ConflictError(
              "This change would leave a project with more of this item returned than checked out. Record a new movement instead of moving this one.",
            );
          }
        }
      }
      return row;
    });

    if (!updated) {
      res.status(404).json({ error: "Transaction log not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/inventory/logs/:id", "Failed to update transaction log", CONSTRAINTS);
  }
});

router.post("/checkout-batch", async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new RequestError("items must be a non-empty array");
    }
    if (body.items.length > MAX_BATCH_LINES) {
      throw new RequestError(`items cannot contain more than ${MAX_BATCH_LINES} lines`);
    }

    // Lines for one code are added up, so stock is checked against all of them together.
    const quantities = new Map<string, number>();
    for (const line of body.items.map(asRecord)) {
      const itemCode = toTrimmedString(line.item_code);
      if (!itemCode) throw new RequestError("Each item needs an item_code");
      const quantity = toInt(line.quantity, { min: 1 });
      if (quantity === null) throw new RequestError(`Quantity for ${itemCode} must be a positive whole number`);
      quantities.set(itemCode, (quantities.get(itemCode) ?? 0) + quantity);
    }

    const projectId = toTrimmedString(body.project_id);
    if (!projectId) throw new RequestError("project_id is required");
    const organizationId = req.organizationId!;
    await requireOwnProject(organizationId, projectId);

    // In a fixed order, so two batches sharing items cannot deadlock on each other's rows.
    const lines = [...quantities].sort(([a], [b]) => a.localeCompare(b));

    // The whole batch or none of it: one short item must not leave the others taken.
    const changes = await db.transaction(async (tx) => {
      const moved: StockChange[] = [];
      for (const [itemCode, quantity] of lines) {
        const { change } = await moveStock(tx, {
          organizationId,
          userId: req.userId,
          itemCode,
          kind: "checkout",
          quantity,
          projectId,
        });
        moved.push(change);
      }
      return moved;
    });

    dispatchStockAlerts(organizationId, req.userId!, changes);
    res.status(201).json({
      project_id: projectId,
      total_unique_items: lines.length,
      total_quantity: lines.reduce((total, [, quantity]) => total + quantity, 0),
    });
  } catch (error) {
    sendRouteError(res, error, "POST /api/inventory/checkout-batch", "Failed to check out items", CONSTRAINTS);
  }
});

router.post("/return", async (req: AuthRequest, res: Response) => {
  try {
    const body = asRecord(req.body);
    const itemCode = toTrimmedString(body.item_code);
    if (!itemCode) throw new RequestError("item_code is required");
    const quantity = requireQuantity(body.quantity);
    // Always named, like on a checkout: the balance a return is capped at is the project's.
    const projectId = toTrimmedString(body.project_id);
    if (!projectId) throw new RequestError("project_id is required");
    const organizationId = req.organizationId!;
    await requireOwnProject(organizationId, projectId);

    const { change, ...result } = await db.transaction((tx) =>
      moveStock(tx, { organizationId, userId: req.userId, itemCode, kind: "return", quantity, projectId }),
    );

    dispatchStockAlerts(organizationId, req.userId!, [change]);
    res.status(201).json(result);
  } catch (error) {
    sendRouteError(res, error, "POST /api/inventory/return", "Failed to process return", CONSTRAINTS);
  }
});

router.get("/returns/allocations", async (req: AuthRequest, res: Response) => {
  try {
    const itemCode = toTrimmedString(req.query.itemCode);
    if (!itemCode) {
      res.json([]);
      return;
    }

    const rows = await db
      .select({
        project_id: transactionLogs.projectId,
        project_name: projects.projectName,
        allocated_quantity: OUTSTANDING_QUANTITY,
      })
      .from(transactionLogs)
      .innerJoin(
        projects,
        and(
          eq(projects.organizationId, req.organizationId!),
          eq(projects.projectId, transactionLogs.projectId),
        ),
      )
      .where(
        and(
          eq(transactionLogs.organizationId, req.organizationId!),
          eq(transactionLogs.itemCode, itemCode),
          inArray(transactionLogs.entryType, PROJECT_ENTRY_TYPES),
        ),
      )
      .groupBy(transactionLogs.projectId, projects.projectName)
      .having(sql`${OUTSTANDING_QUANTITY} > 0`)
      .orderBy(desc(sql`max(${transactionLogs.createdAt})`));

    res.json(rows);
  } catch (error) {
    sendRouteError(
      res,
      error,
      "GET /api/inventory/returns/allocations",
      "Failed to fetch return allocations",
    );
  }
});

export default router;
