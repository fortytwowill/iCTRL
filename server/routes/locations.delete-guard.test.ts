// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Deleting a location that inventory still points at used to answer 200.
 *
 * `items.location_id` references `locations.id` with `ON DELETE SET NULL`
 * (server/db/schema.ts), so the row went, the referencing items quietly lost
 * their location, and every past transaction-log row for those items started
 * reporting no location — the log join reads the item's location, not a
 * location recorded on the movement. The confirmation modal said only "This
 * action cannot be undone", which was true in a way the user could not have
 * understood.
 *
 * Postgres cannot refuse this for us: SET NULL is the FK's whole instruction.
 * The check therefore belongs in the route, like the one that stops an item
 * with movement history being deleted.
 */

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
  locations: {
    id: "id",
    organizationId: "organization_id",
    name: "name",
    address: "address",
    isActive: "is_active",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  items: {
    id: "id",
    itemCode: "item_code",
    organizationId: "organization_id",
    locationId: "location_id",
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
  const { default: locationsRouter } = await import("./locations.js");
  const app = express();
  app.use(express.json());
  app.use("/api/locations", locationsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("DELETE /api/locations/:id", () => {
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
    return fetch(`http://127.0.0.1:${port}/api/locations/loc-1`, { method: "DELETE" });
  }

  it("refuses while an item still references the location", async () => {
    selectQueue.push([{ id: "loc-1" }]);
    selectQueue.push([{ itemCode: "FST-0041" }, { itemCode: "PWR-0113" }]);

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    // The message has to name what is in the way, or the user cannot act on it.
    expect(body.error).toContain("FST-0041");
    expect(body.error).toContain("PWR-0113");
    expect(deletes, "the location was deleted anyway").toEqual([]);
  });

  it("says how many items are in the way without listing all of them", async () => {
    selectQueue.push([{ id: "loc-1" }]);
    selectQueue.push(Array.from({ length: 6 }, (_, i) => ({ itemCode: `ITEM-${i}` })));

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/more than|at least|\b6\b/i);
    expect(deletes).toEqual([]);
  });

  it("deletes a location nothing references", async () => {
    selectQueue.push([{ id: "loc-1" }]);
    selectQueue.push([]);

    const response = await del();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "loc-1" });
    expect(deletes).toEqual(["delete"]);
  });

  it("answers 404 for a row that is not there", async () => {
    const response = await del();

    expect(response.status).toBe(404);
    expect(deletes).toEqual([]);
  });
});
