// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { INT4_MAX } from "../lib/request-values.js";

/**
 * `POST /api/inventory/return` credits stock back to the shelf, capped at what
 * is still checked out. The cap was computable two different ways:
 *
 *  - with `project_id`, the outstanding balance was scoped to that project;
 *  - without it, the balance spanned the whole organisation and the ledger row
 *    was written with `project_id = NULL`.
 *
 * Those two disagree, and the disagreement was exploitable. Returning without a
 * project wrote a NULL-project row that the project-scoped balance then
 * excluded, so the same checkout could be credited twice: return N with no
 * project (passes against the org-wide balance), then return N again naming the
 * project (passes, because the scoped balance still shows the checkout as fully
 * outstanding). Stock ends at N + N for one checkout of N, with no single
 * ledger row breaking any rule, and the cycle repeats without bound.
 *
 * `POST /api/inventory/checkout-batch` already requires `project_id` and checks
 * the caller's organisation owns it, so every checkout names a project and a
 * return has no reason not to. Requiring it here makes the balance always
 * project-scoped, which is the only reading consistent with how checkouts are
 * recorded, and removes the NULL-project row the exploit depended on.
 */

/** Scripted results for the two selects inside the transaction, in order. */
const txSelectQueue: unknown[][] = [];
const projectOwnershipRows: unknown[][] = [];
const insertedLogs: Record<string, unknown>[] = [];
const itemUpdates: unknown[] = [];
let nextWriteError: unknown = null;

/**
 * One thenable covering both select shapes the handler uses: the item lock ends
 * `.limit(1).for("update")`, the balance ends at `.where(...)`.
 */
function selectChain(result: () => unknown[]) {
  const chain: Record<string, unknown> = {
    from: () => chain,
    innerJoin: () => chain,
    leftJoin: () => chain,
    where: () => chain,
    limit: () => chain,
    groupBy: () => chain,
    having: () => chain,
    orderBy: () => chain,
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
    // Used by isOwnProject, outside the transaction.
    select: () => selectChain(() => projectOwnershipRows.shift() ?? []),
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        select: () => selectChain(() => txSelectQueue.shift() ?? []),
        update: () => ({
          set: (values: unknown) => ({
            where: () => ({
              returning: async () => {
                itemUpdates.push(values);
                return [{ item_code: "AAA", amount: 1 }];
              },
            }),
          }),
        }),
        insert: () => ({
          values: (values: Record<string, unknown>) => ({
            returning: async () => {
              if (nextWriteError) {
                const error = nextWriteError;
                nextWriteError = null;
                throw error;
              }
              insertedLogs.push(values);
              return [values];
            },
          }),
        }),
      };
      return run(tx);
    },
  },
}));

vi.mock("../db/schema.js", () => ({
  items: {},
  locations: {},
  projects: {},
  transactionLogs: {},
  user: {},
  vendors: {},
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

const ITEM_LOCKED = [{ itemCode: "AAA", amount: 0 }];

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

describe("POST /api/inventory/return", () => {
  let server: Server | undefined;
  let port = 0;

  async function postReturn(body: Record<string, unknown>) {
    return fetch(`http://127.0.0.1:${port}/api/inventory/return`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    txSelectQueue.length = 0;
    projectOwnershipRows.length = 0;
    insertedLogs.length = 0;
    itemUpdates.length = 0;
    nextWriteError = null;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("refuses a return that names no project", async () => {
    // The first leg of the double-credit. Refusing it is what makes the
    // outstanding balance a single, project-scoped number.
    const response = await postReturn({ item_code: "AAA", quantity: 5 });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/project_id is required/i);
    expect(insertedLogs).toHaveLength(0);
    expect(itemUpdates).toHaveLength(0);
  });

  it("refuses a project the caller's organisation does not own", async () => {
    projectOwnershipRows.push([]); // isOwnProject finds nothing

    const response = await postReturn({
      item_code: "AAA",
      quantity: 5,
      project_id: "project-of-another-org",
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/unknown project_id/i);
    expect(insertedLogs).toHaveLength(0);
  });

  it("refuses more than the project has outstanding", async () => {
    projectOwnershipRows.push([{ projectId: "P" }]);
    txSelectQueue.push(ITEM_LOCKED, [{ outstanding: 3 }]);

    const response = await postReturn({
      item_code: "AAA",
      quantity: 4,
      project_id: "P",
    });

    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toMatch(/3 outstanding/);
    expect(insertedLogs).toHaveLength(0);
    expect(itemUpdates).toHaveLength(0);
  });

  it("accepts a return within the project's outstanding balance", async () => {
    projectOwnershipRows.push([{ projectId: "P" }]);
    txSelectQueue.push(ITEM_LOCKED, [{ outstanding: 5 }]);

    const response = await postReturn({
      item_code: "AAA",
      quantity: 5,
      project_id: "P",
    });

    expect(response.status).toBe(201);
    expect(itemUpdates).toHaveLength(1);
    expect(insertedLogs).toHaveLength(1);
    // Every return row carries a project, so no row can be invisible to the
    // project-scoped balance that authorises the next one.
    expect(insertedLogs[0]).toMatchObject({
      itemCode: "AAA",
      projectId: "P",
      quantity: 5,
      entryType: "return",
    });
  });

  it("never writes a ledger row with a null project", async () => {
    projectOwnershipRows.push([{ projectId: "P" }]);
    txSelectQueue.push(ITEM_LOCKED, [{ outstanding: 2 }]);

    await postReturn({ item_code: "AAA", quantity: 2, project_id: "P" });
    // And the refused, project-less attempt from the first test writes nothing.
    await postReturn({ item_code: "AAA", quantity: 2 });

    expect(insertedLogs).toHaveLength(1);
    for (const row of insertedLogs) {
      expect(row.projectId).toBeTruthy();
    }
  });

  it("refuses a return that would push stock past int4", async () => {
    projectOwnershipRows.push([{ projectId: "P" }]);
    txSelectQueue.push([{ itemCode: "AAA", amount: INT4_MAX }], [{ outstanding: 1 }]);

    const response = await postReturn({ item_code: "AAA", quantity: 1, project_id: "P" });
    const body: unknown = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({ error: expect.stringMatching(/maximum item quantity/) });
    expect(itemUpdates).toEqual([]);
    expect(insertedLogs).toEqual([]);
  });

  it("answers 400 if the project is deleted after the ownership check", async () => {
    projectOwnershipRows.push([{ projectId: "P" }]);
    txSelectQueue.push(ITEM_LOCKED, [{ outstanding: 5 }]);
    nextWriteError = { cause: { code: "23503", constraint_name: "transaction_logs_org_project_fk" } };

    const response = await postReturn({ item_code: "AAA", quantity: 1, project_id: "P" });
    const body: unknown = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: "Unknown project_id" });
  });
});
