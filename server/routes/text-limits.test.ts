// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { TEXT_LIMITS } from "../lib/request-values.js";

/** Names and descriptions are read back in lists, alerts and the assistant's snapshot, so each has a maximum. */

let writes = 0;

/** Any query: selects find nothing, writes return the row they were given. */
function query(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const step of ["from", "leftJoin", "where", "limit", "for", "returning"]) chain[step] = () => chain;
  chain.then = (resolve: (rows: unknown[]) => void) => resolve(rows);
  return chain;
}
const row = { id: "row-1", name: "Old", amount: 0, optimalInventory: 0, restockLevel: 0, abcCurve: "C" };
const dbMock = {
  // `isNameTaken` asks for an id and a name; everything else needs the row to exist.
  select: (columns: object) => query(["id", "id,name"].includes(Object.keys(columns).join()) ? [] : [row]),
  insert: () => ({ values: (values: object) => (writes++, query([{ ...row, ...values }])) }),
  update: () => ({ set: (values: object) => (writes++, query([{ ...row, ...values }])) }),
  transaction: (run: (tx: unknown) => unknown) => run(dbMock),
};

vi.mock("../db/index.js", () => ({ db: dbMock, accountDb: dbMock }));
vi.mock("../lib/stock-alerts.js", () => ({ dispatchStockAlerts: vi.fn() }));
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "user-1";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("../lib/org-write-guard.js", () => ({
  requireOrgWrite: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

let server: Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "1mb" }));
  app.use("/inventory", (await import("./inventory.js")).default);
  app.use("/categories", (await import("./categories.js")).default);
  app.use("/locations", (await import("./locations.js")).default);
  app.use("/vendors", (await import("./vendors.js")).default);
  app.use("/projects", (await import("./projects.js")).default);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => {
  writes = 0;
});

const send = (method: string, path: string, body: object) =>
  fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const cases: [string, string, string, object, number][] = [
  ["/inventory/items", "/inventory/items/A-1", "item_code", {}, TEXT_LIMITS.code],
  ["/inventory/items", "/inventory/items/A-1", "description", { item_code: "A-1" }, TEXT_LIMITS.description],
  ["/inventory/items", "/inventory/items/A-1", "category", { item_code: "A-1" }, TEXT_LIMITS.name],
  ["/inventory/items", "/inventory/items/A-1", "vendor_code", { item_code: "A-1" }, TEXT_LIMITS.code],
  ["/categories", "/categories/c-1", "name", {}, TEXT_LIMITS.name],
  ["/categories", "/categories/c-1", "description", { name: "Tools" }, TEXT_LIMITS.description],
  ["/locations", "/locations/l-1", "name", {}, TEXT_LIMITS.name],
  ["/locations", "/locations/l-1", "address", { name: "Depot" }, TEXT_LIMITS.description],
  ["/vendors", "/vendors/v-1", "name", {}, TEXT_LIMITS.name],
  ["/vendors", "/vendors/v-1", "contact_info", { name: "Acme" }, TEXT_LIMITS.description],
  ["/projects", "/projects/p-1", "project_name", {}, TEXT_LIMITS.name],
];

describe.each(cases)("%s (%s) %s", (createPath, editPath, field, required, max) => {
  it.each([
    ["POST", createPath, required],
    ["PATCH", editPath, {}],
  ])("%s takes the maximum and refuses one more", async (method, path, rest) => {
    const refused = await send(method, path, { ...rest, [field]: "x".repeat(max + 1) });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toBe(`${field} must be at most ${max} characters`);
    expect(writes).toBe(0);

    const accepted = await send(method, path, { ...rest, [field]: "x".repeat(max) });
    expect(accepted.status, await accepted.text()).toBeLessThan(300);
    expect(writes).toBeGreaterThan(0);
  });
});
