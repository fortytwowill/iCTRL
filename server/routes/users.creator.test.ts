// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Regression test for an authority hole in the reimplemented member routes.
 *
 * `server/index.ts` mounts better-auth's organization plugin wholesale and
 * `lib/auth-surface-guard.ts` refuses its `update-member-role` and
 * `remove-member` endpoints, because this product's role vocabulary and its
 * last-administrator rule are not theirs. Those refused endpoints also hold a
 * creator guard, and the replacement dropped it: `ORG_ADMIN_ROLES` is a flat
 * list, so any `admin` could demote or delete the organisation creator's
 * `master_admin` membership.
 *
 * The loss is irreversible through the application. `ORG_CREATOR_ROLE` is
 * deliberately absent from `ASSIGNABLE_ORG_ROLES`, so no route — role change,
 * invitation or redemption — can write it back, and the last-administrator rule
 * cannot stand in: demoting the creator leaves the demoting admin behind as an
 * administrator, so the count never reaches zero.
 */

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];
const writes: string[] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    innerJoin: () => chain,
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
    // Reaching either of these means the guard let the request through.
    transaction: async () => {
      writes.push("transaction");
      return false;
    },
    update: () => {
      writes.push("update");
      return { set: () => ({ where: async () => undefined }) };
    },
    delete: () => {
      writes.push("delete");
      return { where: async () => undefined };
    },
  },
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

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "admin-user";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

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

describe("the organisation creator's membership", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    writes.length = 0;
    const started = await startServer();
    server = started.server;
    port = started.port;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  /** The caller is an ordinary `admin`; the target is the creator. */
  function queueAdminCallerAndCreatorTarget() {
    // 1. requireOrgAdmin reads the caller's own membership.
    selectQueue.push([{ role: "admin" }]);
    // 2. findOrgMember reads the target's.
    selectQueue.push([{ id: "member-creator", user_id: "creator-user", role: "master_admin" }]);
  }

  it("cannot be demoted by an organisation admin", async () => {
    queueAdminCallerAndCreatorTarget();

    const response = await fetch(`http://127.0.0.1:${port}/api/users/creator-user/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "read_only" }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "The organization creator's role cannot be changed",
    });
    expect(writes).toEqual([]);
  });

  it("cannot be removed by an organisation admin", async () => {
    queueAdminCallerAndCreatorTarget();

    const response = await fetch(`http://127.0.0.1:${port}/api/users/creator-user`, {
      method: "DELETE",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "The organization creator cannot be removed",
    });
    expect(writes).toEqual([]);
  });

  // member.role is free text; a creator row written by another producer must
  // stay protected whatever its spelling.
  it.each(["MASTER_ADMIN", "master_admin ", "Master-Admin"])(
    "stays protected when stored as %j",
    async (storedRole) => {
      selectQueue.push([{ role: "admin" }]);
      selectQueue.push([{ id: "member-creator", user_id: "creator-user", role: storedRole }]);

      const demote = await fetch(new URL(`http://127.0.0.1:${port}/api/users/creator-user/role`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "read_only" }),
      });
      expect(demote.status).toBe(403);

      selectQueue.push([{ role: "admin" }]);
      selectQueue.push([{ id: "member-creator", user_id: "creator-user", role: storedRole }]);
      const remove = await fetch(new URL(`http://127.0.0.1:${port}/api/users/creator-user`), {
        method: "DELETE",
      });
      expect(remove.status).toBe(403);
      expect(writes).toEqual([]);
    },
  );

  it.each(["MASTER_ADMIN", "master_admin ", "Master-Admin"])(
    "keeps the creator's own authority when stored as %j",
    async (storedRole) => {
      selectQueue.push([{ role: storedRole }]);
      selectQueue.push([{ id: "member-2", user_id: "other-user", role: "admin" }]);

      const response = await fetch(`http://127.0.0.1:${port}/api/users/other-user`, { method: "DELETE" });

      expect(response.status).toBe(200);
      expect(writes).toEqual(["transaction"]);
    },
  );

  it("is refused even when the caller is themselves a master_admin", async () => {
    // Two master_admin memberships are reachable through better-auth's own
    // organisation creation, so the guard must not be a caller-role comparison.
    selectQueue.push([{ role: "master_admin" }]);
    selectQueue.push([{ id: "member-creator", user_id: "creator-user", role: "master_admin" }]);

    const response = await fetch(`http://127.0.0.1:${port}/api/users/creator-user`, {
      method: "DELETE",
    });

    expect(response.status).toBe(403);
    expect(writes).toEqual([]);
  });

  it("still allows an admin to demote an ordinary admin", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([{ id: "member-2", user_id: "other-user", role: "admin" }]);
    // The post-write re-read.
    selectQueue.push([{ id: "member-2", role: "user" }]);

    const response = await fetch(`http://127.0.0.1:${port}/api/users/other-user/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "user" }),
    });

    expect(response.status).toBe(200);
    expect(writes).toContain("transaction");
  });
});

describe("ORG_CREATOR_ROLE", () => {
  it("matches the configured creatorRole and is not assignable", async () => {
    const { ORG_CREATOR_ROLE, ASSIGNABLE_ORG_ROLES, ORG_ADMIN_ROLES } = await import("../lib/org-roles.js");

    // `server/src/auth/index.ts` passes `creatorRole: "master_admin"`. If that
    // changes, this constant has to change with it or the guard protects
    // nothing.
    expect(ORG_CREATOR_ROLE).toBe("master_admin");
    expect(ORG_ADMIN_ROLES).toContain(ORG_CREATOR_ROLE);
    // This is what makes the demotion irreversible, and so what makes the
    // guard a refusal rather than a confirmation prompt.
    expect(ASSIGNABLE_ORG_ROLES).not.toContain(ORG_CREATOR_ROLE);
  });
});
