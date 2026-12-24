// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * The concurrency guarantees of `POST /checkout-batch`, pinned down.
 *
 * Two operators checking the same product out at the same time was proven safe
 * against a live Postgres: twenty concurrent checkouts of 10 against 100 in
 * stock accepted exactly ten and left the amount at 0, never negative, and
 * thirty batches locking two items in opposite client order produced no
 * deadlock victim. That proof lived in throwaway scripts, so nothing would have
 * noticed a refactor quietly dropping what makes it hold:
 *
 *  - the `item_code` sort, which is the only reason two batches sharing two
 *    items cannot each end up holding the row the other waits for;
 *  - the `FOR UPDATE` on each stock row, without which two transactions both
 *    read the same amount and the second overwrites the first's decrement;
 *  - the relative `amount - quantity` decrement, rather than writing back a
 *    total computed in JavaScript from a value already gone stale;
 *  - the single transaction wrapping every line, which is what hands rollback
 *    of a short batch to Postgres.
 *
 * These are unit tests over a scripted driver, so they cannot observe a real
 * rollback or a real lock wait — only that the route still asks for them. The
 * contention itself was verified against the live database.
 */

/** Stock rows the scripted `tx.select()` hands back, in call order. */
const txSelectQueue: unknown[][] = [];
/** Rows `db.select()` hands back — the project ownership check. */
const dbSelectQueue: unknown[][] = [];
/** The argument of every `.for()` on a transaction select, in call order. */
const rowLocks: string[] = [];
const insertedLogs: Record<string, unknown>[] = [];
const itemUpdates: Record<string, unknown>[] = [];
let transactionCalls = 0;

/** One thenable covering the select shapes this route uses. */
function selectChain(result: () => unknown[], onLock?: (mode: string) => void) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    where: () => chain,
    limit: () => chain,
    for: (mode: string) => {
      onLock?.(mode);
      return chain;
    },
    then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
      Promise.resolve()
        .then(() => result())
        .then(resolve, reject),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(() => dbSelectQueue.shift() ?? []),
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      transactionCalls += 1;
      const tx = {
        select: () =>
          selectChain(
            () => txSelectQueue.shift() ?? [],
            (mode) => rowLocks.push(mode),
          ),
        update: () => ({
          set: (values: Record<string, unknown>) => {
            itemUpdates.push(values);
            return {
              where: () => ({
                then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(undefined)),
              }),
            };
          },
        }),
        insert: () => ({
          values: (values: Record<string, unknown>) => {
            insertedLogs.push(values);
            return {
              then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(undefined)),
            };
          },
        }),
      };
      // Not caught: a short line throws, and the route turns that into a 400.
      // A real driver would roll the transaction back at this point.
      return run(tx);
    },
  },
}));

vi.mock("../db/schema.js", () => ({
  items: "items",
  locations: "locations",
  projects: "projects",
  transactionLogs: "transaction_logs",
  user: "user",
  vendors: "vendors",
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "user-1", email: "m@example.com", name: "Member" };
    req.userId = "user-1";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../lib/org-write-guard.js", () => ({
  requireOrgWrite: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// Alerts read settings through the same scripted db.select queue the routes use.
vi.mock("../lib/stock-alerts.js", () => ({ dispatchStockAlerts: vi.fn() }));

async function startServer() {
  const { default: inventoryRouter } = await import("./inventory.js");
  const app = express();
  app.use(express.json());
  app.use("/api/inventory", inventoryRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return { server, port };
}

describe("POST /checkout-batch under contention", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    txSelectQueue.length = 0;
    dbSelectQueue.length = 0;
    rowLocks.length = 0;
    insertedLogs.length = 0;
    itemUpdates.length = 0;
    transactionCalls = 0;
    // The project ownership check that runs before the transaction opens.
    dbSelectQueue.push([{ projectId: "proj-1" }]);
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  function checkout(items: { item_code: string; quantity: number }[]) {
    return fetch(`http://127.0.0.1:${port}/api/inventory/checkout-batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: "proj-1", items }),
    });
  }

  /** Stock rows are consumed in the order the route locks them, not the body's. */
  function stock(...amounts: number[]) {
    for (const amount of amounts) txSelectQueue.push([{ amount }]);
  }

  it("locks the lines in item_code order rather than the order the client sent", async () => {
    stock(100, 100, 100);

    const response = await checkout([
      { item_code: "CCC", quantity: 1 },
      { item_code: "AAA", quantity: 2 },
      { item_code: "BBB", quantity: 3 },
    ]);

    expect(response.status).toBe(201);
    // Two batches sharing items must agree on a lock order or they deadlock.
    // The ledger rows record the order the lines were actually processed in.
    expect(insertedLogs.map((log) => log.itemCode)).toEqual(["AAA", "BBB", "CCC"]);
  });

  it("takes a row lock on every line before it decrements", async () => {
    stock(10, 10);

    const response = await checkout([
      { item_code: "AAA", quantity: 1 },
      { item_code: "BBB", quantity: 1 },
    ]);

    expect(response.status).toBe(201);
    // Without FOR UPDATE both of two concurrent checkouts read the same amount
    // and the second overwrites the first's decrement.
    expect(rowLocks).toEqual(["update", "update"]);
  });

  it("decrements with SQL rather than a total it computed from the row it read", async () => {
    stock(10);

    const response = await checkout([{ item_code: "AAA", quantity: 4 }]);

    expect(response.status).toBe(201);
    expect(itemUpdates).toHaveLength(1);
    // `amount - 4` in SQL, not the number 6: a literal would reintroduce the
    // lost update the lock exists to prevent.
    expect(typeof itemUpdates[0].amount).not.toBe("number");
  });

  it("refuses the batch and stops before writing the short line", async () => {
    // AAA has plenty, BBB has one. Locked in code order, so AAA is reached first.
    stock(50, 1);

    const response = await checkout([
      { item_code: "BBB", quantity: 99 },
      { item_code: "AAA", quantity: 5 },
    ]);
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/insufficient stock for BBB/i);
    // One transaction for the whole batch is what makes Postgres undo the
    // accepted AAA line; the short line itself never got as far as a write.
    expect(transactionCalls).toBe(1);
    expect(insertedLogs.map((log) => log.itemCode)).toEqual(["AAA"]);
    expect(itemUpdates).toHaveLength(1);
  });

  it("never lets a line take more than the row it locked reports", async () => {
    stock(3);

    const response = await checkout([{ item_code: "AAA", quantity: 4 }]);

    expect(response.status).toBe(400);
    // The guard is what keeps the amount from going negative under contention.
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("sums duplicate item codes before checking stock", async () => {
    stock(6);

    const response = await checkout([
      { item_code: "AAA", quantity: 2 },
      { item_code: "AAA", quantity: 4 },
    ]);
    const body: unknown = await response.json();

    expect(response.status).toBe(201);
    // Two lines of the same code used to be checked separately, so six units
    // could be spent from a shelf holding only four.
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0].quantity).toBe(6);
    expect(body).toEqual({
      project_id: "proj-1",
      total_unique_items: 1,
      total_quantity: 6,
    });
  });

  it("refuses an oversized batch before opening a transaction", async () => {
    const response = await checkout(
      Array.from({ length: 201 }, (_, i) => ({ item_code: `ITEM-${i}`, quantity: 1 })),
    );

    expect(response.status).toBe(400);
    expect(transactionCalls).toBe(0);
    expect(insertedLogs).toEqual([]);
  });
});
