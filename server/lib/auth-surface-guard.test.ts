// @vitest-environment node
import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import {
  BLOCKED_AUTH_SUBPATHS,
  blockReimplementedAuthRoutes,
} from "./auth-surface-guard.js";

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
  return new Promise<{ server: Server; port: number; reached: string[] }>(
    (resolve) => {
      const server = app.listen(0, () => {
        const { port } = server.address() as AddressInfo;
        resolve({ server, port, reached });
      });
    },
  );
}

async function withServer<T>(
  run: (call: (path: string, method?: string) => Promise<Response>, reached: string[]) => Promise<T>,
) {
  const { server, port, reached } = await startServer();
  try {
    return await run(
      (path, method = "POST") =>
        fetch(`http://127.0.0.1:${port}${path}`, {
          method,
          headers: { "Content-Type": "application/json" },
          body: method === "GET" ? undefined : JSON.stringify({}),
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
        "/organization/get-full-organization",
        "/organization/list-members",
        "/me",
      ]) {
        const response = await call(`/api/auth${allowed}`);
        expect(response.status, allowed).toBe(200);
      }
      expect(reached).toHaveLength(11);
    });
  });
});
