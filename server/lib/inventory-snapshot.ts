import { and, asc, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "../db/index.js";
import { formerMembers, items, locations, projects, transactionLogs, user, vendors } from "../db/schema.js";
import { PROJECT_ENTRY_TYPES } from "../../shared/entry-types.js";
import { stockStatus, type StockStatus } from "../../shared/stock.js";
import { readAbcThresholds } from "./abc-thresholds.js";
import { AUTHOR_NAME, OUTSTANDING_QUANTITY, isFormerAuthor } from "./ledger.js";
import { snapshotTimestamp } from "./snapshot-time.js";

const SNAPSHOT_ITEM_LIMIT = 500;
const SNAPSHOT_MOVEMENT_LIMIT = 100;
const SNAPSHOT_OUTSTANDING_LIMIT = 300;
const SNAPSHOT_PROJECT_LIMIT = 200;
/** Characters of one value, so a few long descriptions cannot crowd out the rest. */
const SNAPSHOT_CELL_CHARS = 200;
/** Characters of one section's rows. Together they bound the prompt whatever the inventory holds. */
const SNAPSHOT_ITEM_CHARS = 120_000;
const SNAPSHOT_SECTION_CHARS = 40_000;

const STATUS_LABEL: Record<StockStatus, string> = {
  out: "out of stock",
  low: "low stock",
  over: "overstock",
  ok: "in stock",
};

/** One table cell: empty becomes `-`, and line breaks and pipes cannot forge a row or column. */
function cell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "-";
  const text = String(value).replace(/\s+/g, " ").replace(/\|/g, "/").trim();
  if (text.length > SNAPSHOT_CELL_CHARS) return `${text.slice(0, SNAPSHOT_CELL_CHARS - 1)}…`;
  return text || "-";
}

/** A text column cut in the database, so an oversized value is never loaded. One extra character lets `cell` mark the cut. */
function shortened(column: AnyPgColumn | SQL) {
  return sql<string | null>`left(${column}, ${SNAPSHOT_CELL_CHARS + 1})`;
}

function within(rows: string[], maxChars: number): string[] {
  let used = 0;
  const end = rows.findIndex((text) => (used += text.length + 1) > maxChars);
  return end === -1 ? rows : rows.slice(0, end);
}

function row(...cells: unknown[]): string {
  return cells.map(cell).join(" | ");
}

/** A titled table. The caller bounds `lines`. */
function section(title: string, header: string | null, lines: string[]): string {
  const body = lines.length === 0 ? ["(none)"] : header ? [header, ...lines] : lines;
  return [title, ...body].join("\n");
}

/**
 * Everything the model may know, as text. Read inside a read-only transaction,
 * so Postgres itself refuses a write; the model is given no tools either.
 */
export async function buildInventorySnapshot(organizationId: string, timeZone: string): Promise<string> {
  const thresholds = await readAbcThresholds(organizationId);
  // Every timestamp in the snapshot is read in the asker's zone: the model
  // answers "today" and "yesterday" from these values.
  const stamp = snapshotTimestamp(timeZone);

  const data = await db.transaction(
    async (tx) => {
      const itemRows = await tx
        .select({
          itemCode: shortened(items.itemCode),
          description: shortened(items.description),
          category: shortened(items.category),
          amount: items.amount,
          optimalInventory: items.optimalInventory,
          abcCurve: items.abcCurve,
          unitValue: items.unitValue,
          location: shortened(locations.name),
          vendor: shortened(vendors.name),
        })
        .from(items)
        .leftJoin(
          locations,
          and(eq(locations.id, items.locationId), eq(locations.organizationId, organizationId)),
        )
        .leftJoin(vendors, and(eq(vendors.id, items.vendorId), eq(vendors.organizationId, organizationId)))
        .where(eq(items.organizationId, organizationId))
        .orderBy(asc(items.itemCode))
        .limit(SNAPSHOT_ITEM_LIMIT);

      const [totals] = await tx
        .select({ total: count() })
        .from(items)
        .where(eq(items.organizationId, organizationId));

      const movements = await tx
        .select({
          createdAt: transactionLogs.createdAt,
          itemCode: shortened(transactionLogs.itemCode),
          quantity: transactionLogs.quantity,
          entryType: transactionLogs.entryType,
          transactionType: transactionLogs.transactionType,
          project: shortened(projects.projectName),
          by: shortened(AUTHOR_NAME),
        })
        .from(transactionLogs)
        .leftJoin(
          projects,
          and(eq(projects.organizationId, organizationId), eq(projects.projectId, transactionLogs.projectId)),
        )
        .leftJoin(user, eq(user.id, transactionLogs.userId))
        .leftJoin(formerMembers, isFormerAuthor())
        .where(eq(transactionLogs.organizationId, organizationId))
        .orderBy(desc(transactionLogs.createdAt))
        .limit(SNAPSHOT_MOVEMENT_LIMIT);

      const outstanding = await tx
        .select({
          project: shortened(projects.projectName),
          itemCode: shortened(transactionLogs.itemCode),
          quantity: OUTSTANDING_QUANTITY,
        })
        .from(transactionLogs)
        .innerJoin(
          projects,
          and(eq(projects.organizationId, organizationId), eq(projects.projectId, transactionLogs.projectId)),
        )
        .where(
          and(
            eq(transactionLogs.organizationId, organizationId),
            inArray(transactionLogs.entryType, PROJECT_ENTRY_TYPES),
          ),
        )
        .groupBy(projects.projectId, projects.projectName, transactionLogs.itemCode)
        .having(sql`${OUTSTANDING_QUANTITY} > 0`)
        .orderBy(asc(projects.projectName), asc(transactionLogs.itemCode))
        .limit(SNAPSHOT_OUTSTANDING_LIMIT);

      const projectRows = await tx
        .select({ name: shortened(projects.projectName), isActive: projects.isActive })
        .from(projects)
        .where(eq(projects.organizationId, organizationId))
        .orderBy(asc(projects.projectName))
        .limit(SNAPSHOT_PROJECT_LIMIT);

      return { itemRows, total: totals?.total ?? 0, movements, outstanding, projectRows };
    },
    { accessMode: "read only" },
  );

  const itemLines = within(
    data.itemRows.map((i) =>
      row(
        i.itemCode,
        i.description,
        i.category,
        i.location,
        i.vendor,
        i.amount,
        i.optimalInventory,
        i.abcCurve,
        i.unitValue,
        STATUS_LABEL[
          stockStatus(
            { amount: i.amount, optimalInventory: i.optimalInventory, abcCurve: i.abcCurve },
            thresholds,
          )
        ],
      ),
    ),
    SNAPSHOT_ITEM_CHARS,
  );
  const shown = itemLines.length;
  const itemsTitle =
    `ITEMS (${shown} of ${data.total}` +
    (data.total > shown ? `; only the first ${shown} by item code are listed` : "") +
    ")";

  return [
    `Inventory snapshot for this organisation, taken ${stamp(new Date())} (${timeZone} time; every time below is in this zone).`,
    `Low-stock levels follow the ABC thresholds: A ${thresholds.A}%, B ${thresholds.B}%, C ${thresholds.C}% of optimal.`,
    section(
      itemsTitle,
      "code | description | category | location | vendor | on hand | optimal | ABC | unit value | status",
      itemLines,
    ),
    section(
      "RECENT MOVEMENTS (newest first)",
      "when | item | quantity | type | project | by",
      within(
        data.movements.map((m) =>
          row(stamp(m.createdAt), m.itemCode, m.quantity, m.entryType ?? m.transactionType, m.project, m.by),
        ),
        SNAPSHOT_SECTION_CHARS,
      ),
    ),
    section(
      "STILL CHECKED OUT (not yet returned)",
      "project | item | quantity",
      within(
        data.outstanding.map((o) => row(o.project, o.itemCode, o.quantity)),
        SNAPSHOT_SECTION_CHARS,
      ),
    ),
    section(
      "PROJECTS",
      null,
      within(
        data.projectRows.map((p) => `${cell(p.name)} (${p.isActive ? "active" : "inactive"})`),
        SNAPSHOT_SECTION_CHARS,
      ),
    ),
  ].join("\n\n");
}
