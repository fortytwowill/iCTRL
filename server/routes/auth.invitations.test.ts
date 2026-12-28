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
 */

const selectInvitation = vi.fn();
const insertedMembers: unknown[] = [];
const invitationUpdates: unknown[] = [];
let txLockFound = true;
/** What changed in the invitation between the first read and the lock. */
let txRenewal: Record<string, unknown> = {};
/** The inviter's membership as the accept transaction finds it. */
let txInviter: { role: string }[] = [];
const invitationDeletes: unknown[] = [];

function chain(result: unknown) {
  const thenable = {
    from: () => thenable,
    innerJoin: () => thenable,
    where: () => thenable,
    for: () => thenable,
    limit: async () => result,
    then: (resolve: (v: unknown) => void) => resolve(result),
  };
  return thenable;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => chain(selectInvitation()),
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        // The inviter's role, the invitation lock, then the caller's existing membership.
        select: (columns: Record<string, unknown>) => ({
          from: (table: { name?: string }) => {
            if (table.name === "invitation") {
              return chain(txLockFound ? [{ ...selectInvitation()[0], ...txRenewal }] : []);
            }
            return chain("role" in columns ? txInviter : []);
          },
        }),
        delete: (table: unknown) => ({
          where: async () => {
            invitationDeletes.push(table);
          },
        }),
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
      return run(tx);
    },
  },
}));

vi.mock("../db/schema.js", () => ({
  invitation: { name: "invitation" },
  member: { name: "member" },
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

let emailVerified = true;

// The caller is authenticated, but as a different person than the invitee.
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "attacker-user-id", email: "attacker@example.com", name: "Attacker", emailVerified };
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
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return { server, port };
}

function preview(port: number) {
  return fetch(`http://127.0.0.1:${port}/api/auth/invitations/${PENDING_INVITE.id}`);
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
    txLockFound = true;
    txRenewal = {};
    txInviter = [{ role: "admin" }];
    invitationDeletes.length = 0;
    setActiveOrganization.mockClear();
    selectInvitation.mockReset();
    emailVerified = true;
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

  it("refuses a session whose email address was never confirmed", async () => {
    selectInvitation.mockReturnValue([{ ...PENDING_INVITE, email: "attacker@example.com" }]);
    emailVerified = false;

    const response = await accept(port);

    expect(response.status).toBe(403);
    expect(insertedMembers).toHaveLength(0);
    // Left pending: the same person can accept once confirmed.
    expect(invitationUpdates).toHaveLength(0);
    expect(invitationDeletes).toHaveLength(0);
  });

  it.each([
    ["removed from the organization", []],
    ["demoted to user", [{ role: "user" }]],
    ["demoted to read_only", [{ role: "read_only" }]],
  ])("refuses and drops an invitation whose inviter was %s", async (_what, inviter) => {
    selectInvitation.mockReturnValue([{ ...PENDING_INVITE, email: "attacker@example.com" }]);
    txInviter = inviter;

    const response = await accept(port);

    expect(response.status).toBe(403);
    expect(insertedMembers).toHaveLength(0);
    expect(invitationUpdates).toHaveLength(0);
    expect(invitationDeletes).toEqual([{ name: "invitation" }]);
    expect(setActiveOrganization).not.toHaveBeenCalled();
  });

  it("returns 404 when a concurrent accept already consumed the invitation", async () => {
    selectInvitation.mockReturnValue([{ ...PENDING_INVITE, email: "attacker@example.com" }]);
    txLockFound = false;

    const response = await accept(port);

    expect(response.status).toBe(404);
    expect(insertedMembers).toHaveLength(0);
    expect(invitationUpdates).toHaveLength(0);
    expect(setActiveOrganization).not.toHaveBeenCalled();
  });

  it.each([
    ["was given another role", { role: "read_only" }],
    ["came from another administrator", { inviterId: "admin-2" }],
    ["expired", { expiresAt: new Date(Date.now() - 1000) }],
  ])("refuses an invitation that meanwhile %s", async (_what, renewal) => {
    selectInvitation.mockReturnValue([{ ...PENDING_INVITE, email: "attacker@example.com" }]);
    txRenewal = renewal;

    const response = await accept(port);

    expect(response.status).toBe(404);
    expect(insertedMembers).toHaveLength(0);
    expect(invitationUpdates).toHaveLength(0);
    expect(invitationDeletes).toHaveLength(0);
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

describe("GET /api/auth/invitations/:id", () => {
  const MINE = { ...PENDING_INVITE, email: "attacker@example.com" };
  const INVITER = { organizationName: "Acme", inviterName: "Ada", inviterEmail: "ada@acme.test", inviterRole: "admin" };
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    insertedMembers.length = 0;
    invitationUpdates.length = 0;
    invitationDeletes.length = 0;
    setActiveOrganization.mockClear();
    selectInvitation.mockReset();
    emailVerified = true;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    expect(insertedMembers).toHaveLength(0);
    expect(invitationUpdates).toHaveLength(0);
    expect(invitationDeletes).toHaveLength(0);
    expect(setActiveOrganization).not.toHaveBeenCalled();
  });

  it("names the organization, the inviter and the role to the invited person", async () => {
    selectInvitation.mockReturnValueOnce([MINE]).mockReturnValueOnce([INVITER]);

    const response = await preview(port);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      organizationName: "Acme",
      inviterName: "Ada",
      inviterEmail: "ada@acme.test",
      role: "admin",
    });
  });

  it.each([
    ["is addressed to somebody else", 403, [PENDING_INVITE], [INVITER]],
    ["does not exist", 404, [], []],
    ["has expired", 410, [{ ...MINE, expiresAt: new Date(Date.now() - 1000) }], [INVITER]],
    ["carries a role nobody can hand out", 403, [{ ...MINE, role: "owner" }], [INVITER]],
    ["comes from someone who left", 403, [MINE], []],
    ["comes from someone who is no longer an administrator", 403, [MINE], [{ ...INVITER, inviterRole: "user" }]],
  ])("says nothing about an invitation that %s", async (_what, status, invite, inviter) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    selectInvitation.mockReturnValueOnce(invite).mockReturnValueOnce(inviter);

    const response = await preview(port);

    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("Acme");
  });

  it("refuses a session whose email address was never confirmed", async () => {
    emailVerified = false;
    selectInvitation.mockReturnValueOnce([MINE]).mockReturnValueOnce([INVITER]);

    expect((await preview(port)).status).toBe(403);
  });
});

/**
 * The invited role reaches `member.role` through this route, so it has to be a
 * role an administrator is actually allowed to hand out.
 *
 * `POST /api/invitations` validates against `ASSIGNABLE_ORG_ROLES`, but it is
 * not the only writer of an `invitation` row: better-auth's organization plugin
 * is mounted wholesale at `/api/auth`, and its own `invite-member` accepts the
 * plugin's role vocabulary (`owner`, `admin`, `member`), blocking only the
 * configured `creatorRole`. An `owner` invitation issued there and redeemed
 * here used to be honoured verbatim, which lands the caller in
 * `ORG_ADMIN_ROLES`. This route is the chokepoint that refuses it.
 */
describe("POST /api/auth/invitations/accept role validation", () => {
  let server: Server | undefined;
  let port = 0;

  /** The invitation is addressed to the caller; only the role is in question. */
  function inviteWithRole(role: unknown) {
    return [{ ...PENDING_INVITE, email: "attacker@example.com", role }];
  }

  beforeEach(async () => {
    vi.resetModules();
    insertedMembers.length = 0;
    invitationUpdates.length = 0;
    txLockFound = true;
    txRenewal = {};
    txInviter = [{ role: "admin" }];
    invitationDeletes.length = 0;
    setActiveOrganization.mockClear();
    selectInvitation.mockReset();
    emailVerified = true;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  // `owner` and `master_admin` are administrator roles this product never hands
  // out; `member` is better-auth's own default and means nothing to this app.
  it.each(["owner", "master_admin", "member", "", "ADMIN"])(
    "refuses an invitation carrying the unassignable role %j",
    async (role) => {
      selectInvitation.mockReturnValue(inviteWithRole(role));

      const response = await accept(port);

      expect(response.status).toBe(403);
      // The invitation must survive: consuming it would destroy the evidence
      // and burn a link the administrator may still want to cancel.
      expect(insertedMembers).toHaveLength(0);
      expect(invitationUpdates).toHaveLength(0);
      expect(setActiveOrganization).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "user", "read_only"])(
    "accepts the assignable role %j and stores it verbatim",
    async (role) => {
      selectInvitation.mockReturnValue(inviteWithRole(role));

      const response = await accept(port);

      expect(response.status).toBe(200);
      expect(insertedMembers).toHaveLength(1);
      expect(insertedMembers[0]).toMatchObject({ role });
    },
  );

  it("treats an invitation with no role at all as an ordinary member", async () => {
    selectInvitation.mockReturnValue(inviteWithRole(null));

    const response = await accept(port);

    expect(response.status).toBe(200);
    expect(insertedMembers[0]).toMatchObject({ role: "user" });
  });
});
