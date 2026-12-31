// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * A removed or demoted administrator's pending invitations are cancelled with their
 * standing, so none of them stays listed or blocks inviting the address again.
 */

const selectQueue: unknown[][] = [];
const deletedFrom: string[] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
    where: () => chain,
    for: async () => [{ id: "another-admin" }],
    limit: async () => selectQueue.shift() ?? [],
  };
  return chain;
}

const writer = {
  select: () => selectChain(),
  insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
  update: () => ({ set: () => ({ where: async () => undefined }) }),
  delete: (table: { name: string }) => ({
    where: async () => {
      deletedFrom.push(table.name);
    },
  }),
};

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { ...writer, transaction: async (run: (tx: typeof writer) => unknown) => run(writer) },
}));

vi.mock("../db/schema.js", () => ({
  aiConversationShares: { name: "ai_conversation_shares" },
  formerMembers: {},
  invitation: { name: "invitation" },
  member: { name: "member" },
  user: { name: "user" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "creator-user";
    req.organizationId = "org-1";
    next();
  },
  // The role a test queues first, which the real requireOrg reads from the membership row.
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = (selectQueue.shift()?.[0] as { role?: string } | undefined)?.role;
    next();
  },
}));

describe("a member who loses standing", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    deletedFrom.length = 0;
    const { default: usersRouter } = await import("./users.js");
    const app = express();
    app.use(express.json());
    app.use("/api/users", usersRouter);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
    // The caller's role, then the target.
    selectQueue.push([{ role: "master_admin" }], [{ id: "member-2", user_id: "other-user", role: "admin", email: "Other@example.com" }]);
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  const call = (method: string, path: string, body?: unknown) =>
    fetch(`http://127.0.0.1:${port}/api/users/other-user${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it("has the invitations from and to them cancelled on removal", async () => {
    expect((await call("DELETE", "")).status).toBe(200);
    expect(deletedFrom).toEqual(["ai_conversation_shares", "member", "invitation", "invitation"]);
  });

  it("has their invitations cancelled on demotion", async () => {
    expect((await call("PATCH", "/role", { role: "user" })).status).toBe(200);
    expect(deletedFrom).toEqual(["invitation"]);
  });

  it("keeps them while still an administrator", async () => {
    expect((await call("PATCH", "/role", { role: "admin" })).status).toBe(200);
    expect(deletedFrom).toEqual([]);
  });
});
