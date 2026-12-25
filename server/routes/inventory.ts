import type { Response } from "express";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../db/index.js";
import { items, locations, projects, transactionLogs, user, vendors } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { orgRouter } from "../lib/org-router.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { OUTSTANDING_QUANTITY } from "../lib/ledger.js";
import { PROJECT_ENTRY_TYPES, ledgerEntry, movesProjectAllocation } from "../lib/entry-types.js";
import { dispatchStockAlerts } from "../lib/stock-alerts.js";
import type { StockChange, StockLevels } from "../lib/stock-rules.js";
import { ConflictError, RequestError, sendRouteError } from "../lib/route-errors.js";
import {
  INT4_MAX,
  requireTextWithin,
  toDate,
  toInt,
  toRouteParam,
  toStringList,
  toTrimmedString,
} from "../lib/request-values.js";

/** Postgres foreign_key_violation (23503), wrapped by drizzle like 23505. */
function isForeignKeyViolation(error: unknown, constraint: string): boolean {
  const cause = (error as { cause?: unknown } | null | undefined)?.cause ?? error;
  const pg = cause as { code?: unknown; constraint_name?: unknown } | null | undefined;
  return pg?.code === "23503" && pg?.constraint_name === constraint;
}

const router = orgRouter();

const ITEM_TEXT = {
  item_code: "code",
  description: "description",
  category: "name",
  vendor_code: "code",
} as const;

const ABC_CURVES = ["A", "B", "C"] as const;
const TRANSACTION_TYPES = ["checkout", "restock"] as const;

const RESTOCK_LEVEL_MESSAGE = "restock_level cannot exceed optimal_inventory";
const DUPLICATE_ITEM_CODE_MESSAGE = "An item with that item_code already exists";
const RESERVED_ITEM_CODE_MESSAGE = 'item_code cannot be "." or ".."';
// A scanned batch should be bounded before it can fan out into stock movements
// and notifications; beyond this no operator can review what they checked out.
const MAX_BATCH_LINES = 200;
const RESERVED_CODES: Record<string, true> = { ".": true, "..": true };
const EXPECTED_AMOUNT_REQUIRED_MESSAGE =
  "expected_amount is required with amount: send the amount you last loaded";
const LOG_ITEM_CHANGED_MESSAGE =
  "This movement's item changed while it was being edited. Reload and try again.";
const UNBALANCED_MOVE_MESSAGE =
  "This change would leave a project with more of this item returned than checked out. Record a new movement instead of moving this one.";

/**
 * Low stock is a percentage of optimal_inventory (isLowStock in
 * src/types/inventory.ts), so a restock level above the optimal level describes
 * a shelf that is low and over-stocked at the same time, and the dashboard
 * showed both badges at once with no way for the user to resolve it.
 *
 * optimal_inventory 0 is the column default and means "not configured", so it
 * is deliberately not read as a ceiling of zero.
 */
function restockLevelExceedsOptimal(restockLevel: number, optimalInventory: number): boolean {
  return optimalInventory > 0 && restockLevel > optimalInventory;
}

/**
 * Drizzle returns camelCase property names for snake_case columns, and the
 * client reads these fields verbatim off the JSON (src/types/inventory.ts).
 * Selecting through these maps is what keeps the wire format snake_case
 * without a translation layer that could silently drop a renamed field.
 */
const ITEM_FIELDS = {
  item_code: items.itemCode,
  vendor_code: items.vendorCode,
  vendor_id: items.vendorId,
  category: items.category,
  description: items.description,
  amount: items.amount,
  initial_quantity: items.initialQuantity,
  restock_level: items.restockLevel,
  abc_curve: items.abcCurve,
  optimal_inventory: items.optimalInventory,
  unit_value: items.unitValue,
  reorder_point: items.reorderPoint,
  location_id: items.locationId,
  created_at: items.createdAt,
  updated_at: items.updatedAt,
};

const VENDOR_FIELDS = {
  id: vendors.id,
  name: vendors.name,
  contact_info: vendors.contactInfo,
};

const LOCATION_FIELDS = {
  id: locations.id,
  name: locations.name,
};

const LOG_FIELDS = {
  id: transactionLogs.id,
  user_id: transactionLogs.userId,
  project_id: transactionLogs.projectId,
  item_code: transactionLogs.itemCode,
  quantity: transactionLogs.quantity,
  transaction_type: transactionLogs.transactionType,
  entry_type: transactionLogs.entryType,
  created_at: transactionLogs.createdAt,
};

// Drizzle only nests a selection one level deep, so the item's own vendor and
// location come back as siblings and are folded into `items` on the way out.
const LOG_FIELDS_WITH_RELATIONS = {
  ...LOG_FIELDS,
  profile: {
    id: user.id,
    full_name: user.name,
  },
  projects: {
    project_id: projects.projectId,
    project_name: projects.projectName,
    is_active: projects.isActive,
    created_at: projects.createdAt,
    updated_at: projects.updatedAt,
  },
  items: ITEM_FIELDS,
  item_vendor: VENDOR_FIELDS,
  item_location: LOCATION_FIELDS,
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The three columns stock status depends on, from an ITEM_FIELDS row. */
function levelsOf(row: { amount: number; optimal_inventory: number; abc_curve: string }): StockLevels {
  return { amount: row.amount, optimalInventory: row.optimal_inventory, abcCurve: row.abc_curve };
}

/**
 * What is still checked out of `projectId` for `itemCode`: the balance
 * POST /return caps a return at. Call it with the item's row locked, so no
 * other movement of that item can change the answer before the caller commits.
 */
async function outstandingFor(
  tx: Tx,
  organizationId: string,
  itemCode: string,
  projectId: string,
): Promise<number> {
  const [balance] = await tx
    .select({ outstanding: OUTSTANDING_QUANTITY })
    .from(transactionLogs)
    .where(
      and(
        eq(transactionLogs.organizationId, organizationId),
        eq(transactionLogs.itemCode, itemCode),
        eq(transactionLogs.projectId, projectId),
        inArray(transactionLogs.entryType, PROJECT_ENTRY_TYPES),
      ),
    );
  return balance?.outstanding ?? 0;
}

/** A vendor id from the body is only usable if the caller's org owns it. */
async function isOwnVendor(id: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: vendors.id })
    .from(vendors)
    .where(and(eq(vendors.organizationId, organizationId), eq(vendors.id, id)))
    .limit(1);
  return Boolean(row);
}

async function isOwnLocation(id: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.organizationId, organizationId), eq(locations.id, id)))
    .limit(1);
  return Boolean(row);
}

async function isOwnProject(projectId: string, organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ projectId: projects.projectId })
    .from(projects)
    .where(and(eq(projects.organizationId, organizationId), eq(projects.projectId, projectId)))
    .limit(1);
  return Boolean(row);
}

type LogFilters = { ok: true; conditions: SQL[] } | { ok: false; message: string };

/**
 * Shared by GET /logs and GET /logs/date-bounds. The bounds endpoint honours
 * every filter except the date range, because its whole job is to report the
 * range the other filters can actually reach.
 */
function buildLogConditions(req: AuthRequest, options: { includeDateRange: boolean }): LogFilters {
  const conditions: SQL[] = [eq(transactionLogs.organizationId, req.organizationId!)];

  if (options.includeDateRange) {
    if (req.query.startDate !== undefined) {
      const startDate = toDate(req.query.startDate);
      if (!startDate) return { ok: false, message: "Invalid startDate" };
      conditions.push(gte(transactionLogs.createdAt, startDate));
    }
    if (req.query.endDate !== undefined) {
      const endDate = toDate(req.query.endDate);
      if (!endDate) return { ok: false, message: "Invalid endDate" };
      // Exclusive. The client sends local midnight AFTER its end day (see
      // getLogPeriodBounds in src/lib/logPeriod.ts), which is the only way a
      // server with no knowledge of the caller's timezone can honour an
      // inclusive local calendar day. With lte and a bare YYYY-MM-DD the end
      // landed on 00:00Z of the end day itself and excluded all of it.
      conditions.push(lt(transactionLogs.createdAt, endDate));
    }
  }

  const type = toTrimmedString(req.query.type);
  if (type) {
    if (!TRANSACTION_TYPES.includes(type as (typeof TRANSACTION_TYPES)[number])) {
      return { ok: false, message: "Invalid type" };
    }
    conditions.push(eq(transactionLogs.transactionType, type));
  }

  const entryTypes = toStringList(req.query.entryType);
  if (entryTypes.length > 0) {
    conditions.push(inArray(transactionLogs.entryType, entryTypes));
  }

  // Category lives on the item, not the ledger row, so it filters through the
  // joined items table that every log query already carries.
  const category = toTrimmedString(req.query.category);
  if (category) conditions.push(eq(items.category, category));

  const projectId = toTrimmedString(req.query.projectId);
  if (projectId) conditions.push(eq(transactionLogs.projectId, projectId));

  const itemCode = toTrimmedString(req.query.itemCode);
  if (itemCode) conditions.push(eq(transactionLogs.itemCode, itemCode));

  const userId = toTrimmedString(req.query.userId);
  if (userId) conditions.push(eq(transactionLogs.userId, userId));

  return { ok: true, conditions };
}

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    // Same contract as GET /logs: a cap by default, explicit limit/offset for
    // clients that page, and the filtered total in a header. Stock screens
    // re-read this constantly, so it must never silently become "every row
    // the org has, forever".
    const limit = Math.min(toInt(toTrimmedString(req.query.limit) ?? undefined, { min: 1 }) ?? 1000, 1000);
    const offset = toInt(toTrimmedString(req.query.offset) ?? undefined, { min: 0 }) ?? 0;

    const [rows, totals] = await Promise.all([
      db
        .select({ ...ITEM_FIELDS, vendors: VENDOR_FIELDS })
        .from(items)
        .leftJoin(
          vendors,
          and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, req.organizationId!)),
        )
        .where(eq(items.organizationId, req.organizationId!))
        .orderBy(asc(items.itemCode))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(items).where(eq(items.organizationId, req.organizationId!)),
    ]);
    res.setHeader("X-Total-Count", String(totals[0]?.total ?? 0));

    // An unmatched left join yields an all-null nested object rather than
    // null, which would read as a present vendor with no name on the client.
    res.json(rows.map((row) => ({ ...row, vendors: row.vendors?.id ? row.vendors : null })));
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory", "Failed to fetch items");
  }
});

router.get("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const [row] = await db
      .select({ ...ITEM_FIELDS, vendors: VENDOR_FIELDS })
      .from(items)
      .leftJoin(vendors, and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, req.organizationId!)))
      .where(
        and(
          eq(items.organizationId, req.organizationId!),
          // Scanners uppercase codes; older labels carry a different case.
          sql`lower(${items.itemCode}) = lower(${toRouteParam(req.params.itemCode)})`,
        ),
      )
      .limit(1);

    if (!row) {
      res.status(404).json({ error: "Item not found" });
      return;
    }

    res.json({ ...row, vendors: row.vendors?.id ? row.vendors : null });
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/items/:itemCode", "Failed to fetch item");
  }
});

router.post("/items", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    requireTextWithin(body, ITEM_TEXT);

    const itemCode = toTrimmedString(body.item_code);
    if (!itemCode) {
      res.status(400).json({ error: "item_code is required" });
      return;
    }
    if (Object.hasOwn(RESERVED_CODES, itemCode)) {
      res.status(400).json({ error: RESERVED_ITEM_CODE_MESSAGE });
      return;
    }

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
      res.status(400).json({ error: "Numeric fields must be non-negative whole numbers" });
      return;
    }

    if (restockLevelExceedsOptimal(restockLevel, optimalInventory)) {
      res.status(400).json({ error: RESTOCK_LEVEL_MESSAGE });
      return;
    }

    let reorderPoint: number | null = null;
    if (body.reorder_point !== undefined && body.reorder_point !== null) {
      reorderPoint = toInt(body.reorder_point, { min: 0 });
      if (reorderPoint === null) {
        res.status(400).json({ error: "reorder_point must be a non-negative whole number" });
        return;
      }
    }

    const abcCurve = toTrimmedString(body.abc_curve) ?? "C";
    if (!ABC_CURVES.includes(abcCurve as (typeof ABC_CURVES)[number])) {
      res.status(400).json({ error: "abc_curve must be A, B or C" });
      return;
    }

    const organizationId = req.organizationId!;

    const vendorId = toTrimmedString(body.vendor_id);
    const locationId = toTrimmedString(body.location_id);
    // Two independent ownership reads, so they go out together rather than
    // stacking round-trips before the write even starts.
    const [vendorOwned, locationOwned] = await Promise.all([
      vendorId ? isOwnVendor(vendorId, organizationId) : Promise.resolve(true),
      locationId ? isOwnLocation(locationId, organizationId) : Promise.resolve(true),
    ]);
    if (vendorId && !vendorOwned) {
      res.status(400).json({ error: "Unknown vendor_id" });
      return;
    }
    if (locationId && !locationOwned) {
      res.status(400).json({ error: "Unknown location_id" });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(items)
        .values({
          id: crypto.randomUUID(),
          // The organisation always comes from the session, never from the body.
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

      // Stock that arrives with the item is still stock movement; the ledger
      // has to show where the opening quantity came from, and it has to land
      // with the item or the two can never be reconciled.
      if (amount > 0) {
        await tx.insert(transactionLogs).values({
          id: crypto.randomUUID(),
          organizationId,
          itemCode,
          userId: req.userId ?? null,
          quantity: amount,
          ...ledgerEntry("added_item"),
        });
      }

      return row;
    });

    dispatchStockAlerts(organizationId, [
      {
        itemCode: created.item_code,
        description: created.description,
        before: null,
        after: levelsOf(created),
      },
    ]);
    res.status(201).json(created);
  } catch (error) {
    if (
      isUniqueViolation(error, "items_org_code_idx") ||
      isUniqueViolation(error, "items_org_code_lower_idx")
    ) {
      res.status(409).json({ error: DUPLICATE_ITEM_CODE_MESSAGE });
      return;
    }
    // The ownership reads run before the insert; a reference deleted in
    // between would otherwise surface as a 500 from the FK.
    if (
      isForeignKeyViolation(error, "items_org_vendor_fk") ||
      isForeignKeyViolation(error, "items_vendor_id_vendors_id_fk")
    ) {
      res.status(400).json({ error: "Unknown vendor_id" });
      return;
    }
    if (
      isForeignKeyViolation(error, "items_org_location_fk") ||
      isForeignKeyViolation(error, "items_location_id_locations_id_fk")
    ) {
      res.status(400).json({ error: "Unknown location_id" });
      return;
    }
    sendRouteError(res, error, "POST /api/inventory/items", "Failed to create item");
  }
});

router.patch("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<typeof items.$inferInsert> = {};
    requireTextWithin(body, ITEM_TEXT);

    if (body.item_code !== undefined) {
      const nextCode = toTrimmedString(body.item_code);
      if (!nextCode) {
        res.status(400).json({ error: "item_code cannot be empty" });
        return;
      }
      if (Object.hasOwn(RESERVED_CODES, nextCode)) {
        res.status(400).json({ error: RESERVED_ITEM_CODE_MESSAGE });
        return;
      }
      patch.itemCode = nextCode;
    }
    if (body.description !== undefined) patch.description = toTrimmedString(body.description) ?? "";
    if (body.category !== undefined) patch.category = toTrimmedString(body.category) ?? "";
    if (body.vendor_code !== undefined) patch.vendorCode = toTrimmedString(body.vendor_code);

    if (body.vendor_id !== undefined || body.location_id !== undefined) {
      const vendorId = body.vendor_id !== undefined ? toTrimmedString(body.vendor_id) : null;
      const locationId = body.location_id !== undefined ? toTrimmedString(body.location_id) : null;
      const [vendorOwned, locationOwned] = await Promise.all([
        vendorId ? isOwnVendor(vendorId, req.organizationId!) : Promise.resolve(true),
        locationId ? isOwnLocation(locationId, req.organizationId!) : Promise.resolve(true),
      ]);
      if (vendorId && !vendorOwned) {
        res.status(400).json({ error: "Unknown vendor_id" });
        return;
      }
      if (locationId && !locationOwned) {
        res.status(400).json({ error: "Unknown location_id" });
        return;
      }
      if (body.vendor_id !== undefined) patch.vendorId = vendorId;
      if (body.location_id !== undefined) patch.locationId = locationId;
    }

    if (body.abc_curve !== undefined) {
      const abcCurve = toTrimmedString(body.abc_curve);
      if (!abcCurve || !ABC_CURVES.includes(abcCurve as (typeof ABC_CURVES)[number])) {
        res.status(400).json({ error: "abc_curve must be A, B or C" });
        return;
      }
      patch.abcCurve = abcCurve;
    }

    let expectedAmount: number | null = null;
    if (body.amount !== undefined) {
      const amount = toInt(body.amount, { min: 0 });
      if (amount === null) {
        res.status(400).json({ error: "amount must be a non-negative whole number" });
        return;
      }
      // An absolute count is only safe against the count it was taken from: a
      // checkout landing between loading the item and saving would otherwise be
      // silently undone by the save.
      expectedAmount = toInt(body.expected_amount, { min: 0 });
      if (expectedAmount === null) {
        res.status(400).json({ error: EXPECTED_AMOUNT_REQUIRED_MESSAGE });
        return;
      }
      patch.amount = amount;
    }
    if (body.initial_quantity !== undefined) {
      const initialQuantity = toInt(body.initial_quantity, { min: 0 });
      if (initialQuantity === null) {
        res.status(400).json({ error: "initial_quantity must be a non-negative whole number" });
        return;
      }
      patch.initialQuantity = initialQuantity;
    }
    if (body.restock_level !== undefined) {
      const restockLevel = toInt(body.restock_level, { min: 0 });
      if (restockLevel === null) {
        res.status(400).json({ error: "restock_level must be a non-negative whole number" });
        return;
      }
      patch.restockLevel = restockLevel;
    }
    if (body.optimal_inventory !== undefined) {
      const optimalInventory = toInt(body.optimal_inventory, { min: 0 });
      if (optimalInventory === null) {
        res.status(400).json({ error: "optimal_inventory must be a non-negative whole number" });
        return;
      }
      patch.optimalInventory = optimalInventory;
    }
    if (body.unit_value !== undefined) {
      const unitValue = toInt(body.unit_value, { min: 0 });
      if (unitValue === null) {
        res.status(400).json({ error: "unit_value must be a non-negative whole number" });
        return;
      }
      patch.unitValue = unitValue;
    }
    if (body.reorder_point !== undefined) {
      if (body.reorder_point === null) {
        patch.reorderPoint = null;
      } else {
        const reorderPoint = toInt(body.reorder_point, { min: 0 });
        if (reorderPoint === null) {
          res.status(400).json({ error: "reorder_point must be a non-negative whole number" });
          return;
        }
        patch.reorderPoint = reorderPoint;
      }
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: "No updatable fields provided" });
      return;
    }

    const organizationId = req.organizationId!;
    const currentCode = toRouteParam(req.params.itemCode);

    const updated = await db.transaction(async (tx) => {
      // Locked, not merely read: the amount delta below is measured against
      // this row, so a concurrent edit landing between the read and the write
      // would make the ledger row describe a movement that never happened.
      const [current] = await tx
        .select({
          amount: items.amount,
          restockLevel: items.restockLevel,
          optimalInventory: items.optimalInventory,
          abcCurve: items.abcCurve,
        })
        .from(items)
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, currentCode)))
        .limit(1)
        .for("update");

      if (!current) return null;

      if (expectedAmount !== null && current.amount !== expectedAmount) {
        throw new ConflictError(
          `Stock for ${currentCode} changed since it was loaded: expected ${expectedAmount}, now ${current.amount}. Reload the item and enter the count again.`,
        );
      }

      // Checked against the merged row rather than the body alone: a patch
      // that raises restock_level by itself can still put it above the optimal
      // level the item already carries.
      if (
        restockLevelExceedsOptimal(
          patch.restockLevel ?? current.restockLevel,
          patch.optimalInventory ?? current.optimalInventory,
        )
      ) {
        throw new RequestError(RESTOCK_LEVEL_MESSAGE);
      }

      const [row] = await tx
        .update(items)
        .set(patch)
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, currentCode)))
        .returning(ITEM_FIELDS);

      if (!row) return null;

      // transaction_logs_org_item_fk is ON UPDATE CASCADE, so the rename carries
      // the movement history with the item instead of leaving it dangling.
      // An amount corrected from the item screen is stock movement like any
      // other, and it used to be written straight to items.amount with nothing
      // in the ledger. The input log and items.amount could then never be
      // reconciled: the running total the ledger implies drifted from the
      // stored amount, with no row saying why or who did it.
      //
      // The row carries the delta on the side the stock moved, under its own
      // entry type, so a correction is never read back as a restock or a
      // checkout.
      if (patch.amount !== undefined && patch.amount !== current.amount) {
        const delta = patch.amount - current.amount;
        await tx.insert(transactionLogs).values({
          id: crypto.randomUUID(),
          organizationId,
          itemCode: row.item_code,
          userId: req.userId ?? null,
          quantity: Math.abs(delta),
          ...ledgerEntry(delta > 0 ? "adjustment_in" : "adjustment_out"),
        });
      }

      return {
        row,
        before: {
          amount: current.amount,
          optimalInventory: current.optimalInventory,
          abcCurve: current.abcCurve,
        },
      };
    });

    if (!updated) {
      res.status(404).json({ error: "Item not found" });
      return;
    }

    dispatchStockAlerts(organizationId, [
      {
        itemCode: updated.row.item_code,
        description: updated.row.description,
        before: updated.before,
        after: levelsOf(updated.row),
      },
    ]);
    res.json(updated.row);
  } catch (error) {
    if (
      isUniqueViolation(error, "items_org_code_idx") ||
      isUniqueViolation(error, "items_org_code_lower_idx")
    ) {
      res.status(409).json({ error: DUPLICATE_ITEM_CODE_MESSAGE });
      return;
    }
    if (
      isForeignKeyViolation(error, "items_org_vendor_fk") ||
      isForeignKeyViolation(error, "items_vendor_id_vendors_id_fk")
    ) {
      res.status(400).json({ error: "Unknown vendor_id" });
      return;
    }
    if (
      isForeignKeyViolation(error, "items_org_location_fk") ||
      isForeignKeyViolation(error, "items_location_id_locations_id_fk")
    ) {
      res.status(400).json({ error: "Unknown location_id" });
      return;
    }
    sendRouteError(res, error, "PATCH /api/inventory/items/:itemCode", "Failed to update item");
  }
});

router.delete("/items/:itemCode", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = req.organizationId!;
    const itemCode = toRouteParam(req.params.itemCode);

    const deleted = await db.transaction(async (tx) => {
      // Locked first, like every other stock writer: a checkout or restock that
      // commits while this delete is deciding would otherwise be deleted with the
      // item, ledger row and all, after it had already answered 201.
      const [target] = await tx
        .select({ id: items.id })
        .from(items)
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, itemCode)))
        .limit(1)
        .for("update");
      if (!target) return null;

      // The ledger keys on item_code, not on the item's id, so its rows survive
      // the delete and a later item reusing the code would inherit another
      // item's movements. An item with real history is retired, never removed.
      //
      // Its own opening row is the one exception. POST /items writes an
      // 'added_item' row for the quantity the item was created with, so every
      // item created with stock was born undeletable and a mistyped code could
      // not be taken back. Those rows describe this item alone, and they are
      // removed with it below. A null entry_type predates the finer reasons and
      // counts as movement, because nothing records that it was not.
      const [movement] = await tx
        .select({ id: transactionLogs.id })
        .from(transactionLogs)
        .where(
          and(
            eq(transactionLogs.organizationId, organizationId),
            eq(transactionLogs.itemCode, itemCode),
            or(isNull(transactionLogs.entryType), ne(transactionLogs.entryType, "added_item")),
          ),
        )
        .limit(1);
      if (movement) {
        throw new ConflictError("This item has movement history and cannot be deleted. Retire it instead.");
      }

      // Deleted before the item because transaction_logs_org_item_fk refuses an
      // item delete while any ledger row still points at it. An 'added_item'
      // row left behind would also be inherited by the next item to take that
      // code.
      await tx
        .delete(transactionLogs)
        .where(
          and(eq(transactionLogs.organizationId, organizationId), eq(transactionLogs.itemCode, itemCode)),
        );

      const [row] = await tx
        .delete(items)
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, itemCode)))
        .returning({
          item_code: items.itemCode,
          description: items.description,
          amount: items.amount,
          optimal_inventory: items.optimalInventory,
          abc_curve: items.abcCurve,
        });

      return row;
    });

    if (!deleted) {
      res.status(404).json({ error: "Item not found" });
      return;
    }

    dispatchStockAlerts(organizationId, [
      {
        itemCode: deleted.item_code,
        description: deleted.description,
        before: levelsOf(deleted),
        after: null,
      },
    ]);
    res.json({ message: "Deleted", item_code: deleted.item_code });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/inventory/items/:itemCode", "Failed to delete item");
  }
});

router.post("/restock", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    // Every sibling route reads snake_case; this one read camelCase alone, so
    // a caller that followed the rest of the API got "itemCode is required"
    // for a body that named the field the documented way. Both spellings are
    // accepted and the message names the snake_case one.
    const itemCode = toTrimmedString(body.item_code ?? body.itemCode);
    if (!itemCode) {
      res.status(400).json({ error: "item_code is required" });
      return;
    }

    const quantity = toInt(body.quantity, { min: 1 });
    if (quantity === null) {
      res.status(400).json({ error: "quantity must be a positive whole number" });
      return;
    }

    // Same two spellings as item_code above.
    const restockLevelInput = body.restock_level ?? body.restockLevel;
    let restockLevel: number | null = null;
    if (restockLevelInput !== undefined && restockLevelInput !== null) {
      restockLevel = toInt(restockLevelInput, { min: 0 });
      if (restockLevel === null) {
        res.status(400).json({ error: "restock_level must be a non-negative whole number" });
        return;
      }
    }

    const result = await db.transaction(async (tx) => {
      // Read under the same lock the update takes, so a concurrent restock or
      // checkout cannot raise the amount between this ceiling check and the
      // SQL increment below.
      const [stock] = await tx
        .select({ amount: items.amount })
        .from(items)
        .where(and(eq(items.organizationId, req.organizationId!), eq(items.itemCode, itemCode)))
        .limit(1)
        .for("update");
      if (!stock) throw new RequestError(`Unknown item ${itemCode}`);
      if (stock.amount + quantity > INT4_MAX) {
        throw new ConflictError(`Restock would exceed the maximum item quantity (${INT4_MAX})`);
      }

      const [updated] = await tx
        .update(items)
        // Incremented in SQL rather than read-then-written so two concurrent
        // restocks of the same code cannot overwrite each other's addition.
        .set({
          amount: sql`${items.amount} + ${quantity}`,
          ...(restockLevel === null ? {} : { restockLevel }),
        })
        .where(and(eq(items.organizationId, req.organizationId!), eq(items.itemCode, itemCode)))
        .returning(ITEM_FIELDS);

      if (!updated) throw new RequestError(`Unknown item ${itemCode}`);

      // Checked after the update and inside the transaction: the ceiling is the
      // item's own optimal level, and throwing here rolls the increment back.
      if (restockLevel !== null && restockLevelExceedsOptimal(restockLevel, updated.optimal_inventory)) {
        throw new RequestError(RESTOCK_LEVEL_MESSAGE);
      }

      const [log] = await tx
        .insert(transactionLogs)
        .values({
          id: crypto.randomUUID(),
          organizationId: req.organizationId!,
          itemCode,
          userId: req.userId ?? null,
          quantity,
          ...ledgerEntry("restock"),
        })
        .returning(LOG_FIELDS);

      return { item: updated, log };
    });

    dispatchStockAlerts(req.organizationId!, [
      {
        itemCode: result.item.item_code,
        description: result.item.description,
        before: { ...levelsOf(result.item), amount: result.item.amount - quantity },
        after: levelsOf(result.item),
        movement: { kind: "restock_received", quantity },
      },
    ]);
    res.status(201).json(result);
  } catch (error) {
    sendRouteError(res, error, "POST /api/inventory/restock", "Failed to restock item");
  }
});

router.get("/logs", async (req: AuthRequest, res: Response) => {
  try {
    const filters = buildLogConditions(req, { includeDateRange: true });
    if (!filters.ok) {
      res.status(400).json({ error: filters.message });
      return;
    }

    // Explicit pagination on the heaviest listing in the app: four joins over
    // a table that only ever grows. `limit` defaults to the cap, so a client
    // that never paginates still gets at most the 1000 newest rows rather than
    // the whole table, and `offset` pages within the filtered set. The total
    // rides along in a header, so a client can build page controls without a
    // second response shape.
    const limit = Math.min(toInt(toTrimmedString(req.query.limit) ?? undefined, { min: 1 }) ?? 1000, 1000);
    const offset = toInt(toTrimmedString(req.query.offset) ?? undefined, { min: 0 }) ?? 0;

    const [rows, totals] = await Promise.all([
      db
        .select(LOG_FIELDS_WITH_RELATIONS)
        .from(transactionLogs)
        .leftJoin(
          items,
          and(eq(items.organizationId, req.organizationId!), eq(items.itemCode, transactionLogs.itemCode)),
        )
        .leftJoin(
          vendors,
          and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, req.organizationId!)),
        )
        .leftJoin(
          locations,
          and(eq(locations.id, items.locationId), eq(locations.organizationId, req.organizationId!)),
        )
        .leftJoin(
          projects,
          and(
            eq(projects.organizationId, req.organizationId!),
            eq(projects.projectId, transactionLogs.projectId),
          ),
        )
        .leftJoin(user, eq(user.id, transactionLogs.userId))
        .where(and(...filters.conditions))
        .orderBy(desc(transactionLogs.createdAt))
        .limit(limit)
        .offset(offset),
      // Same predicate as the page query, so the header is the page's total —
      // and the same items join, because the category filter lives there.
      db
        .select({ total: count() })
        .from(transactionLogs)
        .leftJoin(
          items,
          and(eq(items.organizationId, req.organizationId!), eq(items.itemCode, transactionLogs.itemCode)),
        )
        .where(and(...filters.conditions)),
    ]);
    res.setHeader("X-Total-Count", String(totals[0]?.total ?? 0));

    // Collapse all-null nested objects from unmatched left joins to null, so
    // the client's `log.projects && …` and `log.items?.category` checks read
    // the absence of a relation as absence rather than as blank values.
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

router.get("/logs/date-bounds", async (req: AuthRequest, res: Response) => {
  try {
    const filters = buildLogConditions(req, { includeDateRange: false });
    if (!filters.ok) {
      res.status(400).json({ error: filters.message });
      return;
    }

    // Two ordered single-row reads rather than min()/max(): both walk the
    // (organization_id, created_at) index and come back as real Date values.
    const boundsQuery = (direction: "asc" | "desc") =>
      db
        .select({ createdAt: transactionLogs.createdAt })
        .from(transactionLogs)
        .leftJoin(
          items,
          and(eq(items.organizationId, req.organizationId!), eq(items.itemCode, transactionLogs.itemCode)),
        )
        .where(and(...filters.conditions))
        .orderBy(direction === "asc" ? asc(transactionLogs.createdAt) : desc(transactionLogs.createdAt))
        .limit(1);

    const [earliestRows, latestRows] = await Promise.all([boundsQuery("asc"), boundsQuery("desc")]);

    if (!earliestRows[0] || !latestRows[0]) {
      res.json(null);
      return;
    }

    res.json({
      earliest: earliestRows[0].createdAt.toISOString(),
      latest: latestRows[0].createdAt.toISOString(),
    });
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/logs/date-bounds", "Failed to fetch log date bounds");
  }
});

router.patch("/logs/:id", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Partial<typeof transactionLogs.$inferInsert> = {};

    // items.amount is derived from this ledger, so a rewritten quantity, code
    // or entry type moves the history without moving the stock and there is no
    // longer any record of which of the two is right. An append-only ledger
    // that can be rewritten is not a ledger: a stock-affecting correction goes
    // in as a new compensating movement instead. Only the fields that cannot
    // touch stock — which project the movement was for, and when it happened —
    // are editable here.
    if (body.quantity !== undefined || body.item_code !== undefined || body.entry_type !== undefined) {
      res.status(400).json({
        error:
          "quantity, item_code and entry_type cannot be edited on a transaction log. Record a compensating movement (a return or a restock) instead.",
      });
      return;
    }

    if (body.project_id !== undefined) {
      const projectId = toTrimmedString(body.project_id);
      // The foreign key alone is satisfied by any organisation's project, which
      // would park this org's movement under another tenant's job.
      if (projectId && !(await isOwnProject(projectId, req.organizationId!))) {
        res.status(400).json({ error: "Unknown project_id" });
        return;
      }
      patch.projectId = projectId;
    }

    if (body.created_at !== undefined) {
      const createdAt = toDate(body.created_at);
      if (!createdAt) {
        res.status(400).json({ error: "Invalid created_at" });
        return;
      }
      patch.createdAt = createdAt;
    }

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: "No updatable fields provided" });
      return;
    }

    const organizationId = req.organizationId!;
    const logId = toRouteParam(req.params.id);
    const logRow = and(eq(transactionLogs.organizationId, organizationId), eq(transactionLogs.id, logId));

    const updated = await db.transaction(async (tx) => {
      const [log] = await tx
        .select({ itemCode: transactionLogs.itemCode, entryType: transactionLogs.entryType })
        .from(transactionLogs)
        .where(logRow)
        .limit(1);
      if (!log) return null;

      // A checkout or return is defined by its project. Clearing the project
      // would leave an outstanding balance no return can ever be scoped to.
      if (patch.projectId === null && movesProjectAllocation(log.entryType)) {
        throw new RequestError("A checkout or return must stay on a project");
      }

      // A checkout or a return carries an outstanding balance, and POST /return
      // trusts it. Moving one to another project after its units came back used
      // to leave the old project negative and the new one holding units that
      // could be returned a second time, inflating stock. The item row is the
      // lock every movement of this item already takes, so no return can land
      // between the check below and the commit. entry_type cannot change (it is
      // refused above), so reading it before the lock is safe.
      const movesBalance = patch.projectId !== undefined && movesProjectAllocation(log.entryType);

      let previousProjectId: string | null = null;
      if (movesBalance) {
        const [locked] = await tx
          .select({ id: items.id })
          .from(items)
          .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, log.itemCode)))
          .limit(1)
          .for("update");
        // Only an item rename committing between the two reads gets here.
        if (!locked) throw new ConflictError(LOG_ITEM_CHANGED_MESSAGE);

        // Re-read under the lock: another edit of this row may have moved it.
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
          if ((await outstandingFor(tx, organizationId, log.itemCode, projectId)) < 0) {
            throw new ConflictError(UNBALANCED_MOVE_MESSAGE);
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
    if (
      isForeignKeyViolation(error, "transaction_logs_org_project_fk") ||
      isForeignKeyViolation(error, "transaction_logs_project_id_project_id_fk")
    ) {
      res.status(400).json({ error: "Unknown project_id" });
      return;
    }
    sendRouteError(res, error, "PATCH /api/inventory/logs/:id", "Failed to update transaction log");
  }
});

router.post("/checkout-batch", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: "items must be a non-empty array" });
      return;
    }
    if (body.items.length > MAX_BATCH_LINES) {
      res.status(400).json({ error: `items cannot contain more than ${MAX_BATCH_LINES} lines` });
      return;
    }

    // One line per code: duplicate lines used to lock and check only their own
    // quantity, so a split batch could spend the same units twice.
    const quantities = new Map<string, number>();
    for (const raw of body.items) {
      const line = (raw ?? {}) as Record<string, unknown>;
      const itemCode = toTrimmedString(line.item_code);
      const quantity = toInt(line.quantity, { min: 1 });
      if (!itemCode) {
        res.status(400).json({ error: "Each item needs an item_code" });
        return;
      }
      if (quantity === null) {
        res.status(400).json({ error: `Quantity for ${itemCode} must be a positive whole number` });
        return;
      }
      quantities.set(itemCode, (quantities.get(itemCode) ?? 0) + quantity);
    }

    const projectId = toTrimmedString(body.project_id);
    if (!projectId) {
      res.status(400).json({ error: "project_id is required" });
      return;
    }

    // The client also sends organizationId. It is ignored: the request body is
    // caller-controlled, so honouring it would let anyone check stock out of
    // another tenant's inventory. The session's org is the only authority.
    const organizationId = req.organizationId!;

    if (!(await isOwnProject(projectId, organizationId))) {
      res.status(400).json({ error: "Unknown project_id" });
      return;
    }

    // Locked in a fixed order rather than the client's: two batches sharing two
    // items would otherwise each hold the row the other is waiting for, and one
    // of them dies as a deadlock victim.
    const orderedLines = [...quantities]
      .map(([itemCode, quantity]) => ({ itemCode, quantity }))
      .sort((a, b) => a.itemCode.localeCompare(b.itemCode));

    // One transaction for the whole batch: a scan that decrements three items
    // and then finds the fourth short must leave stock exactly as it was,
    // otherwise the counts and the ledger disagree with no way to tell which.
    const result = await db.transaction(async (tx) => {
      let totalQuantity = 0;
      const changes: StockChange[] = [];

      for (const line of orderedLines) {
        const [stock] = await tx
          .select({
            amount: items.amount,
            description: items.description,
            optimalInventory: items.optimalInventory,
            abcCurve: items.abcCurve,
          })
          .from(items)
          .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, line.itemCode)))
          .limit(1)
          // Locks the row for the life of the transaction so a concurrent
          // checkout cannot spend the same units between check and decrement.
          .for("update");

        if (!stock) throw new RequestError(`Unknown item ${line.itemCode}`);
        if (stock.amount < line.quantity) {
          throw new RequestError(
            `Insufficient stock for ${line.itemCode}: ${stock.amount} available, ${line.quantity} requested`,
          );
        }

        await tx
          .update(items)
          .set({ amount: sql`${items.amount} - ${line.quantity}` })
          .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, line.itemCode)));

        await tx.insert(transactionLogs).values({
          id: crypto.randomUUID(),
          organizationId,
          itemCode: line.itemCode,
          projectId,
          userId: req.userId ?? null,
          quantity: line.quantity,
          ...ledgerEntry("checkout"),
        });

        // Exact, not re-read: the row is locked FOR UPDATE until commit.
        changes.push({
          itemCode: line.itemCode,
          description: stock.description,
          before: {
            amount: stock.amount,
            optimalInventory: stock.optimalInventory,
            abcCurve: stock.abcCurve,
          },
          after: {
            amount: stock.amount - line.quantity,
            optimalInventory: stock.optimalInventory,
            abcCurve: stock.abcCurve,
          },
          movement: { kind: "checkout_recorded", quantity: line.quantity },
        });

        totalQuantity += line.quantity;
      }

      return {
        summary: {
          project_id: projectId,
          total_unique_items: orderedLines.length,
          total_quantity: totalQuantity,
        },
        changes,
      };
    });

    dispatchStockAlerts(organizationId, result.changes);
    res.status(201).json(result.summary);
  } catch (error) {
    if (
      isForeignKeyViolation(error, "transaction_logs_org_project_fk") ||
      isForeignKeyViolation(error, "transaction_logs_project_id_project_id_fk")
    ) {
      res.status(400).json({ error: "Unknown project_id" });
      return;
    }
    sendRouteError(res, error, "POST /api/inventory/checkout-batch", "Failed to check out items");
  }
});

router.post("/return", async (req: AuthRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;

    const itemCode = toTrimmedString(body.item_code);
    if (!itemCode) {
      res.status(400).json({ error: "item_code is required" });
      return;
    }

    const quantity = toInt(body.quantity, { min: 1 });
    if (quantity === null) {
      res.status(400).json({ error: "quantity must be a positive whole number" });
      return;
    }

    // Required, like it is on checkout-batch, and for the same reason: a
    // checkout always names a project, so the units a return reverses always
    // belong to one.
    //
    // It used to be optional, and that made the outstanding balance mean two
    // different things. Omitting it computed the balance across the whole
    // organisation and wrote the ledger row with project_id NULL — a row the
    // project-scoped balance then excluded. Returning once without a project
    // and once with it therefore credited the same checkout twice, and the
    // cycle repeated without bound. One scoping rule is the fix.
    const projectId = toTrimmedString(body.project_id);
    if (!projectId) {
      res.status(400).json({ error: "project_id is required" });
      return;
    }

    const organizationId = req.organizationId!;

    // Scope the identifier to the caller's organisation before it reaches the
    // balance filter or the ledger row. checkout-batch and PATCH /logs/:id both
    // do this; this route did not, so another tenant's project id could be
    // stamped onto this organisation's ledger.
    if (!(await isOwnProject(projectId, organizationId))) {
      res.status(400).json({ error: "Unknown project_id" });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [stock] = await tx
        .select({ itemCode: items.itemCode, amount: items.amount })
        .from(items)
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, itemCode)))
        .limit(1)
        // Locked before the outstanding balance is read so two concurrent
        // returns cannot each see the same units as still returnable.
        .for("update");

      if (!stock) throw new RequestError(`Unknown item ${itemCode}`);
      if (stock.amount + quantity > INT4_MAX) {
        throw new ConflictError(`Return would exceed the maximum item quantity (${INT4_MAX})`);
      }

      // A return is a reversal, not a source of stock: without this cap any
      // quantity at all is credited to the shelf. Only what is still checked
      // out of this project can come back to it.
      const outstanding = await outstandingFor(tx, organizationId, itemCode, projectId);
      if (quantity > outstanding) {
        throw new RequestError(`Cannot return ${quantity} of ${itemCode}: ${outstanding} outstanding`);
      }

      const [updated] = await tx
        .update(items)
        .set({ amount: sql`${items.amount} + ${quantity}` })
        .where(and(eq(items.organizationId, organizationId), eq(items.itemCode, itemCode)))
        .returning(ITEM_FIELDS);

      if (!updated) throw new RequestError(`Unknown item ${itemCode}`);

      // A return puts units back on the shelf, so it sits on the restock side
      // of the ledger while keeping its own entry type for reporting.
      const [log] = await tx
        .insert(transactionLogs)
        .values({
          id: crypto.randomUUID(),
          organizationId,
          itemCode,
          projectId,
          userId: req.userId ?? null,
          quantity,
          ...ledgerEntry("return"),
        })
        .returning(LOG_FIELDS);

      return { item: updated, log };
    });

    dispatchStockAlerts(organizationId, [
      {
        itemCode: result.item.item_code,
        description: result.item.description,
        before: { ...levelsOf(result.item), amount: result.item.amount - quantity },
        after: levelsOf(result.item),
        movement: { kind: "return_recorded", quantity },
      },
    ]);
    res.status(201).json(result);
  } catch (error) {
    if (
      isForeignKeyViolation(error, "transaction_logs_org_project_fk") ||
      isForeignKeyViolation(error, "transaction_logs_project_id_project_id_fk")
    ) {
      res.status(400).json({ error: "Unknown project_id" });
      return;
    }
    sendRouteError(res, error, "POST /api/inventory/return", "Failed to process return");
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
          isNotNull(transactionLogs.projectId),
          inArray(transactionLogs.entryType, ["checkout", "return"]),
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

router.get("/categories", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .selectDistinct({ category: items.category })
      .from(items)
      .where(eq(items.organizationId, req.organizationId!))
      .orderBy(asc(items.category))
      .limit(1000);

    res.json(rows.map((row) => row.category).filter((category) => category !== ""));
  } catch (error) {
    sendRouteError(res, error, "GET /api/inventory/categories", "Failed to fetch categories");
  }
});

export default router;
