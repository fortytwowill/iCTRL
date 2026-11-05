// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Guards the one rule that makes invitations safe: an invitation id is not a
 * bearer token. Anyone signed in could once POST a pending id and be joined to
 * that organisation at the invited role, so the route must compare the
 * invitation's address to the caller's own.
 *
 * The db is faked at the drizzle query-builder level. The route previously
 * used libsql's `db.execute({ sql, args })`, which this test used to mock; it
 * now builds queries through drizzle, so the fake mirrors the chains the
 * handler actually calls and records whether a write was attempted.
 */

const selectInvitation = vi.fn();
const insertedMembers: unknown[] = [];
const invitationUpdates: unknown[] = [];

function chain(result: unknown) {
  const thenable = {
    from: () => thenable,
    where: () => thenable,
    limit: async () => result,
    then: (resolve: (v: unknown) => void) => resolve(result),
  };
  return thenable;
}

vi.mock("../db/index.js", () => ({
  db: {
    select: () => chain(selectInvitation()),
    transaction: async (run: (tx: unknown) => Promise<void>) => {
      const tx = {
        select: () => chain([]),
        insert: () => ({
          values: async (v: unknown) => {
            insertedMembers.push(v);
          },
        }),
        update: () => ({
          set: (v: unknown) => ({
            where: async () => {
              invitationUpdates.push(v);
            },
          }),
        }),
      };
      await run(tx);
    },
  },
}));

vi.mock("../db/schema.js", () => ({
  invitation: {},
  member: {},
  organization: {},
  user: {},
}));

// The route makes the newly joined organisation active after accepting.
// Constructing the real Better Auth instance here would need a database URL
// and a secret, so the call is stubbed and only its effect is asserted.
const setActiveOrganization = vi.fn(async (_args?: unknown) => ({}));

vi.mock("../src/auth/index.js", () => ({
  auth: { api: { setActiveOrganization: (args?: unknown) => setActiveOrganization(args) } },
}));

// The caller is authenticated, but as a different person than the invitee.
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "attacker-user-id", email: "attacker@example.com", name: "Attacker" };
    req.organizationId = "org-attacker";
    next();
  },
}));

const PENDING_INVITE = {
  id: "invitation-for-victim",
  email: "victim@example.com",
  organizationId: "org-victim",
  role: "admin",
  status: "pending",
  expiresAt: new Date(Date.now() + 86_400_000),
};

async function startServer() {
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return { server, port };
}

async function accept(port: number) {
  return fetch(`http://127.0.0.1:${port}/api/auth/invitations/accept`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ invitationId: PENDING_INVITE.id }),
  });
}

describe("POST /api/auth/invitations/accept", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    insertedMembers.length = 0;
    invitationUpdates.length = 0;
    setActiveOrganization.mockClear();
    selectInvitation.mockReset();
    selectInvitation.mockReturnValue([PENDING_INVITE]);
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("rejects an invitation addressed to a different email", async () => {
    const response = await accept(port);
    expect(response.status).toBe(403);
  });

  it("does not add the caller to the invited organization on mismatch", async () => {
    await accept(port);
    expect(insertedMembers).toHaveLength(0);
    expect(invitationUpdates).toHaveLength(0);
  });

  it("accepts an invitation addressed to the caller", async () => {
    selectInvitation.mockReturnValue([{ ...PENDING_INVITE, email: "attacker@example.com" }]);

    const response = await accept(port);

    expect(response.status).toBe(200);
    expect(insertedMembers).toHaveLength(1);
    expect(invitationUpdates).toEqual([{ status: "accepted" }]);
    // Without this the new member holds a session with no active organisation
    // and every org-scoped route answers 403 immediately after accepting.
    expect(setActiveOrganization).toHaveBeenCalledTimes(1);
  });

  it("refuses an expired invitation even when the email matches", async () => {
    selectInvitation.mockReturnValue([
      {
        ...PENDING_INVITE,
        email: "attacker@example.com",
        expiresAt: new Date(Date.now() - 1000),
      },
    ]);

    const response = await accept(port);

    expect(response.status).toBe(410);
    expect(insertedMembers).toHaveLength(0);
  });
});
