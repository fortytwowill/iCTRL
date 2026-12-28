// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/** What a batch does when two overlap is tested on a real database in server/db/rls.integration.test.ts. */

/** Stock rows the scripted `tx.select()` hands back, in call order. */
const txSelectQueue: unknown[][] = [];
/** Rows `db.select()` hands back — the project ownership check. */
const dbSelectQueue: unknown[][] = [];
const insertedLogs: Record<string, unknown>[] = [];
const itemUpdates: Record<string, unknown>[] = [];

/** One thenable covering the select shapes this route uses. */
function selectChain(result: () => unknown[]) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    where: () => chain,
    limit: () => chain,
    for: () => chain,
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
      const tx = {
        select: () =>
          selectChain(() => txSelectQueue.shift() ?? []),
        update: () => ({
          set: (values: Record<string, unknown>) => {
            itemUpdates.push(values);
            return {
              where: () => ({
                returning: async () => [
                  { item_code: "A", description: "", amount: 0, optimal_inventory: 0, abc_curve: "C" },
                ],
              }),
            };
          },
        }),
        insert: () => ({
          values: (values: Record<string, unknown>) => {
            insertedLogs.push(values);
            return { returning: async () => [{ id: values.id }] };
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
  formerMembers: {},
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
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = "admin";
    next();
  },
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

describe("POST /checkout-batch", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    txSelectQueue.length = 0;
    dbSelectQueue.length = 0;
    insertedLogs.length = 0;
    itemUpdates.length = 0;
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

  it("refuses a batch with a short line and names it", async () => {
    // AAA has plenty, BBB has one.
    stock(50, 1);

    const response = await checkout([
      { item_code: "BBB", quantity: 99 },
      { item_code: "AAA", quantity: 5 },
    ]);
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/insufficient stock for BBB/i);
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

  it("refuses an oversized batch", async () => {
    const response = await checkout(
      Array.from({ length: 201 }, (_, i) => ({ item_code: `ITEM-${i}`, quantity: 1 })),
    );

    expect(response.status).toBe(400);
    expect(insertedLogs).toEqual([]);
  });
});
