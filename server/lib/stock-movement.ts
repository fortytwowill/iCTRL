import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../db/index.js";
import { items, transactionLogs } from "../db/schema.js";
import { ENTRY_TYPES, ledgerEntry, type EntryType } from "../../shared/entry-types.js";
import type { StockLevels } from "../../shared/stock.js";
import { ConflictError, RequestError } from "./errors.js";
import { OUTSTANDING_QUANTITY } from "./ledger.js";
import { INT4_MAX } from "./request-values.js";
import type { MovementKind, StockChange } from "./stock-rules.js";

// The client reads these names verbatim off the JSON (src/types/inventory.ts).
export const ITEM_FIELDS = {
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

export const LOG_FIELDS = {
  id: transactionLogs.id,
  user_id: transactionLogs.userId,
  project_id: transactionLogs.projectId,
  item_code: transactionLogs.itemCode,
  quantity: transactionLogs.quantity,
  transaction_type: transactionLogs.transactionType,
  entry_type: transactionLogs.entryType,
  created_at: transactionLogs.createdAt,
};

export function levelsOf(row: { amount: number; optimal_inventory: number; abc_curve: string }): StockLevels {
  return { amount: row.amount, optimalInventory: row.optimal_inventory, abcCurve: row.abc_curve };
}

export const itemRow = (organizationId: string, itemCode: string) =>
  and(eq(items.organizationId, organizationId), eq(items.itemCode, itemCode));

/**
 * Locks the item until the transaction ends. Everything that writes an item's stock or its
 * ledger rows takes this lock first, so what it then reads cannot change before it commits.
 */
export async function lockItem(tx: Tx, organizationId: string, itemCode: string) {
  const [item] = await tx
    .select({
      amount: items.amount,
      restockLevel: items.restockLevel,
      optimalInventory: items.optimalInventory,
      abcCurve: items.abcCurve,
    })
    .from(items)
    .where(itemRow(organizationId, itemCode))
    .limit(1)
    .for("update");
  return item;
}

interface LedgerRow {
  organizationId: string;
  userId: string | undefined;
  itemCode: string;
  kind: EntryType;
  quantity: number;
  projectId?: string;
}

/** Every change of an item's amount leaves one of these, or the two can never be reconciled. */
export async function recordInLedger(tx: Tx, { kind, userId, ...row }: LedgerRow) {
  const [log] = await tx
    .insert(transactionLogs)
    .values({ id: crypto.randomUUID(), userId: userId ?? null, ...row, ...ledgerEntry(kind) })
    .returning(LOG_FIELDS);
  return log;
}

/** What the project still holds of the item. Lock the item first. */
export async function outstandingFor(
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
      ),
    );
  return balance?.outstanding ?? 0;
}

const MOVEMENTS = {
  checkout: { name: "Checkout", alert: "checkout_recorded" },
  return: { name: "Return", alert: "return_recorded" },
  restock: { name: "Restock", alert: "restock_received" },
} as const satisfies Partial<Record<EntryType, { name: string; alert: MovementKind }>>;

type Movement = Omit<LedgerRow, "kind" | "projectId"> &
  ({ kind: "restock" } | { kind: "checkout" | "return"; projectId: string });

/**
 * Moves units onto or off the shelf and records why. Dispatch the returned `change` only
 * after the transaction has committed.
 */
export async function moveStock(tx: Tx, movement: Movement) {
  const { organizationId, itemCode, kind, quantity } = movement;
  const { name, alert } = MOVEMENTS[kind];

  const stock = await lockItem(tx, organizationId, itemCode);
  if (!stock) throw new RequestError(`Unknown item ${itemCode}`);

  const incoming = ENTRY_TYPES[kind].side === "restock";
  if (!incoming && stock.amount < quantity) {
    throw new RequestError(
      `Insufficient stock for ${itemCode}: ${stock.amount} available, ${quantity} requested`,
    );
  }
  if (incoming && stock.amount + quantity > INT4_MAX) {
    throw new ConflictError(`${name} would exceed the maximum item quantity (${INT4_MAX})`);
  }
  if (movement.kind === "return") {
    // A return reverses a checkout; without this cap it would create stock.
    const outstanding = await outstandingFor(tx, organizationId, itemCode, movement.projectId);
    if (quantity > outstanding) {
      throw new RequestError(`Cannot return ${quantity} of ${itemCode}: ${outstanding} outstanding`);
    }
  }

  const [item] = await tx
    .update(items)
    .set({ amount: sql`${items.amount} + ${incoming ? quantity : -quantity}` })
    .where(itemRow(organizationId, itemCode))
    .returning(ITEM_FIELDS);
  const log = await recordInLedger(tx, movement);

  const change: StockChange = {
    itemCode: item.item_code,
    description: item.description,
    before: { ...levelsOf(item), amount: stock.amount },
    after: levelsOf(item),
    movement: { kind: alert, quantity },
  };
  return { item, log, change };
}
