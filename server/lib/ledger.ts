import { sql } from "drizzle-orm";
import { transactionLogs } from "../db/schema.js";

/**
 * Checked out minus returned: what is still allocated and can come back.
 * Returns count negatively instead of being filtered out, which is what makes
 * this a running balance rather than a lifetime total.
 */
// ::bigint keeps a large balance from overflowing; postgres-js returns bigint
// columns as strings, so mapWith converts it back for the numeric comparisons.
export const OUTSTANDING_QUANTITY =
  sql<number>`coalesce(sum(case when ${transactionLogs.entryType} = 'return' then -${transactionLogs.quantity} else ${transactionLogs.quantity} end), 0)::bigint`.mapWith(
    Number,
  );
