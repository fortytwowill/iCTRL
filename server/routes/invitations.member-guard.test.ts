// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { messages } from "../lib/messages.js";

/**
 * Inviting somebody who is already a member used to succeed.
 *
 * `POST /api/invitations` checked only for an existing *pending invitation*,
 * never for membership, so it answered 201 and sent mail for an address that
 * already belonged to the organisation. The browser then made it worse:
 * `src/components/UserManagement.tsx` hid any member whose address had a
 * pending invitation, so the real member vanished from "Organization Users"
 * while the bogus invitation sat in the pending list. A four-member
 * organisation rendered three.
 *
 * The invitation is also a role grant. Redeeming one for an existing
 * membership is a role change by another name, and it would bypass the
 * authority rules in ./users.ts — including the creator guard, since nothing
 * in the invitation path knows what role the invitee already holds.
 */

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];
const inserted: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];
const sentTo: string[] = [];
const sentMessages: string[] = [];
const savedLanguages = new Map<string, "en" | "fr" | "es">();
let insertFailure: unknown = null;
let emailVerified = true;
let deletedRows: { id: string }[] = [];
let deleteCalls = 0;
/** Another request already renewed the expired invitation, so the conditional update matches no row. */
let reissueLost = false;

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
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        if (insertFailure) {
          const failure = insertFailure;
          return {
            returning: async () => {
              throw failure;
            },
          };
        }
        inserted.push(values);
        return {
          returning: async () => [
            {
              id: "invitation-1",
              email: values.email,
              role: values.role,
              status: "pending",
              expires_at: values.expiresAt,
              created_at: new Date(),
            },
          ],
        };
      },
    }),
    delete: () => ({
      where: () => {
        deleteCalls++;
        return { returning: async () => deletedRows };
      },
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            if (reissueLost) return [];
            updates.push(values);
            return [
              {
                id: "invitation-0",
                email: values.email,
                role: values.role,
                status: "pending",
                expires_at: values.expiresAt,
                created_at: values.createdAt,
              },
            ];
          },
        }),
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  invitation: {
    id: "id",
    organizationId: "organization_id",
    email: "email",
    role: "role",
    status: "status",
    expiresAt: "expires_at",
    createdAt: "created_at",
    inviterId: "inviter_id",
  },
  member: {
    id: "id",
    organizationId: "organization_id",
    userId: "user_id",
    role: "role",
  },
  user: { id: "id", name: "name", email: "email" },
}));

vi.mock("../lib/account-language.js", () => ({
  accountLanguage: async (email: string) => savedLanguages.get(email) ?? null,
}));

vi.mock("../lib/email.js", () => ({
  sendEmail: async (message: { to: string; text: string }) => {
    sentTo.push(message.to);
    sentMessages.push(message.text);
  },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "admin-user";
    req.user = { id: "admin-user", email: "admin@example.invalid", name: "Admin", emailVerified };
    req.organizationId = "org-1";
    next();
  },
  // The role a test queues first, which the real requireOrg reads from the membership row.
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = (selectQueue.shift()?.[0] as { role?: string } | undefined)?.role;
    next();
  },
}));

async function startServer() {
  const { default: invitationsRouter } = await import("./invitations.js");
  const app = express();
  app.use(express.json());
  app.use("/api/invitations", invitationsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("POST /api/invitations", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    inserted.length = 0;
    updates.length = 0;
    sentTo.length = 0;
    sentMessages.length = 0;
    insertFailure = null;
    emailVerified = true;
    reissueLost = false;
    const started = await startServer();
    server = started.server;
    port = started.port;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function invite(email: string) {
    return fetch(`http://127.0.0.1:${port}/api/invitations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role: "user" }),
    });
  }

  function cancel(id: string) {
    return fetch(`http://127.0.0.1:${port}/api/invitations/${id}`, { method: "DELETE" });
  }

  it("answers 404 when there is no pending invitation to cancel", async () => {
    deletedRows = [];
    selectQueue.push([{ role: "admin" }]);

    const res = await cancel("accepted-invitation");

    expect(res.status).toBe(404);
  });

  it.each(["read_only", "user"])("refuses a %s member's request to invite or cancel", async (role) => {
    deletedRows = [{ id: "invitation-1" }];
    deleteCalls = 0;

    selectQueue.push([{ role }]);
    expect((await invite("new@example.com")).status).toBe(403);
    selectQueue.push([{ role }]);
    expect((await cancel("invitation-1")).status).toBe(403);

    expect(inserted).toHaveLength(0);
    expect(deleteCalls).toBe(0);
  });

  it("refuses an address that already belongs to the organisation", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([{ id: "member-4", role: "user" }]);

    const res = await invite("already@example.com");

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "already_member" });
    expect(inserted).toHaveLength(0);
    expect(sentTo).toHaveLength(0);
  });

  it("matches the existing member whatever case the address was typed in", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([{ id: "member-4", role: "user" }]);

    const res = await invite("  Already@Example.COM  ");

    expect(res.status).toBe(409);
    expect(inserted).toHaveLength(0);
  });

  it("still creates and sends an invitation for an address that is not a member", async () => {
    selectQueue.push([{ role: "admin" }]);
    // No membership, and no pending invitation either.
    selectQueue.push([]);
    selectQueue.push([]);

    const res = await invite("fresh@example.com");

    expect(res.status).toBe(201);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ email: "fresh@example.com", role: "user" });
    expect(sentTo).toEqual(["fresh@example.com"]);
  });

  it("sends the same link whether or not the address has an account", async () => {
    selectQueue.push([{ role: "admin" }], [], [], [{ id: "existing-account" }]);
    expect((await invite("fresh@example.com")).status).toBe(201);

    const url = new URL(/https?:\S+/.exec(sentMessages[0])![0]);
    expect([...url.searchParams.keys()]).toEqual(["invitation"]);
  });

  it("writes in the inviter's language, not that of an account the address may have", async () => {
    savedLanguages.set("fresh@example.com", "es").set("admin@example.invalid", "fr");
    try {
      selectQueue.push([{ role: "admin" }], [], []);
      expect((await invite("fresh@example.com")).status).toBe(201);
    } finally {
      savedLanguages.clear();
    }

    const url = /https?:\S+/.exec(sentMessages[0])![0];
    expect(sentMessages[0]).toBe(messages.fr.invitationText(url, 7));
  });

  it("refuses an inviter whose own email address was never confirmed", async () => {
    emailVerified = false;
    selectQueue.push([{ role: "admin" }], [], []);

    const res = await invite("fresh@example.com");

    expect(res.status).toBe(403);
    expect(inserted).toHaveLength(0);
    expect(sentTo).toHaveLength(0);
  });

  it("still reports an invitation that is already pending", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([]);
    selectQueue.push([
      {
        id: "invitation-0",
        email: "pending@example.com",
        expires_at: new Date(Date.now() + 60_000),
      },
    ]);

    const res = await invite("pending@example.com");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ code: "already_pending" });
    expect(inserted).toHaveLength(0);
    expect(updates).toHaveLength(0);
    expect(sentTo).toHaveLength(0);
  });

  it("reissues an expired pending invitation instead of colliding with the unique index", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([]);
    selectQueue.push([
      {
        id: "invitation-0",
        email: "reissued@example.com",
        status: "pending",
        expires_at: new Date(Date.now() - 60_000),
      },
    ]);

    const res = await invite("reissued@example.com");

    expect(res.status).toBe(201);
    expect(inserted).toHaveLength(0);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ email: "reissued@example.com", role: "user" });
    const expiresAt = updates[0].expiresAt;
    expect(expiresAt instanceof Date && expiresAt.getTime() > Date.now()).toBe(true);
    expect(sentTo).toEqual(["reissued@example.com"]);
  });

  describe("invitation link origin", () => {
    // Uses the server and mocks set up by the enclosing describe.
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    function queueFreshInvite() {
      selectQueue.push([{ role: "admin" }]);
      selectQueue.push([]);
      selectQueue.push([]);
    }

    it("uses APP_URL, never the caller's Host header", async () => {
      vi.stubEnv("APP_URL", "https://app.example/");
      queueFreshInvite();

      const response = await fetch(new URL(`http://127.0.0.1:${port}/api/invitations`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Host: "evil.attacker.tld",
        },
        body: JSON.stringify({ email: "fresh@example.com", role: "user" }),
      });

      expect(response.status).toBe(201);
      expect(sentMessages[0]).toContain("https://app.example/accept-invitation");
      expect(sentMessages[0]).not.toContain("evil.attacker.tld");
    });

    it("refuses to send mail in production without a configured origin", async () => {
      vi.stubEnv("APP_URL", undefined);
      vi.stubEnv("BETTER_AUTH_URL", undefined);
      vi.stubEnv("NODE_ENV", "production");
      queueFreshInvite();

      const response = await fetch(new URL(`http://127.0.0.1:${port}/api/invitations`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "fresh@example.com", role: "user" }),
      });

      expect(response.status).toBe(500);
      expect(sentMessages).toHaveLength(0);
    });

    it("uses BETTER_AUTH_URL when APP_URL is absent", async () => {
      vi.stubEnv("APP_URL", undefined);
      vi.stubEnv("BETTER_AUTH_URL", "https://api.example");
      vi.stubEnv("NODE_ENV", "production");
      queueFreshInvite();

      const response = await fetch(new URL(`http://127.0.0.1:${port}/api/invitations`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "fresh@example.com", role: "user" }),
      });

      expect(response.status).toBe(201);
      expect(sentMessages[0]).toContain("https://api.example/accept-invitation");
    });
  });

  it("stops sending after thirty invitations in an hour", async () => {
    async function inviteNew(i: number) {
      selectQueue.push([{ role: "admin" }], [], []);
      return invite(`person${i}@example.com`);
    }
    for (let i = 0; i < 30; i++) expect((await inviteNew(i)).status).toBe(201);

    const refused = await inviteNew(30);

    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(inserted).toHaveLength(30);
    expect(sentTo).toHaveLength(30);
  });

  it("reports already pending when a concurrent request renewed the expired invitation first", async () => {
    const row = { id: "invitation-0", email: "raced@example.com", status: "pending", role: "admin" };
    selectQueue.push([{ role: "admin" }], []);
    selectQueue.push([{ ...row, expires_at: new Date(Date.now() - 60_000) }]);
    selectQueue.push([{ ...row, expires_at: new Date(Date.now() + 60_000) }]);
    reissueLost = true;

    const res = await invite("raced@example.com");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ code: "already_pending", invitation: { role: "admin" } });
    expect(sentTo).toHaveLength(0);
  });

  it("reports already pending when a concurrent request wins the insert race", async () => {
    selectQueue.push([{ role: "admin" }]);
    selectQueue.push([]);
    selectQueue.push([]);
    const failure = new Error("duplicate pending invitation");
    Object.assign(failure, {
      cause: { code: "23505", constraint_name: "invitation_org_pending_email_uidx" },
    });
    insertFailure = failure;
    selectQueue.push([
      {
        id: "invitation-winner",
        email: "raced@example.com",
        status: "pending",
        expires_at: new Date(Date.now() + 60_000),
      },
    ]);

    const res = await invite("raced@example.com");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ code: "already_pending" });
    expect(inserted).toHaveLength(0);
    expect(sentTo).toHaveLength(0);
  });
});
