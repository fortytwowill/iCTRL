import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import type postgres from "postgres";

export type Scope = { role: "ictrl_org" | "ictrl_account"; orgId?: string; userId?: string };

/**
 * A Drizzle handle whose statements run as `scopeOf().role`, limited by the row-level
 * security policies in ./rls.ts. Role and setting are local to a transaction, so nothing
 * is left on a pooled connection. A transaction keeps the scope it began with.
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
      let values = false;
      const run = () =>
        root
          .begin((tx) => [
            tx`select set_config('role', ${scope.role}, true), set_config('app.org_id', ${scope.orgId ?? ""}, true), set_config('app.user_id', ${scope.userId ?? ""}, true)`,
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
        await tx.execute(
          sql`select set_config('role', ${scope.role}, true), set_config('app.org_id', ${scope.orgId ?? ""}, true), set_config('app.user_id', ${scope.userId ?? ""}, true)`,
        );
      }
      return work(tx);
    }, config)) as typeof db.transaction;
  return db;
}
