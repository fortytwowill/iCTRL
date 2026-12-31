// @vitest-environment node
/**
 * What only a real PostgreSQL can show: the policies of ./rls.ts, and how requests that
 * overlap share locks and roll back. Needs TEST_DATABASE_URL, a
 * superuser on a throwaway server: it creates its own database and drops it again.
 */
import { randomBytes } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import express from "express";
import type { AddressInfo } from "node:net";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { openSettingSecret } from "../lib/setting-secrets.js";
import type * as Index from "./index.js";
import { runMigrate } from "./migrate.js";
import { openOwnerDb } from "./owner.js";
import { GROUP_ROLES, provisionLogin } from "./roles.js";
import * as schema from "./schema.js";
import { runInOrg } from "./scope.js";

// The routes under test run as a request of organisation "a".
vi.mock("../lib/auth-middleware.js", async () => {
  const { runInOrg } = await import("./scope.js");
  return {
    requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
      req.organizationId = "a";
      req.userId = "user-a";
      next();
    },
    requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
      req.orgRole = "admin";
      return runInOrg("a", () => next(), "user-a");
    },
  };
});
const adminUrl = process.env.TEST_DATABASE_URL;
const database = `ictrl_rls_${randomBytes(4).toString("hex")}`;
const denied = { cause: { code: "42501" } };

describe.skipIf(!adminUrl)("on a real database", () => {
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
    // Logins belong to the whole server: a shared name would let two runs change each other's password.
    loginUrl.username = database;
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
      await owner.db.insert(schema.items).values({
        id: `item-${org}`,
        organizationId: org,
        itemCode: "X",
        description: org === "b" ? "ORG-B-SECRET" : "",
      });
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
    await admin?.unsafe(`DROP ROLE IF EXISTS ${database}`);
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
    expect(openSettingSecret("a", "ai_assistant", sealed)).toBe("plain-key");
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

  it("prepares the scope statement, which otherwise costs a round trip per query", async () => {
    const [row] = await inOrg("a", () =>
      app.db.execute(sql`select count(*)::int as n from pg_prepared_statements where statement like '%set_config%'`),
    );
    expect(row).toEqual({ n: 1 });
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

  it("counts only checkouts and returns towards what a project holds", async () => {
    // Dynamic, like ./index.js: nothing may load the database before its address is set.
    const { OUTSTANDING_QUANTITY } = await import("../lib/ledger.js");
    const held = await inOrg("a", () =>
      app.db.transaction(async (tx) => {
        await tx.insert(schema.items).values({ id: "item-held", organizationId: "a", itemCode: "HELD" });
        await tx.insert(schema.transactionLogs).values(
          ([["checkout", 5], ["return", 2], ["restock", 40], ["adjustment_out", 7]] as const).map(
            ([entryType, quantity]) => ({
              id: `held-${entryType}`,
              organizationId: "a",
              itemCode: "HELD",
              userId: "user-a",
              quantity,
              entryType,
              transactionType: "restock",
            }),
          ),
        );
        return tx
          .select({ quantity: OUTSTANDING_QUANTITY })
          .from(schema.transactionLogs)
          .where(eq(schema.transactionLogs.itemCode, "HELD"));
      }),
    );
    expect(held).toEqual([{ quantity: 3 }]);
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

  /** Serves one router on a port of its own while `run` calls it. */
  async function withRouter<T>(
    router: express.Router,
    run: (call: (method: string, path: string, body?: unknown) => Promise<Response>) => Promise<T>,
  ): Promise<T> {
    const server = express().use(express.json(), router).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      return await run((method, path, body) =>
        fetch(`http://127.0.0.1:${port}${path}`, {
          method,
          headers: { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
    } finally {
      server.close();
    }
  }

  /** Answers `request` while `write` is done but not yet committed on a second connection. */
  async function duringUncommitted(
    write: (tx: postgres.TransactionSql) => Promise<unknown>,
    request: () => Promise<Response>,
  ): Promise<Response> {
    let answer!: Promise<Response>;
    await owner.client.begin(async (tx) => {
      await write(tx);
      answer = request();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    return answer;
  }

  it.each([
    ["vendors", "vendor_id", () => import("../routes/vendors.js")],
    ["locations", "location_id", () => import("../routes/locations.js")],
  ] as const)("refuses to delete from %s while an item is being assigned", async (table, column, route) => {
    const id = `${table}-race`;
    await owner.db.insert(schema[table]).values({ id, organizationId: "a", name: id });
    const { default: router } = await route();

    const response = await withRouter(router, (call) =>
      duringUncommitted(
        (tx) => tx`update items set ${tx(column)} = ${id} where id = 'item-a'`,
        () => call("DELETE", `/${id}`),
      ),
    );

    expect(response.status).toBe(409);
  });

  it("carries items to the last name when two category renames overlap", async () => {
    await owner.db.insert(schema.categories).values({ id: "cat-rename", organizationId: "a", name: "Tools" });
    await owner.db
      .insert(schema.items)
      .values({ id: "item-tool", organizationId: "a", itemCode: "TOOL", category: "Tools" });
    const { default: router } = await import("../routes/categories.js");

    const response = await withRouter(router, (call) =>
      duringUncommitted(
        async (tx) => {
          await tx`update categories set name = 'First' where id = 'cat-rename'`;
          await tx`update items set category = 'First' where id = 'item-tool'`;
        },
        () => call("PATCH", "/cat-rename", { name: "Second" }),
      ),
    );

    expect(response.status).toBe(200);
    const [item] = await owner.db.select().from(schema.items).where(eq(schema.items.id, "item-tool"));
    expect(item!.category).toBe("Second");
  });

  it("refuses to delete a category that is being renamed to a name in use", async () => {
    await owner.db.insert(schema.categories).values({ id: "cat-delete", organizationId: "a", name: "Unused" });
    await owner.db
      .insert(schema.items)
      .values({ id: "item-used", organizationId: "a", itemCode: "USED", category: "In use" });
    const { default: router } = await import("../routes/categories.js");

    const response = await withRouter(router, (call) =>
      duringUncommitted(
        (tx) => tx`update categories set name = 'In use' where id = 'cat-delete'`,
        () => call("DELETE", "/cat-delete"),
      ),
    );

    expect(response.status).toBe(409);
  });

  describe("checkouts", () => {
    const amounts = async (...codes: string[]) => {
      const rows = await owner.db.select().from(schema.items).where(inArray(schema.items.itemCode, codes));
      return Object.fromEntries(rows.map((row) => [row.itemCode, row.amount]));
    };
    const ledgerOf = (...codes: string[]) =>
      owner.db.select().from(schema.transactionLogs).where(inArray(schema.transactionLogs.itemCode, codes));
    const stock = (itemCode: string, amount: number) =>
      owner.db.insert(schema.items).values({ id: `item-${itemCode}`, organizationId: "a", itemCode, amount });
    const batch = (...lines: [string, number][]) => ({
      project_id: "project-a",
      items: lines.map(([item_code, quantity]) => ({ item_code, quantity })),
    });
    let router: express.Router;

    beforeAll(async () => {
      await owner.db
        .insert(schema.projects)
        .values({ projectId: "project-a", organizationId: "a", projectName: "Site" });
      ({ default: router } = await import("../routes/inventory.js"));
    });

    it("never take more than the shelf holds when they overlap", async () => {
      await stock("CROWD", 100);

      const statuses = await withRouter(router, (call) =>
        Promise.all(
          Array.from({ length: 20 }, async () => (await call("POST", "/checkout-batch", batch(["CROWD", 10]))).status),
        ),
      );

      expect(statuses.sort()).toEqual([...Array(10).fill(201), ...Array(10).fill(400)]);
      expect(await amounts("CROWD")).toEqual({ CROWD: 0 });
      expect(await ledgerOf("CROWD")).toHaveLength(10);
    });

    it("do not deadlock when they list the same items in opposite order", async () => {
      await stock("LEFT", 1000);
      await stock("RIGHT", 1000);

      const statuses = await withRouter(router, (call) =>
        Promise.all(
          Array.from({ length: 30 }, async (_, i) => {
            const lines: [string, number][] = [["LEFT", 1], ["RIGHT", 1]];
            return (await call("POST", "/checkout-batch", batch(...(i % 2 ? lines.reverse() : lines)))).status;
          }),
        ),
      );

      expect(statuses).toEqual(Array(30).fill(201));
      expect(await amounts("LEFT", "RIGHT")).toEqual({ LEFT: 970, RIGHT: 970 });
    }, 60_000);

    it("take nothing at all when one line is short", async () => {
      await stock("PLENTY", 50);
      await stock("SHORT", 1);

      const response = await withRouter(router, (call) =>
        call("POST", "/checkout-batch", batch(["PLENTY", 5], ["SHORT", 99])),
      );

      expect(response.status).toBe(400);
      expect(await amounts("PLENTY", "SHORT")).toEqual({ PLENTY: 50, SHORT: 1 });
      expect(await ledgerOf("PLENTY", "SHORT")).toEqual([]);
    });

    it("keep an item from being deleted, which its opening stock does not", async () => {
      await withRouter(router, async (call) => {
        for (const item_code of ["MISTYPED", "MOVED"]) {
          expect((await call("POST", "/items", { item_code, amount: 5 })).status).toBe(201);
        }
        expect((await call("POST", "/checkout-batch", batch(["MOVED", 1]))).status).toBe(201);

        expect((await call("DELETE", "/items/MISTYPED")).status).toBe(200);
        expect((await call("DELETE", "/items/MOVED")).status).toBe(409);
      });

      expect(await amounts("MISTYPED", "MOVED")).toEqual({ MOVED: 4 });
      expect(await ledgerOf("MISTYPED")).toEqual([]);
      expect(await ledgerOf("MOVED")).toHaveLength(2);
    });
  });

  it("cancels a pending invitation but not an accepted one", async () => {
    const expiresAt = new Date(Date.now() + 86_400_000);
    await owner.db.insert(schema.invitation).values(
      ["pending", "accepted"].map((status) => ({
        id: `invitation-${status}`,
        organizationId: "a",
        email: `${status}@example.invalid`,
        role: "user",
        status,
        expiresAt,
        inviterId: "user-a",
      })),
    );
    const { default: router } = await import("../routes/invitations.js");

    await withRouter(router, async (call) => {
      expect((await call("DELETE", "/invitation-pending")).status).toBe(200);
      expect((await call("DELETE", "/invitation-accepted")).status).toBe(404);
    });

    const left = await owner.db.select({ id: schema.invitation.id }).from(schema.invitation);
    expect(left).toEqual([{ id: "invitation-accepted" }]);
  });

  // One can be left when an administrator invited the address again while the person was accepting.
  it("cancels the invitations addressed to a member with their removal", async () => {
    await owner.db.insert(schema.user).values({ id: "gone", name: "gone", email: "Gone@example.invalid" });
    await owner.db.insert(schema.member).values([
      { id: "gone-a", organizationId: "a", userId: "gone", role: "user", createdAt: new Date() },
      { id: "admin-a", organizationId: "a", userId: "user-b", role: "admin", createdAt: new Date() },
    ]);
    const invitation = { role: "admin", status: "pending", expiresAt: new Date(Date.now() + 86_400_000) };
    await owner.db.insert(schema.invitation).values([
      { ...invitation, id: "to-gone", organizationId: "a", email: "gone@example.invalid", inviterId: "user-a" },
      { ...invitation, id: "to-gone-b", organizationId: "b", email: "gone@example.invalid", inviterId: "user-b" },
      { ...invitation, id: "to-other", organizationId: "a", email: "other@example.invalid", inviterId: "user-a" },
    ]);
    const { default: router } = await import("../routes/users.js");

    const response = await withRouter(router, (call) => call("DELETE", "/gone"));

    expect(response.status).toBe(200);
    const left = await owner.db
      .select({ id: schema.invitation.id })
      .from(schema.invitation)
      .where(eq(schema.invitation.status, "pending"));
    expect(left.map((row) => row.id).sort()).toEqual(["to-gone-b", "to-other"]);
    await owner.db.delete(schema.member).where(eq(schema.member.id, "admin-a"));
  });

  it("keeps showing the name a member had when they were removed, until they join again", async () => {
    const leaver = { id: "leaver-a", organizationId: "a", userId: "leaver", role: "user", createdAt: new Date() };
    await owner.db.insert(schema.user).values({ id: "leaver", name: "Lee", email: "leaver@example.invalid" });
    await owner.db.insert(schema.member).values([
      leaver,
      { ...leaver, id: "admin-a", userId: "user-b", role: "admin" },
    ]);
    await owner.db.insert(schema.items).values({ id: "item-leaver", organizationId: "a", itemCode: "LEAVER" });
    await owner.db.insert(schema.transactionLogs).values({
      id: "log-leaver",
      organizationId: "a",
      itemCode: "LEAVER",
      userId: "leaver",
      quantity: 1,
      transactionType: "restock",
    });
    const { default: users } = await import("../routes/users.js");
    const { default: inventory } = await import("../routes/inventory.js");
    const { runTool } = await import("../lib/ai-tools.js");
    const rename = (name: string) =>
      owner.db.update(schema.user).set({ name }).where(eq(schema.user.id, "leaver"));
    const shownName = async () => {
      const logs = (await (await withRouter(inventory, (call) => call("GET", "/logs"))).json()) as {
        id: string;
        profile: { full_name: string };
      }[];
      const name = logs.find((log) => log.id === "log-leaver")!.profile.full_name;
      const found = await inOrg("a", () => runTool({ organizationId: "a", canWrite: false }, "find_items", "{}"));
      expect(JSON.stringify(found.result)).not.toContain("ORG-B-SECRET");
      return name;
    };
    const remove = () => withRouter(users, (call) => call("DELETE", "/leaver"));

    await rename("Lee Second");
    expect(await shownName()).toBe("Lee Second");
    expect((await remove()).status).toBe(200);
    await rename("Somebody Else");
    expect(await shownName()).toBe("Lee Second");

    await owner.db.insert(schema.member).values(leaver);
    expect(await shownName()).toBe("Somebody Else");
    expect((await remove()).status).toBe(200);
    await rename("Third");
    expect(await shownName()).toBe("Somebody Else");
    await owner.db.delete(schema.member).where(eq(schema.member.id, "admin-a"));
  });

  it("starts a session in the organisation the person joined first", async () => {
    await owner.db.insert(schema.user).values({ id: "both", name: "both", email: "both@example.invalid" });
    await owner.db.insert(schema.member).values([
      { id: "both-a", organizationId: "a", userId: "both", createdAt: new Date("2026-02-01") },
      { id: "both-b", organizationId: "b", userId: "both", createdAt: new Date("2026-01-01") },
    ]);
    const { resolveInitialOrganizationId } = await import("../lib/initial-organization.js");

    expect(await resolveInitialOrganizationId("both")).toBe("b");
  });

  it("keeps the login of another deployment on the same server out of this database", async () => {
    const other = `${database}_other`;
    await admin.unsafe(`CREATE DATABASE ${other}`);
    const ownerUrl = new URL(adminUrl!);
    ownerUrl.pathname = `/${other}`;
    const loginUrl = new URL(ownerUrl);
    loginUrl.username = other;
    loginUrl.password = randomBytes(16).toString("hex");
    const otherOwner = openOwnerDb(ownerUrl.href);
    try {
      // Connects to its own database as the login, so that still works.
      await provisionLogin(otherOwner.client, loginUrl.href, GROUP_ROLES);

      loginUrl.pathname = `/${database}`;
      const intruder = postgres(loginUrl.href, { max: 1 });
      await expect(intruder`select 1`).rejects.toMatchObject({ code: "42501" });
      await intruder.end();
    } finally {
      await otherOwner.close();
      await admin.unsafe(`DROP DATABASE ${other} WITH (FORCE)`);
      await admin.unsafe(`DROP ROLE IF EXISTS ${other}`);
    }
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
