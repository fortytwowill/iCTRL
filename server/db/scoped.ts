import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";
import type { GroupRole } from "./roles.js";

const dialect = new PgDialect();

export type Scope = { role: GroupRole; orgId?: string; userId?: string };

/** Local to the transaction it runs in, so nothing is left on a pooled connection. */
const enterScope = ({ role, orgId = "", userId = "" }: Scope) =>
  sql`select set_config('role', ${role}, true), set_config('app.org_id', ${orgId}, true), set_config('app.user_id', ${userId}, true)`;

/**
 * A Drizzle handle whose statements run as `scopeOf().role`, limited by the row-level
 * security policies in ./rls.ts. A transaction keeps the scope it began with.
 */
// drizzle-orm's postgres-js session calls only `unsafe`, `begin` and `options` on its client.
export function scopedDb<S extends Record<string, unknown>>(
  root: postgres.Sql,
  schema: S,
  scopeOf: () => Scope | undefined,
) {
  const client = {
    options: root.options,
    begin: root.begin.bind(root),
    unsafe(query: string, params: never[], options: never) {
      const scope = scopeOf();
      // No scope: runs as the login, which has no table privileges, so it fails with 42501.
      if (!scope) return root.unsafe(query, params, options);
      const enter = dialect.sqlToQuery(enterScope(scope));
      let values = false;
      const run = () =>
        root
          .begin((tx) => [
            // Prepared, or the driver waits for its parameter types again before every query.
            tx.unsafe(enter.sql, enter.params as string[], { prepare: true }),
            values ? tx.unsafe(query, params, options).values() : tx.unsafe(query, params, options),
          ])
          .then((results) => results[1]);
      const pending = {
        values() {
          values = true;
          return pending;
        },
        then(ok: never, fail: never) {
          return run().then(ok, fail);
        },
      };
      return pending;
    },
  };
  const db = drizzle(client as unknown as postgres.Sql, { schema });
  const begin = db.transaction.bind(db);
  // Drizzle applies the isolation level first; set_config before it would fail.
  db.transaction = ((work, config) =>
    begin(async (tx) => {
      const scope = scopeOf();
      if (scope) {
        await tx.execute(enterScope(scope));
      }
      return work(tx);
    }, config)) as typeof db.transaction;
  return db;
}
