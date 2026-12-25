// @vitest-environment node
/**
 * Runs the policies of ./rls.ts on a real PostgreSQL. Needs TEST_DATABASE_URL, a
 * superuser on a throwaway server: it creates its own database and drops it again.
 */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import express from "express";
import type { AddressInfo } from "node:net";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openSecret, secretScope } from "../lib/secret-box.js";
import type * as Index from "./index.js";
import { runMigrate } from "./migrate.js";
import { openOwnerDb } from "./owner.js";
import * as schema from "./schema.js";
import { runInOrg } from "./scope.js";

// The routes under test run as a request of organisation "a".
vi.mock("../lib/auth-middleware.js", async () => {
  const { runInOrg } = await import("./scope.js");
  return {
    requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
      req.organizationId = "a";
      next();
    },
    requireOrg: (_req: unknown, _res: unknown, next: () => void) => runInOrg("a", () => next()),
    requireRole: () => (_req: unknown, _res: unknown, next: () => void) => next(),
    requireOrgAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  };
});
vi.mock("../lib/org-write-guard.js", () => ({
  requireOrgWrite: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const adminUrl = process.env.TEST_DATABASE_URL;
const database = `ictrl_rls_${randomBytes(4).toString("hex")}`;
const denied = { cause: { code: "42501" } };

describe.skipIf(!adminUrl)("row-level security", () => {
  let admin: postgres.Sql;
  let app: typeof Index;
  let owner: ReturnType<typeof openOwnerDb>;

  // Queries run when awaited, so await them inside the organisation.
  const inOrg = <T>(org: "a" | "b", run: () => PromiseLike<T>) => runInOrg(org, async () => await run());

  beforeAll(async () => {
    admin = postgres(adminUrl!, { max: 1, onnotice: () => {} });
    await admin.unsafe(`CREATE DATABASE ${database}`);
    const ownerUrl = new URL(adminUrl!);
    ownerUrl.pathname = `/${database}`;
    const loginUrl = new URL(ownerUrl);
    loginUrl.username = "ictrl_rls_test";
    loginUrl.password = randomBytes(16).toString("hex");
    vi.stubEnv("MIGRATION_DATABASE_URL", ownerUrl.href);
    vi.stubEnv("DATABASE_URL", loginUrl.href);

    await runMigrate();
    // Dynamic: the module reads DATABASE_URL when it loads, which is set just above.
    app = await import("./index.js");
    owner = openOwnerDb();

    const now = new Date();
    for (const org of ["a", "b"]) {
      await owner.db.insert(schema.organization).values({ id: org, name: org, slug: org, createdAt: now });
      await owner.db.insert(schema.user).values({ id: `user-${org}`, name: org, email: `${org}@example.invalid` });
      await owner.db
        .insert(schema.member)
        .values({ id: `member-${org}`, organizationId: org, userId: `user-${org}`, createdAt: now });
      await owner.db.insert(schema.items).values({ id: `item-${org}`, organizationId: org, itemCode: "X" });
    }
    // Someone who is in no organisation now but wrote A's log.
    await owner.db.insert(schema.user).values({ id: "former", name: "former", email: "former@example.invalid" });
    await owner.db.insert(schema.transactionLogs).values({
      id: "log-a",
      organizationId: "a",
      itemCode: "X",
      userId: "former",
      quantity: 1,
      transactionType: "restock",
    });
  }, 60_000);

  afterAll(async () => {
    await owner?.close();
    await app?.closeDb();
    await admin?.unsafe(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin?.end();
    vi.unstubAllEnvs();
  });

  it("seals saved provider keys during migrate, once, and never under a wrong key", async () => {
    const value = JSON.stringify({ apiKey: "plain-key" });
    await owner.db.insert(schema.settings).values({ id: "ai-a", organizationId: "a", key: "ai_assistant", value });
    const read = async (id: string) =>
      (await owner.db.select().from(schema.settings).where(eq(schema.settings.id, id)))[0]!.value!;

    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    await runMigrate();
    const sealed = JSON.parse(await read("ai-a")).apiKey as string;
    expect(openSecret(sealed, secretScope("a", "ai_assistant"))).toBe("plain-key");
    await runMigrate();
    expect(JSON.parse(await read("ai-a")).apiKey).toBe(sealed);

    await owner.db.insert(schema.settings).values({ id: "ai-b", organizationId: "b", key: "ai_assistant", value });
    vi.stubEnv("SETTINGS_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
    await runMigrate();
    expect(await read("ai-b")).toBe(value);
  }, 60_000);

  it("refuses a query that has no organisation", async () => {
    await expect(app.db.select().from(schema.items)).rejects.toMatchObject(denied);
  });

  it("shows an unfiltered select the current organisation's rows only", async () => {
    const rows = await inOrg("a", () => app.db.select({ id: schema.items.id }).from(schema.items));
    expect(rows).toEqual([{ id: "item-a" }]);
  });

  it("does not let an organisation write another's rows", async () => {
    await expect(
      inOrg("a", () => app.db.insert(schema.items).values({ id: "forged", organizationId: "b", itemCode: "Y" })),
    ).rejects.toMatchObject(denied);
    const changed = await inOrg("a", () =>
      app.db.update(schema.items).set({ amount: 5 }).where(eq(schema.items.id, "item-b")).returning(),
    );
    expect(changed).toEqual([]);
  });

  it("keeps the organisation inside a transaction with an isolation level", async () => {
    const rows = await inOrg("b", () =>
      app.db.transaction((tx) => tx.select({ id: schema.items.id }).from(schema.items), {
        isolationLevel: "repeatable read",
      }),
    );
    expect(rows).toEqual([{ id: "item-b" }]);
  });

  it("gives the account handle the identity tables and no inventory", async () => {
    expect(await app.accountDb.select().from(schema.member)).toHaveLength(2);
    await expect(app.accountDb.select().from(schema.items)).rejects.toMatchObject(denied);
  });

  it("shows an organisation its members and the authors in its log", async () => {
    const rows = await inOrg("a", () => app.db.select({ id: schema.user.id }).from(schema.user));
    expect(rows.map((row) => row.id).sort()).toEqual(["former", "user-a"]);
  });

  it("keeps every ledger change in a history no app role can rewrite", async () => {
    const log = { organizationId: "a", itemCode: "X", quantity: 1, transactionType: "restock" };
    await owner.db.insert(schema.transactionLogs).values({ ...log, id: "log-h" });
    const asUser = <T>(run: () => PromiseLike<T>) => runInOrg("a", async () => await run(), "user-a");

    await asUser(() =>
      app.db.update(schema.transactionLogs).set({ quantity: 2 }).where(eq(schema.transactionLogs.id, "log-h")),
    );
    await asUser(() =>
      app.db.transaction((tx) => tx.delete(schema.transactionLogs).where(eq(schema.transactionLogs.id, "log-h"))),
    );

    const history = schema.transactionLogHistory;
    const rows = await inOrg("a", () =>
      app.db.select().from(history).where(eq(history.logId, "log-h")).orderBy(history.changedAt),
    );
    expect(rows.map((row) => [row.operation, row.changedBy])).toEqual([
      ["update", "user-a"],
      ["delete", "user-a"],
    ]);
    expect(rows[0]).toMatchObject({ oldRow: { quantity: 1 }, newRow: { quantity: 2 } });

    const forged = { organizationId: "a", logId: "log-h", operation: "update", oldRow: {} };
    await expect(asUser(() => app.db.insert(history).values(forged))).rejects.toMatchObject(denied);
    await expect(asUser(() => app.db.update(history).set({ operation: "none" }))).rejects.toMatchObject(denied);
    await expect(asUser(() => app.db.delete(history))).rejects.toMatchObject(denied);
    expect(await inOrg("b", () => app.db.select().from(history))).toEqual([]);
  });

  it("lets no app role attach the history function to a table of its own", async () => {
    const attack = inOrg("a", () =>
      app.db.transaction(async (tx) => {
        await tx.execute(sql`create temp table forged (id text, organization_id text) on commit drop`);
        await tx.execute(sql`create trigger forge after delete on forged
          for each row execute function public.record_transaction_log_change()`);
        await tx.execute(sql`insert into forged values ('log-forged', 'b')`);
        await tx.execute(sql`delete from forged`);
      }),
    );
    await expect(attack).rejects.toMatchObject(denied);
    const forged = await owner.db
      .select()
      .from(schema.transactionLogHistory)
      .where(eq(schema.transactionLogHistory.logId, "log-forged"));
    expect(forged).toEqual([]);
  });

  it("lets the owner delete an organisation that has ledger history", async () => {
    await owner.db.insert(schema.organization).values({ id: "c", name: "c", slug: "c", createdAt: new Date() });
    await owner.db.insert(schema.items).values({ id: "item-c", organizationId: "c", itemCode: "X" });
    const log = { id: "log-c", organizationId: "c", itemCode: "X", quantity: 1, transactionType: "restock" };
    await owner.db.insert(schema.transactionLogs).values(log);
    await owner.db.update(schema.transactionLogs).set({ quantity: 3 }).where(eq(schema.transactionLogs.id, "log-c"));

    await owner.db.delete(schema.organization).where(eq(schema.organization.id, "c"));
    const left = await owner.db
      .select()
      .from(schema.transactionLogHistory)
      .where(eq(schema.transactionLogHistory.organizationId, "c"));
    expect(left).toEqual([]);
  });

  it.each([
    ["vendors", "vendor_id", () => import("../routes/vendors.js")],
    ["locations", "location_id", () => import("../routes/locations.js")],
  ] as const)("refuses to delete from %s while an item is being assigned", async (table, column, route) => {
    const id = `${table}-race`;
    await owner.db.insert(schema[table]).values({ id, organizationId: "a", name: id });
    const { default: router } = await route();
    const server = express().use(router).listen(0, "127.0.0.1");
    let isAssigned!: () => void;
    let commit!: () => void;
    const assigned = new Promise<void>((resolve) => (isAssigned = resolve));
    const held = new Promise<void>((resolve) => (commit = resolve));

    // A second connection assigns the item and has not committed yet.
    const assignment = owner.client.begin(async (tx) => {
      await tx`update items set ${tx(column)} = ${id} where id = 'item-a'`;
      isAssigned();
      await held;
    });
    await assigned;
    const { port } = server.address() as AddressInfo;
    const answer = fetch(new URL(id, `http://127.0.0.1:${port}`), { method: "DELETE" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    commit();
    await assignment;

    expect((await answer).status).toBe(409);
    server.close();
  });

  it("enables row-level security on every table and runs as an ordinary login", async () => {
    const [unprotected] = await owner.db.execute<{ count: number }>(
      sql`select count(*)::int as count from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(unprotected!.count).toBe(0);
    await expect(app.assertRuntimeRole()).resolves.toBeUndefined();
  });
});
