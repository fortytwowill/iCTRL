// @vitest-environment node
import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import { BLOCKED_AUTH_SUBPATHS, blockReimplementedAuthRoutes } from "./auth-surface-guard.js";

/**
 * `server/index.ts` mounts better-auth's whole plugin surface with
 * `toNodeHandler(auth)`. The organization plugin brings its own member,
 * invitation and organisation-lifecycle endpoints, which duplicate routes this
 * app reimplements with stricter rules and which validate roles against their
 * own vocabulary (`owner`, `admin`, `member`) rather than this product's.
 *
 * Configuring `organization({ roles })` does not fix that: both
 * `crud-invites.mjs` and `crud-members.mjs` validate a submitted role against
 * the union of better-auth's default role keys and any custom ones, so `owner`
 * stays a settable value whatever is configured — and `ORG_ADMIN_ROLES` treats
 * `owner` as an organisation administrator. The endpoints are therefore refused
 * outright rather than reconfigured.
 */

/** A sentinel standing in for `toNodeHandler(auth)`. */
function startServer() {
  const app = express();
  const reached: string[] = [];
  app.use("/api/auth", blockReimplementedAuthRoutes);
  app.use("/api/auth", (req, res) => {
    reached.push(req.path);
    res.json({ reached: true });
  });
  return new Promise<{ server: Server; port: number; reached: string[] }>((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, port, reached });
    });
  });
}

async function withServer<T>(
  run: (call: (path: string, method?: string) => Promise<{ status: number }>, reached: string[]) => Promise<T>,
) {
  const { server, port, reached } = await startServer();
  try {
    return await run(
      // Not `fetch`: it resolves `..` before sending, and the raw spelling is the attack.
      (path, method = "POST") =>
        new Promise((resolve, reject) => {
          request({ host: "127.0.0.1", port, method, path }, (res) => {
            res.resume();
            resolve({ status: res.statusCode ?? 0 });
          })
            .on("error", reject)
            .end();
        }),
      reached,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("blockReimplementedAuthRoutes", () => {
  it("refuses every endpoint on the blocked list", async () => {
    await withServer(async (call, reached) => {
      for (const subpath of BLOCKED_AUTH_SUBPATHS) {
        const response = await call(`/api/auth${subpath}`);
        expect(response.status, subpath).toBe(404);
      }
      // Nothing may reach the better-auth handler behind the guard.
      expect(reached).toEqual([]);
    });
  });

  it("blocks the role-writing endpoints that bypass ASSIGNABLE_ORG_ROLES", async () => {
    // Named explicitly so the list cannot be trimmed without a failing test:
    // these are the three paths behind the escalation findings.
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/update-member-role");
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/invite-member");
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/accept-invitation");
  });

  it("blocks the member-removal endpoints that bypass the last-admin rule", async () => {
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/remove-member");
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/leave");
  });

  it("blocks organisation deletion, which no app route offers", async () => {
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/delete");
  });

  it("blocks the member and invitation reads that bypass the admin-only routes", async () => {
    // getFullOrganization returns `members` AND `invitations`, so leaving it
    // open handed any member — read_only included — every colleague's name and
    // email plus every pending invitation's address, role and inviter. That is
    // exactly what /organization/list-invitations is on this list to prevent,
    // and what GET /api/invitations restricts to administrators.
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/get-full-organization");
    expect(BLOCKED_AUTH_SUBPATHS).toContain("/organization/list-members");
  });

  it("blocks the slug and organisation lookups, which no screen uses", async () => {
    await withServer(async (call, reached) => {
      expect((await call("/api/auth/organization/check-slug")).status).toBe(404);
      expect((await call("/api/auth/organization/get-organization?organizationSlug=acme", "GET")).status).toBe(404);
      expect(reached).toEqual([]);
    });
  });

  it("ignores case and a trailing slash, which the matcher must not be fooled by", async () => {
    await withServer(async (call, reached) => {
      for (const variant of [
        "/organization/update-member-role/",
        "/ORGANIZATION/UPDATE-MEMBER-ROLE",
        "/Organization/Update-Member-Role",
      ]) {
        const response = await call(`/api/auth${variant}`);
        expect(response.status, variant).toBe(404);
      }
      expect(reached).toEqual([]);
    });
  });

  it("refuses any spelling better-auth could rewrite into a blocked path", async () => {
    await withServer(async (call, reached) => {
      for (const variant of [
        "/organization/../organization/list-members",
        "/organization/%2e%2e/organization/list-members",
        "/organization/x/.%2E/delete",
        "/organization/./update-member-role",
        "/x/../change-password",
        "/organization\\list-members",
        "//organization/list-members",
        "/organization//list-members",
        "/organization/list%2Dmembers",
        "/organization/list-members%",
      ]) {
        const response = await call(`/api/auth${variant}`);
        expect(response.status, variant).toBe(404);
      }
      expect(reached).toEqual([]);
    });
  });

  it("leaves sign-in, session and the app's own auth routes untouched", async () => {
    await withServer(async (call, reached) => {
      for (const allowed of [
        "/sign-in/email",
        "/sign-out",
        "/get-session",
        "/forget-password",
        "/sign-in/magic-link",
        "/admin/list-users",
        "/organization/set-active",
        "/organization/list",
        "/me",
        "/reset-password/AbC123_-xyz",
        "/callback/google",
        "/magic-link/verify?token=a.b%2F&callbackURL=%2F..%2F",
      ]) {
        const response = await call(`/api/auth${allowed}`);
        expect(response.status, allowed).toBe(200);
      }
      expect(reached).toHaveLength(12);
    });
  });
});
