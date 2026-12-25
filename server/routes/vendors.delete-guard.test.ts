// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];
const deletes: string[] = [];

function selectChain() {
  const rows = () => Promise.resolve(selectQueue.shift() ?? []);
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: rows,
    // Awaited directly, or locked first with .for("update").
    limit: () => ({ for: rows, then: (ok: (value: unknown[]) => unknown) => rows().then(ok) }),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(),
    delete: () => ({
      // Reaching this means the guard let the delete through.
      where: async () => {
        deletes.push("delete");
      },
    }),
    transaction(work: (tx: unknown) => unknown) {
      return work(this);
    },
  },
}));

vi.mock("../db/schema.js", () => ({
  vendors: {
    id: "id",
    organizationId: "organization_id",
    name: "name",
    contactInfo: "contact_info",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  items: {
    id: "id",
    itemCode: "item_code",
    organizationId: "organization_id",
    vendorId: "vendor_id",
  },
}));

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

async function startServer() {
  const { default: vendorsRouter } = await import("./vendors.js");
  const app = express();
  app.use(express.json());
  app.use("/api/vendors", vendorsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("DELETE /api/vendors/:id", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    deletes.length = 0;
    const started = await startServer();
    server = started.server;
    port = started.port;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function del() {
    return fetch(new URL(`/api/vendors/vendor-1`, `http://127.0.0.1:${port}`), { method: "DELETE" });
  }

  it("refuses while an item still references the vendor", async () => {
    selectQueue.push([{ id: "vendor-1" }]);
    selectQueue.push([{ itemCode: "FST-0041" }, { itemCode: "PWR-0113" }]);

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toContain("FST-0041");
    expect(body.error).toContain("PWR-0113");
    expect(body.error).toContain("Reassign those items before deleting");
    expect(deletes, "the vendor was deleted anyway").toEqual([]);
  });

  it("summarises more than five blocking items", async () => {
    selectQueue.push([{ id: "vendor-1" }]);
    selectQueue.push(Array.from({ length: 6 }, (_, i) => ({ itemCode: `ITEM-${i}` })));

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/more than 5 items/);
    expect(deletes).toEqual([]);
  });

  it("deletes a vendor nothing references", async () => {
    selectQueue.push([{ id: "vendor-1" }]);
    selectQueue.push([]);

    const response = await del();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "vendor-1" });
    expect(deletes).toEqual(["delete"]);
  });

  it("answers 404 for a row that is not there", async () => {
    const response = await del();

    expect(response.status).toBe(404);
    expect(deletes).toEqual([]);
  });
});
