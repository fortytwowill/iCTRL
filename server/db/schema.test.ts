// @vitest-environment node
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "./schema.js";

const tables: [string, PgTable][] = [
  ["vendors", schema.vendors],
  ["categories", schema.categories],
  ["locations", schema.locations],
  ["projects", schema.projects],
  ["items", schema.items],
  ["transaction_logs", schema.transactionLogs],
  ["settings", schema.settings],
  ["bug_reports", schema.bugReports],
];

/**
 * PostgreSQL does not index the referencing side of a foreign key. Without an index,
 * deleting one vendor or project reads every item or movement of every organisation.
 */
describe.each(tables)("%s", (_name, table) => {
  const { foreignKeys, indexes } = getTableConfig(table);
  const indexed = indexes.map((index) => index.config.columns.map((c) => ("name" in c ? String(c.name) : "")));

  it.each(foreignKeys.map((key) => key.reference().columns.map((column) => column.name)))(
    "has an index for the foreign key on %s",
    (...columns) => {
      const covered = indexed.some(
        (index) =>
          columns.every((column) => index.slice(0, columns.length).includes(column)) ||
          // For a pair, the id alone is selective enough. The organisation alone is not.
          (index[0] !== "organization_id" && columns.includes(index[0])),
      );
      expect(covered).toBe(true);
    },
  );
});
