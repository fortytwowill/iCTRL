// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";

/**
 * `POST /api/auth/organization/create` is reimplemented here because Better
 * Auth's own route lets a concurrent duplicate slug escape as a 500 from the
 * unique constraint. The route must create the organisation and its creator
 * membership atomically, set the active organisation, and map a slug race to
 * the same 400 `ORGANIZATION_ALREADY_EXISTS` answer as a sequential duplicate.
 */

const inserted: { table: string; values: Record<string, unknown> }[] = [];
let slugConflict = false;
let ownedCount = 0;
let emailVerified = true;

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        execute: async () => [],
        select: () => ({ from: () => ({ where: async () => [{ owned: ownedCount }] }) }),
        insert: (table: unknown) => ({
          values: (values: Record<string, unknown>) => ({
            returning: async () => {
              if (slugConflict && table === "organization") {
                const error = new Error("duplicate slug");
                Object.assign(error, {
                  cause: { code: "23505", constraint_name: "organization_slug_unique" },
                });
                throw error;
              }
              inserted.push({ table: String(table), values });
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
  invitation: "invitation",
  member: "member",
  organization: "organization",
  user: "user",
}));

const setActiveOrganization = vi.fn(async (_args?: unknown) => ({}));
vi.mock("../src/auth/index.js", () => ({
  auth: { api: { setActiveOrganization: (args?: unknown) => setActiveOrganization(args) } },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "user-1", email: "owner@example.com", name: "Owner", emailVerified };
    req.userId = "user-1";
    next();
  },
}));

async function startServer() {
  // Dynamic import because vi.resetModules() reloads the router with fresh mocks per test.
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  return { server, port: address.port };
}

describe("POST /api/auth/organization/create", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    inserted.length = 0;
    slugConflict = false;
    ownedCount = 0;
    emailVerified = true;
    setActiveOrganization.mockClear();
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      const closing = server;
      await new Promise<void>((resolve) => closing.close(() => resolve()));
    }
    server = undefined;
  });

  function create(body: Record<string, unknown>) {
    const url = new URL("/api/auth/organization/create", `http://127.0.0.1:${port}`);
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("creates the organization and its master-admin membership", async () => {
    const response = await create({
      name: "Audit Depot",
      slug: "audit-depot",
      metadata: { source: "test" },
    });
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      name: "Audit Depot",
      slug: "audit-depot",
      metadata: { source: "test" },
      members: [{ userId: "user-1", role: "master_admin" }],
    });
    expect(inserted.map((row) => row.table)).toEqual(["organization", "member"]);
    expect(inserted[1].values).toMatchObject({
      userId: "user-1",
      role: "master_admin",
      organizationId: inserted[0].values.id,
    });
    expect(setActiveOrganization).toHaveBeenCalledTimes(1);
  });

  it("refuses a session whose email address was never confirmed", async () => {
    emailVerified = false;

    const response = await create({ name: "Audit Depot", slug: "audit-depot" });

    expect(response.status).toBe(403);
    expect((await response.json()).message).toContain("Confirm your email address");
    expect(inserted).toEqual([]);
  });

  it.each([
    { owned: 19, status: 200, rows: 2 },
    { owned: 20, status: 403, rows: 0 },
  ])("answers $status to a user who already runs $owned organizations", async (c) => {
    ownedCount = c.owned;

    const response = await create({ name: "Audit Depot", slug: "audit-depot" });

    expect(response.status).toBe(c.status);
    expect(inserted).toHaveLength(c.rows);
  });

  it("maps a concurrent duplicate slug to 400 and creates no membership", async () => {
    slugConflict = true;

    const response = await create({ name: "Audit Depot", slug: "audit-depot" });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "ORGANIZATION_ALREADY_EXISTS" });
    expect(inserted).toHaveLength(0);
    expect(setActiveOrganization).not.toHaveBeenCalled();
  });

  it.each(["Audit Depot", "-audit", "audit-", "audit_depot", "a".repeat(65)])(
    "rejects the malformed slug %j without writing anything",
    async (slug) => {
      const response = await create({ name: "Audit Depot", slug });

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ code: "INVALID_ORGANIZATION" });
      expect(inserted).toHaveLength(0);
      expect(setActiveOrganization).not.toHaveBeenCalled();
    },
  );

  it("refuses an eleventh creation in a day without writing anything", async () => {
    for (let i = 0; i < 10; i++) {
      expect((await create({ name: "Audit Depot", slug: `depot-${i}` })).status).toBe(200);
    }
    inserted.length = 0;

    const response = await create({ name: "Audit Depot", slug: "depot-10" });

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(inserted).toHaveLength(0);
  });

  it.each([
    ["name", { name: "n".repeat(101) }],
    ["logo", { logo: "l".repeat(2049) }],
    ["metadata", { metadata: { note: "m".repeat(4096) } }],
  ])("rejects an oversized %s without writing anything", async (_field, oversized) => {
    const response = await create({ name: "Audit Depot", slug: "audit-depot", ...oversized });

    expect(response.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it("honours keepCurrentActiveOrganization", async () => {
    const response = await create({
      name: "Audit Depot",
      slug: "audit-depot",
      keepCurrentActiveOrganization: true,
    });

    expect(response.status).toBe(200);
    expect(setActiveOrganization).not.toHaveBeenCalled();
  });
});
