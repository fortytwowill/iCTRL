// @vitest-environment node
/**
 * Runs the policies of ./rls.ts on a real PostgreSQL. Needs TEST_DATABASE_URL, a
 * superuser on a throwaway server: it creates its own database and drops it again.
 */
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type * as Index from "./index.js";
import { runMigrate } from "./migrate.js";
import { openOwnerDb } from "./owner.js";
import * as schema from "./schema.js";
import { runInOrg } from "./scope.js";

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

  it("enables row-level security on every table and runs as an ordinary login", async () => {
    const [unprotected] = await owner.db.execute<{ count: number }>(
      sql`select count(*)::int as count from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(unprotected!.count).toBe(0);
    await expect(app.assertRuntimeRole()).resolves.toBeUndefined();
  });
});
