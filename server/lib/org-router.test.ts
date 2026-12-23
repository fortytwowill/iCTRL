// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Every handler on an org-scoped router is guarded without naming a guard: a
 * read needs a signed-in organisation member, anything else also needs write
 * access. These tests pin that for a route that declares no guards of its own,
 * which is the case a forgotten guard used to produce.
 */

const calls: string[] = [];
let writeAllowed = true;

vi.mock("./auth-middleware.js", () => ({
  requireAuth: (_req: unknown, _res: unknown, next: () => void) => {
    calls.push("auth");
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => {
    calls.push("org");
    next();
  },
}));

vi.mock("./org-write-guard.js", () => ({
  requireOrgWrite: (
    _req: unknown,
    res: { status: (n: number) => { json: (b: unknown) => void } },
    next: () => void,
  ) => {
    calls.push("write");
    if (!writeAllowed) {
      res.status(403).json({ error: "read only" });
      return;
    }
    next();
  },
}));

let server: Server;
let port: number;

beforeEach(async () => {
  calls.length = 0;
  writeAllowed = true;
  const { orgRouter } = await import("./org-router.js");
  const router = orgRouter();
  router.get("/thing", (_req, res) => {
    calls.push("handler");
    res.json({ ok: true });
  });
  for (const method of ["post", "patch", "delete"] as const) {
    router[method]("/thing", (_req, res) => {
      calls.push("handler");
      res.json({ ok: true });
    });
  }
  const app = express();
  app.use("/api/things", router);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  port = (server.address() as AddressInfo).port;
});

afterEach(() => {
  server.close();
});

const call = (method: string) => fetch(`http://127.0.0.1:${port}/api/things/thing`, { method });

describe("orgRouter", () => {
  it("lets a read through after sign-in and organisation checks only", async () => {
    const res = await call("GET");
    expect(res.status).toBe(200);
    expect(calls).toEqual(["auth", "org", "handler"]);
  });

  it.each(["POST", "PATCH", "DELETE"])("also requires write access for %s", async (method) => {
    const res = await call(method);
    expect(res.status).toBe(200);
    expect(calls).toEqual(["auth", "org", "write", "handler"]);
  });

  it("never reaches the handler when write access is refused", async () => {
    writeAllowed = false;
    const res = await call("POST");
    expect(res.status).toBe(403);
    expect(calls).toEqual(["auth", "org", "write"]);
  });
});
