// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * `GET /api/users` answers with every membership of the active organisation:
 * the membership id, the user id, the full name, the email address and the
 * role. The two sibling routes that consume those membership ids —
 * `PATCH /:userId/role` and `DELETE /:userId` — mount `requireOrgAdmin`; the
 * list itself mounted only `requireAuth` and `requireOrg`, so any member could
 * enumerate the whole organisation. `read_only` and `user` both received 200.
 *
 * The UI never offered it to them: `UserManagement` is behind `isMasterAdmin`
 * and `AdminRoute` shows a non-admin a no-access screen. That is the shape of every
 * authorisation finding in this product — a control hidden in the browser and
 * open on the wire.
 */

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    // Chainable: the listing ends in .limit(1000), which is what resolves.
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
  invitation: {},
  member: {
    id: "id",
    userId: "user_id",
    organizationId: "organization_id",
    role: "role",
    createdAt: "created_at",
  },
  user: { id: "id", name: "name", email: "email" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "caller-user";
    req.organizationId = "org-1";
    next();
  },
  // The role a test queues first, which the real requireOrg reads from the membership row.
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = (selectQueue.shift()?.[0] as { role?: string } | undefined)?.role;
    next();
  },
}));

const MEMBER_ROWS = [
  {
    id: "member-1",
    user_id: "creator-user",
    full_name: "Rosalind Achebe",
    email: "rosalind@example.invalid",
    role: "master_admin",
  },
  {
    id: "member-2",
    user_id: "caller-user",
    full_name: "Audit Caller",
    email: "caller@example.invalid",
    role: "read_only",
  },
];

async function startServer() {
  const { default: usersRouter } = await import("./users.js");
  const app = express();
  app.use(express.json());
  app.use("/api/users", usersRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("GET /api/users", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    const started = await startServer();
    server = started.server;
    port = started.port;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  it.each(["read_only", "user"])("refuses a %j member", async (role) => {
    // requireOrgAdmin reads the caller's own membership first.
    selectQueue.push([{ role }]);
    // Queued behind it so a missing guard shows up as a leak, not an empty list.
    selectQueue.push(MEMBER_ROWS);

    const response = await fetch(`http://127.0.0.1:${port}/api/users`);
    const body = await response.text();

    expect(response.status).toBe(403);
    expect(body).not.toContain("rosalind@example.invalid");
    expect(body).not.toContain("member-1");
  });

  it.each(["admin", "owner", "master_admin"])("serves an %j member", async (role) => {
    selectQueue.push([{ role }]);
    selectQueue.push(MEMBER_ROWS);

    const response = await fetch(`http://127.0.0.1:${port}/api/users`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(MEMBER_ROWS);
  });

  it("refuses a caller whose membership row is gone", async () => {
    selectQueue.push([]);
    selectQueue.push(MEMBER_ROWS);

    const response = await fetch(`http://127.0.0.1:${port}/api/users`);

    expect(response.status).toBe(403);
  });
});
