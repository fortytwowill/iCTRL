// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/** Clearing project_id on a checkout left an outstanding balance no return could use. */
const logRows: unknown[][] = [];
const updates: Record<string, unknown>[] = [];
let role = "admin";

function selectChain() {
  const chain: Record<string, unknown> = {
    from: () => chain,
    where: () => chain,
    limit: () => chain,
    for: () => chain,
    then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(logRows.shift() ?? [])),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(),
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      run({
        select: () => selectChain(),
        update: () => ({
          set: (values: Record<string, unknown>) => ({
            where: () => ({
              returning: async () => {
                updates.push(values);
                return [{ id: "log-1", project_id: values.projectId ?? null }];
              },
            }),
          }),
        }),
      }),
  },
}));

vi.mock("../db/schema.js", () => ({
  formerMembers: {},
  items: { id: "id", organizationId: "organization_id", itemCode: "item_code" },
  locations: {},
  projects: { projectId: "project_id", organizationId: "organization_id" },
  transactionLogs: {
    id: "id",
    itemCode: "item_code",
    entryType: "entry_type",
    organizationId: "organization_id",
    projectId: "project_id",
  },
  user: {},
  vendors: {},
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "user-1";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = role;
    next();
  },
}));

vi.mock("../lib/stock-alerts.js", () => ({ dispatchStockAlerts: vi.fn() }));

async function startServer() {
  // Static import cannot see the mocks: beforeEach calls vi.resetModules() so
  // every test gets a router bound to fresh scripted queues.
  const { default: inventoryRouter } = await import("./inventory.js");
  const app = express();
  app.use(express.json());
  app.use("/api/inventory", inventoryRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("PATCH /api/inventory/logs/:id project", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    logRows.length = 0;
    updates.length = 0;
    role = "admin";
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function patchLog(body: Record<string, unknown>) {
    return fetch(new URL(`/api/inventory/logs/log-1`, `http://127.0.0.1:${port}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it.each(["checkout", "return"])("refuses to detach a %s from its project", async (entryType) => {
    logRows.push([{ itemCode: "AAA", entryType }]);

    const response = await patchLog({ project_id: null });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/must stay on a project/i);
    expect(updates).toEqual([]);
  });

  // The screen offers the correction to administrators only.
  it("refuses a member who is not an administrator", async () => {
    role = "user";
    logRows.push([{ itemCode: "AAA", entryType: "restock" }]);

    expect((await patchLog({ created_at: "2020-01-01T00:00:00Z" })).status).toBe(403);
    expect(updates).toEqual([]);
  });

  it("still lets a restock clear its project", async () => {
    logRows.push([{ itemCode: "AAA", entryType: "restock" }]);

    const response = await patchLog({ project_id: null });

    expect(response.status).toBe(200);
    expect(updates).toHaveLength(1);
  });
});
