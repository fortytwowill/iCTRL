// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Configuration (outbound mail, SMS, alerts, the AI assistant) spends the
 * organisation's money and reaches third parties, so only its creator may touch
 * it. `requireOrgAdmin` also admits `admin` and `owner`; this guard must not.
 */

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    orderBy: () => chain,
    limit: async () => selectQueue.shift() ?? [],
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { select: () => selectChain() },
}));

vi.mock("../db/schema.js", () => ({
  member: {
    id: "id",
    userId: "user_id",
    organizationId: "organization_id",
    role: "role",
    createdAt: "created_at",
  },
  user: { id: "id", name: "name", email: "email" },
}));

const REFUSAL = "Only the organization's master admin can change configuration";

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

async function startServer() {
  const { requireOrgMasterAdmin } = await import("../lib/org-role-guards.js");
  const app = express();
  app.get(
    "/probe",
    (req: express.Request & { userId?: string; organizationId?: string }, _res, next) => {
      req.userId = "caller-user";
      req.organizationId = "org-1";
      next();
    },
    requireOrgMasterAdmin,
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("requireOrgMasterAdmin", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  it("lets the master admin through", async () => {
    selectQueue.push([{ role: "master_admin" }]);
    const response = await fetch(`http://127.0.0.1:${port}/probe`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it.each(["admin", "owner", "user", "read_only"])("refuses a %j member", async (role) => {
    selectQueue.push([{ role }]);
    const response = await fetch(`http://127.0.0.1:${port}/probe`);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: REFUSAL });
  });

  it("refuses a caller with no membership row", async () => {
    selectQueue.push([]);
    const response = await fetch(`http://127.0.0.1:${port}/probe`);
    expect(response.status).toBe(403);
  });
});
