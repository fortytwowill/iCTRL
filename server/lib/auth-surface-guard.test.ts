// @vitest-environment node
import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { request, type Server } from "node:http";
import { blockReimplementedAuthRoutes } from "./auth-surface-guard.js";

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
  it.each([
    // An admin could make itself `owner` through these.
    "/organization/invite-member",
    "/organization/accept-invitation",
    "/organization/update-member-role",
    // These ignore the last-administrator rule.
    "/organization/remove-member",
    "/organization/leave",
    // These show any member what only administrators may read.
    "/organization/get-full-organization",
    "/organization/list-members",
    "/organization/list-invitations",
    "/organization/delete",
    "/organization/create-team",
    "/organization/added-by-an-upgrade",
    "/organization",
  ])("refuses %s", async (subpath) => {
    await withServer(async (call, reached) => {
      expect((await call(`/api/auth${subpath}`)).status).toBe(404);
      expect(reached).toEqual([]);
    });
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
    await withServer(async (call) => {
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
    });
  });
});
