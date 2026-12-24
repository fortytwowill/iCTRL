// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { INT4_MAX } from "../lib/request-values.js";

/**
 * Four defects around the item routes, all found by the functional audit:
 *
 *  - `PATCH /items/:code` wrote `amount` straight to the row with nothing in
 *    the ledger, so `items.amount` and the input/output logs could never be
 *    reconciled: the running total the ledger implies drifted from the stored
 *    amount, with no row recording why or who changed it;
 *  - nothing checked `restock_level` against `optimal_inventory`, so an item
 *    could be configured to report low stock and overstock at once;
 *  - `DELETE /items/:code` refused anything with ledger history, and
 *    `POST /items` writes an 'added_item' row for the opening quantity, so
 *    every item created with stock was born undeletable and a mistyped code
 *    could not be taken back;
 *  - `POST /restock` was the only route in the file reading camelCase
 *    (`itemCode`), so a caller following the rest of the API was told
 *    "itemCode is required" for a body that named the field the usual way.
 */

/** Rows the scripted `tx.select()` hands back, in call order. */
const txSelectQueue: unknown[][] = [];
const insertedLogs: Record<string, unknown>[] = [];
const itemUpdates: Record<string, unknown>[] = [];
const logUpdates: Record<string, unknown>[] = [];
/** "item" when the item row was deleted, "logs" when its ledger rows were. */
const deletes: string[] = [];
let deletedItemRows: unknown[] = [{ item_code: "AAA" }];
let nextUpdateError: unknown = null;
let nextInsertError: unknown = null;

/** One thenable covering every select shape: `.limit(1).for("update")` included. */
function selectChain(result: () => unknown[]) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    limit: () => chain,
    groupBy: () => chain,
    orderBy: () => chain,
    for: () => chain,
    then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
      Promise.resolve()
        .then(() => result())
        .then(resolve, reject),
  };
  return chain;
}

/** `.where()` is awaited directly by the ledger rename, and `.returning()` by the item update. */
function updateChain(table: string) {
  return {
    set: (values: Record<string, unknown>) => {
      if (nextUpdateError) {
        const error = nextUpdateError;
        nextUpdateError = null;
        throw error;
      }
      if (table === "items") itemUpdates.push(values);
      else logUpdates.push(values);
      const where = {
        returning: async () => [{ item_code: "AAA", amount: 0, optimal_inventory: 100, ...values }],
        then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(undefined)),
      };
      return { where: () => where };
    },
  };
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(() => txSelectQueue.shift() ?? []),
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        select: () => selectChain(() => txSelectQueue.shift() ?? []),
        update: (table: unknown) => updateChain(table === "items" ? "items" : "logs"),
        insert: () => ({
          values: (values: Record<string, unknown>) => {
            if (nextInsertError) {
              const error = nextInsertError;
              nextInsertError = null;
              throw error;
            }
            insertedLogs.push(values);
            return {
              returning: async () => [values],
              then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(undefined)),
            };
          },
        }),
        delete: (table: unknown) => ({
          where: () => ({
            returning: async () => {
              deletes.push("item");
              return deletedItemRows;
            },
            then: (resolve: (v: unknown) => void) => {
              deletes.push(table === "items" ? "item" : "logs");
              return Promise.resolve().then(() => resolve(undefined));
            },
          }),
        }),
      };
      return run(tx);
    },
  },
}));

// The mocked tables are compared by identity in updateChain/delete above, so
// `items` and `transactionLogs` have to be distinguishable values.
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

describe("the item routes", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    txSelectQueue.length = 0;
    insertedLogs.length = 0;
    itemUpdates.length = 0;
    logUpdates.length = 0;
    deletes.length = 0;
    deletedItemRows = [{ item_code: "AAA" }];
    nextUpdateError = null;
    nextInsertError = null;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  function patchItem(body: Record<string, unknown>) {
    return fetch(`http://127.0.0.1:${port}/api/inventory/items/AAA`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  /** The row PATCH locks before it computes a delta. */
  function currentItem(overrides: Record<string, unknown> = {}) {
    return [{ amount: 5, restockLevel: 10, optimalInventory: 100, ...overrides }];
  }

  it("records an upward amount correction in the ledger", async () => {
    txSelectQueue.push(currentItem({ amount: 5 }));

    const response = await patchItem({ amount: 8, expected_amount: 5 });

    expect(response.status).toBe(200);
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toMatchObject({
      itemCode: "AAA",
      userId: "user-1",
      // The delta, not the new total: the ledger records movement.
      quantity: 3,
      transactionType: "restock",
      entryType: "adjustment_in",
    });
  });

  it("records a downward amount correction on the outgoing side", async () => {
    txSelectQueue.push(currentItem({ amount: 5 }));

    const response = await patchItem({ amount: 2, expected_amount: 5 });

    expect(response.status).toBe(200);
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toMatchObject({
      quantity: 3,
      transactionType: "checkout",
      entryType: "adjustment_out",
    });
  });

  it("writes no ledger row when the amount does not change", async () => {
    txSelectQueue.push(currentItem({ amount: 5 }));

    const response = await patchItem({ amount: 5, expected_amount: 5, description: "Renamed" });

    expect(response.status).toBe(200);
    expect(itemUpdates).toHaveLength(1);
    expect(insertedLogs).toEqual([]);
  });

  it("refuses a count saved over stock that moved since it was loaded", async () => {
    txSelectQueue.push(currentItem({ amount: 10 }));

    const response = await patchItem({ amount: 15, expected_amount: 15 });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/changed since it was loaded: expected 15, now 10/);
    // Refused inside the transaction, so neither the item nor the ledger moved.
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("requires the loaded count alongside a new amount", async () => {
    const response = await patchItem({ amount: 3 });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toBe("expected_amount is required with amount: send the amount you last loaded");
    expect(itemUpdates).toEqual([]);
  });

  it("refuses a restock level above the item's optimal level", async () => {
    txSelectQueue.push(currentItem({ optimalInventory: 50 }));

    const response = await patchItem({ restock_level: 60 });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/restock_level cannot exceed optimal_inventory/i);
    // Refused inside the transaction, so nothing was written.
    expect(itemUpdates).toEqual([]);
  });

  it("checks the restock level against the stored optimal level, not the body alone", async () => {
    // The patch raises only restock_level; the ceiling is the row's own value.
    txSelectQueue.push(currentItem({ optimalInventory: 20 }));

    const response = await patchItem({ restock_level: 25 });

    expect(response.status).toBe(400);
    expect(itemUpdates).toEqual([]);
  });

  it("treats optimal_inventory 0 as unconfigured rather than a ceiling of zero", async () => {
    txSelectQueue.push(currentItem({ optimalInventory: 0 }));

    const response = await patchItem({ restock_level: 25 });

    expect(response.status).toBe(200);
    expect(itemUpdates).toHaveLength(1);
  });

  it("answers 404 for an item the organisation does not have", async () => {
    txSelectQueue.push([]);

    const response = await patchItem({ amount: 1, expected_amount: 0 });

    expect(response.status).toBe(404);
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("deletes an item whose only history is its own opening row", async () => {
    // The lock finds the item; the movement query, which excludes 'added_item',
    // finds nothing.
    txSelectQueue.push([{ id: "item-1" }], []);

    const response = await fetch(`http://127.0.0.1:${port}/api/inventory/items/AAA`, {
      method: "DELETE",
    });

    expect(response.status).toBe(200);
    // The opening row goes first so the ledger foreign key permits the item
    // delete, and is not inherited by the next item to take that code.
    expect(deletes).toEqual(["logs", "item"]);
  });

  it("still refuses an item with real movement", async () => {
    txSelectQueue.push([{ id: "item-1" }], [{ id: "log-1" }]);

    const response = await fetch(`http://127.0.0.1:${port}/api/inventory/items/AAA`, {
      method: "DELETE",
    });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/movement history/i);
    expect(deletes).toEqual([]);
  });

  it("takes item_code on restock, like every sibling route", async () => {
    txSelectQueue.push([{ amount: 0 }]);

    const response = await fetch(`http://127.0.0.1:${port}/api/inventory/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_code: "AAA", quantity: 4 }),
    });

    expect(response.status).toBe(201);
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toMatchObject({ itemCode: "AAA", quantity: 4, entryType: "restock" });
  });

  it("names item_code when the restock body has no item code at all", async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/inventory/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quantity: 4 }),
    });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toBe("item_code is required");
  });

  it("still accepts the camelCase restock body it shipped with", async () => {
    txSelectQueue.push([{ amount: 0 }]);

    const response = await fetch(`http://127.0.0.1:${port}/api/inventory/restock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemCode: "AAA", quantity: 1 }),
    });

    expect(response.status).toBe(201);
  });

  async function errorOf(response: globalThis.Response): Promise<string> {
    const body: unknown = await response.json();
    return body && typeof body === "object" && "error" in body && typeof body.error === "string"
      ? body.error
      : "";
  }

  it("refuses reserved item codes on create and rename", async () => {
    const base = `http://127.0.0.1:${port}`;
    for (const code of [".", ".."]) {
      const created = await fetch(new URL("/api/inventory/items", base), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_code: code }),
      });
      expect(created.status).toBe(400);
      expect(await errorOf(created)).toBe('item_code cannot be "." or ".."');

      const renamed = await fetch(new URL("/api/inventory/items/AAA", base), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item_code: code }),
      });
      expect(renamed.status).toBe(400);
      expect(await errorOf(renamed)).toBe('item_code cannot be "." or ".."');
    }
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("refuses a NUL byte in a body field or a route param", async () => {
    const base = `http://127.0.0.1:${port}`;
    const created = await fetch(new URL("/api/inventory/items", base), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_code: "AB\u0000C" }),
    });
    expect(created.status).toBe(400);
    expect(await errorOf(created)).toBe("Invalid characters");

    const found = await fetch(new URL("/api/inventory/items/AB%00C", base));
    expect(found.status).toBe(400);
    expect(await errorOf(found)).toBe("Invalid characters");
  });

  it("answers 409 on the case-insensitive code index too", async () => {
    txSelectQueue.push(currentItem());
    nextUpdateError = { cause: { code: "23505", constraint_name: "items_org_code_lower_idx" } };

    const response = await fetch(new URL(`/api/inventory/items/AAA`, `http://127.0.0.1:${port}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_code: "aaa" }),
    });

    expect(response.status).toBe(409);
    expect(await errorOf(response)).toBe("An item with that item_code already exists");
  });

  it("refuses a restock that would push stock past int4", async () => {
    txSelectQueue.push([{ amount: INT4_MAX }]);

    const response = await fetch(new URL(`/api/inventory/restock`, `http://127.0.0.1:${port}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_code: "AAA", quantity: 1 }),
    });

    expect(response.status).toBe(409);
    expect(await errorOf(response)).toMatch(/maximum item quantity/);
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("answers 400 if a vendor is deleted after the ownership check", async () => {
    txSelectQueue.push([{ id: "v-1" }]);
    nextInsertError = { cause: { code: "23503", constraint_name: "items_org_vendor_fk" } };

    const response = await fetch(new URL(`/api/inventory/items`, `http://127.0.0.1:${port}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_code: "AAA", vendor_id: "v-1" }),
    });

    expect(response.status).toBe(400);
    expect(await errorOf(response)).toBe("Unknown vendor_id");
  });
});
