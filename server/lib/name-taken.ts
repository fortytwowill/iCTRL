import { and, eq, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "../db/index.js";
import type { ConflictError } from "./errors.js";

interface NamedTable {
  table: PgTable;
  id: PgColumn;
  organizationId: PgColumn;
  name: PgColumn;
  taken: ConflictError;
}

/**
 * Throws `taken` when another row of the organisation has this name, ignoring case: "Acme"
 * and "acme" cannot be told apart in a list. The unique indexes compare exactly and stay as
 * the backstop for two identical names arriving at once. An index on lower(name) would
 * refuse to build where such pairs already exist, so the rule lives here.
 *
 * `renamedId` is the row being edited. Keeping its present name is always allowed, so a
 * row that already has a twin can still be edited.
 */
export async function requireFreeName(
  { table, id, organizationId, name, taken }: NamedTable,
  org: string,
  wanted: string,
  renamedId?: string,
): Promise<void> {
  const rows: { id: unknown; name: unknown }[] = await db
    .select({ id, name })
    .from(table)
    .where(and(eq(organizationId, org), sql`lower(${name}) = lower(${wanted})`))
    .limit(1000);
  if (rows.some((row) => row.id === renamedId && row.name === wanted)) return;
  if (rows.some((row) => row.id !== renamedId)) throw taken;
}
