// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Better Auth's set-active plugin clears the session's active organisation
 * before it checks membership. A rejected switch therefore used to leave a
 * member with no organisation at all. The Express route in authRouter must
 * refuse a non-member before the plugin ever sees the request.
 */

const selectRows: unknown[][] = [];
const membershipLookups: string[][] = [];
let reached = 0;

function chain() {
  const c = {
    from: () => c,
    where: () => c,
    limit: async () => selectRows.shift() ?? [],
  };
  return c;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { select: () => chain() }
}));
vi.mock("../db/schema.js", () => ({
  invitation: {},
  member: { id: "id", userId: "user_id", organizationId: "organization_id" },
  organization: { id: "id", slug: "slug" },
  user: {},
}));
vi.mock("../src/auth/index.js", () => ({ auth: { api: {} } }));
vi.mock("../lib/auth-middleware.js", () => ({
  membershipOf: async (...args: string[]) => {
    membershipLookups.push(args);
    return selectRows.shift()?.[0];
  },
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "user-1";
    next();
  },
}));

async function startServer() {
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  app.use("/api/auth", (req, res) => {
    reached += 1;
    res.status(200).json({ reached: req.body });
  });
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("POST /api/auth/organization/set-active", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectRows.length = 0;
    membershipLookups.length = 0;
    reached = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  function post(body: unknown) {
    return fetch(new URL(`http://127.0.0.1:${port}/api/auth/organization/set-active`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("refuses a non-member without calling Better Auth", async () => {
    selectRows.push([]);
    const response = await post({ organizationId: "foreign-org" });

    expect(response.status).toBe(403);
    expect(reached).toBe(0);
  });

  it("passes a member on to Better Auth with the body intact", async () => {
    selectRows.push([{ id: "membership-1" }]);
    const response = await post({ organizationId: "org-1" });

    expect(response.status).toBe(200);
    expect(reached).toBe(1);
    expect((await response.json()).reached).toEqual({ organizationId: "org-1" });
  });

  it("resolves organizationSlug before checking membership", async () => {
    selectRows.push([{ id: "org-by-slug" }]);
    selectRows.push([{ id: "membership-1" }]);

    const response = await post({ organizationSlug: "acme" });

    expect(response.status).toBe(200);
    expect(membershipLookups).toEqual([["user-1", "org-by-slug"]]);
  });

  it("answers an unknown slug exactly like an organisation the caller is not in", async () => {
    selectRows.push([]);
    const unknown = await post({ organizationSlug: "nobody" });
    selectRows.push([{ id: "foreign-org" }], []);
    const foreign = await post({ organizationSlug: "acme" });

    expect(unknown.status).toBe(403);
    expect(foreign.status).toBe(403);
    expect(await unknown.json()).toEqual(await foreign.json());
    expect(reached).toBe(0);
  });

  it("refuses a body with neither an id nor a slug", async () => {
    const response = await post({});

    expect(response.status).toBe(400);
    expect(reached).toBe(0);
    expect(selectRows).toHaveLength(0);
  });
});
