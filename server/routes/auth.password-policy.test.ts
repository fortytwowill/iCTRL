// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { getRequest } from "better-call/node";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * The password rules this product states on the Profile Settings page were
 * enforced only in the browser. Better Auth's own endpoints are mounted
 * wholesale in server/index.ts and apply nothing but their minimum length, so
 * `POST /api/auth/change-password` with `{"newPassword":"alllowercase1"}`
 * answered 200 and stored a password the stated rules reject.
 *
 * `authRouter` is mounted ahead of `toNodeHandler(auth)`, so the guard lives
 * there. The downstream handler in this harness is the part that matters most:
 * it rebuilds the web Request exactly as better-call's node adapter does, which
 * is how the test proves the guard can read the body and still hand the request
 * on intact.
 */

vi.mock("../db/index.js", () => ({ db: {} }));
vi.mock("../db/schema.js", () => ({ invitation: {}, member: {}, organization: {}, user: {} }));
vi.mock("../src/auth/index.js", () => ({ auth: { api: {} } }));
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "user-1", email: "user@example.com", name: "User" };
    req.organizationId = "org-1";
    next();
  },
}));

/** What Better Auth would have received, had the guard let the request past. */
const downstream: { body: unknown }[] = [];

async function startServer() {
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  // Stands in for toNodeHandler(auth): the same getRequest call, so a body the
  // guard has already parsed has to survive the hand-off or this reads null.
  app.use("/api/auth", async (req, res) => {
    const request = getRequest({ base: "http://127.0.0.1", request: req });
    const body = await request.json().catch(() => null);
    downstream.push({ body });
    res.status(200).json({ reached: true });
  });
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe.each(["/change-password", "/reset-password"])(
  "POST /api/auth%s password policy",
  (path) => {
    let server: Server | undefined;
    let port = 0;

    async function post(body: unknown) {
      return fetch(`http://127.0.0.1:${port}/api/auth${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    }

    beforeEach(async () => {
      vi.resetModules();
      downstream.length = 0;
      ({ server, port } = await startServer());
    });

    afterEach(async () => {
      if (server) {
        await new Promise<void>((resolve) => server!.close(() => resolve()));
        server = undefined;
      }
    });

    // "alllowercase1" is 13 characters and passes Better Auth's own minimum.
    it.each([
      ["alllowercase1", "no uppercase letter"],
      ["ALLUPPERCASE1", "no lowercase letter"],
      ["NoDigitsHere", "no number"],
      ["Sh0rtPwd", "fewer than ten characters"],
      ["", "empty"],
    ])("refuses %j (%s) before Better Auth sees it", async (newPassword) => {
      const response = await post({ currentPassword: "Old-Password-1", newPassword });

      expect(response.status).toBe(400);
      expect(downstream).toHaveLength(0);
      const body = (await response.json()) as { message?: string };
      expect(body.message).toBeTruthy();
    });

    it("refuses a body with no new password at all", async () => {
      const response = await post({ currentPassword: "Old-Password-1" });

      expect(response.status).toBe(400);
      expect(downstream).toHaveLength(0);
    });

    it("names the broken rule in the refusal", async () => {
      const short = await post({ currentPassword: "Old-Password-1", newPassword: "Sh0rtPwd" });
      const classes = await post({ currentPassword: "Old-Password-1", newPassword: "alllowercase1" });

      expect((await short.json()).message).toMatch(/10 characters/);
      expect((await classes.json()).message).toMatch(/uppercase/);
    });

    it("passes a compliant password on with the body intact", async () => {
      const response = await post({
        currentPassword: "Old-Password-1",
        newPassword: "Str0ngPassword",
        revokeOtherSessions: true,
      });

      expect(response.status).toBe(200);
      // The whole body has to arrive, not just the field the guard read: Better
      // Auth needs currentPassword to authorise the change at all.
      expect(downstream).toEqual([
        {
          body: {
            currentPassword: "Old-Password-1",
            newPassword: "Str0ngPassword",
            revokeOtherSessions: true,
          },
        },
      ]);
    });
  },
);

describe("POST /api/auth/change-password session revocation", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    downstream.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  // Better Auth only ends the other sessions when the body asks for it, and the
  // SPA never did: a stolen cookie outlived the victim's password change.
  it.each([
    ["omitted", {}],
    ["false", { revokeOtherSessions: false }],
  ])("forces revokeOtherSessions when the client sent it %s", async (_label, extra) => {
    const response = await fetch(new URL(`http://127.0.0.1:${port}/api/auth/change-password`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: "Old-Password-1", newPassword: "Str0ngPassword", ...extra }),
    });

    expect(response.status).toBe(200);
    expect(downstream).toEqual([
      {
        body: {
          currentPassword: "Old-Password-1",
          newPassword: "Str0ngPassword",
          revokeOtherSessions: true,
        },
      },
    ]);
  });
});

describe("the rest of the Better Auth surface", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    downstream.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("leaves sign-in untouched, body and all", async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "user@example.com", password: "whatever" }),
    });

    expect(response.status).toBe(200);
    expect(downstream).toEqual([
      { body: { email: "user@example.com", password: "whatever" } },
    ]);
  });
});
