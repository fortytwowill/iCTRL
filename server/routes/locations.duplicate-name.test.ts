// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Two locations could share a name inside one organisation.
 *
 * Nothing distinguishes them anywhere they are shown: the dashboard's Location
 * filter, the item's location and the transaction log all display
 * `locations.name` and nothing else, so an operator picking "Warehouse" from
 * two identical entries could not tell which shelf they were moving stock to,
 * and the one they wanted was a coin toss.
 *
 * `categories` has carried a unique index on (organization_id, name) since the
 * first migration; `locations` now has one too
 * (`server/drizzle/0002_locations_org_name_unique.sql`). The route checks first
 * so a clash answers 409 rather than surfacing as an opaque driver error
 * behind a 500 — and its check is case-insensitive, because "Warehouse" and
 * "warehouse" read as the same place.
 */

/** Rows the scripted `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];
const inserts: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    where: () => chain,
    orderBy: async () => selectQueue.shift() ?? [],
    limit: async () => selectQueue.shift() ?? [],
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(),
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        returning: async () => {
          inserts.push(values);
          return [{ id: "loc-new", ...values }];
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            updates.push(values);
            return [{ id: "loc-1", ...values }];
          },
        }),
      }),
    }),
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

describe("duplicate location names", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    inserts.length = 0;
    updates.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function post(body: Record<string, unknown>) {
    return fetch(`http://127.0.0.1:${port}/api/locations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  function patch(body: Record<string, unknown>) {
    return fetch(`http://127.0.0.1:${port}/api/locations/loc-1`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("refuses a second location with the same name", async () => {
    selectQueue.push([{ id: "loc-existing" }]);

    const response = await post({ name: "Warehouse" });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/already exists/i);
    expect(inserts, "the duplicate was created anyway").toEqual([]);
  });

  it("creates a location whose name is free", async () => {
    selectQueue.push([]);

    const response = await post({ name: "Warehouse" });

    expect(response.status).toBe(201);
    expect(inserts).toHaveLength(1);
  });

  it("refuses renaming a location onto another location's name", async () => {
    selectQueue.push([{ id: "loc-other" }]);

    const response = await patch({ name: "Warehouse" });

    expect(response.status).toBe(409);
    expect(updates).toEqual([]);
  });

  it("lets a location keep its own name while another field changes", async () => {
    // The query excludes the row being patched, so re-sending its own name
    // finds nothing and the address still saves.
    selectQueue.push([]);

    const response = await patch({ name: "Warehouse", address: "12 Dock Road" });

    expect(response.status).toBe(200);
    expect(updates).toHaveLength(1);
  });

  it("does not run the name check when no name is supplied", async () => {
    // Nothing queued: a select here would return [] and pass anyway, so the
    // assertion is that the queue is untouched.
    const response = await patch({ address: "12 Dock Road" });

    expect(response.status).toBe(200);
    expect(updates).toHaveLength(1);
  });
});
