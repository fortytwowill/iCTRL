import { inArray, sql } from "drizzle-orm";
import { transactionLogs } from "../db/schema.js";
import { ENTRY_TYPES, PROJECT_ENTRY_TYPES } from "../../shared/entry-types.js";

const projectKinds = (side: "checkout" | "restock") =>
  inArray(
    transactionLogs.entryType,
    PROJECT_ENTRY_TYPES.filter((kind) => ENTRY_TYPES[kind].side === side),
  );

/**
 * Checked out minus returned: what a project still holds and can come back. Other kinds of row
 * count as nothing, so a query is right without filtering them out; filtering only saves work.
 */
// ::bigint keeps a large balance from overflowing; postgres-js returns bigint
// columns as strings, so mapWith converts it back for the numeric comparisons.
export const OUTSTANDING_QUANTITY =
  sql<number>`coalesce(sum(case when ${projectKinds("checkout")} then ${transactionLogs.quantity} when ${projectKinds("restock")} then -${transactionLogs.quantity} else 0 end), 0)::bigint`.mapWith(
    Number,
  );
