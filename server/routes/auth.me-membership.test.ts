// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * `GET /api/auth/me` named the organisation a removed member had been removed
 * from.
 *
 * Removing someone deletes their `member` row, but their live session keeps its
 * `activeOrganizationId`, and this route read the organisation straight from
 * that id. The shell therefore rendered the old organisation's header while
 * every page beneath it answered 403 from `requireOrg`, which now verifies the
 * membership (server/lib/auth-middleware.ts). No data was exposed — only the
 * name the user already knew — but there was no way to tell from the UI that
 * anything had happened.
 *
 * The membership is what makes an active organisation real, so without one
 * there is no organisation to report, and the client's org-less state
 * (`currentOrg` null in src/contexts/AuthContext.tsx) is the honest one.
 */

/** Rows the scripted `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => selectQueue.shift() ?? [],
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { select: () => selectChain() },
}));

vi.mock("../db/schema.js", () => ({
  invitation: {},
  member: { id: "id", organizationId: "organization_id", userId: "user_id", role: "role" },
  organization: { id: "id", name: "name" },
  user: {
    id: "id",
    name: "name",
    email: "email",
    image: "image",
    role: "role",
    labelFormat: "label_format",
  },
}));

vi.mock("../src/auth/index.js", () => ({ auth: { api: {} } }));

vi.mock("../lib/auth-middleware.js", () => ({
  membershipOf: async () => selectQueue.shift()?.[0],
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.user = { id: "user-1", email: "user@example.com", name: "User" };
    req.userId = "user-1";
    // The id the deleted membership left behind in the session.
    req.organizationId = "org-1";
    next();
  },
}));

const PROFILE_ROW = [
  {
    id: "user-1",
    name: "User",
    email: "user@example.com",
    image: null,
    role: "user",
    label_format: null,
  },
];

const ORG_ROW = [{ id: "org-1", name: "Former Employer Ltd" }];

async function startServer() {
  const { default: authRouter } = await import("./auth.js");
  const app = express();
  app.use("/api/auth", authRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

type MeResponse = {
  user: { id: string } | null;
  organization: { id: string; name: string } | null;
  membership: { role: string } | null;
};

describe("GET /api/auth/me after a removal", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function me() {
    return fetch(`http://127.0.0.1:${port}/api/auth/me`);
  }

  it("reports no organisation when the membership is gone", async () => {
    // profile, organisation (the session's stale id still resolves), membership
    selectQueue.push(PROFILE_ROW, ORG_ROW, []);

    const response = await me();
    const body = (await response.json()) as MeResponse;

    expect(response.status).toBe(200);
    expect(body.organization).toBeNull();
    expect(body.membership).toBeNull();
    // The user is still signed in; only their place in the organisation is gone.
    expect(body.user).toMatchObject({ id: "user-1" });
  });

  it("reports the organisation while the membership stands", async () => {
    selectQueue.push(PROFILE_ROW, ORG_ROW, [{ id: "member-1", role: "admin" }]);

    const body = (await (await me()).json()) as MeResponse;

    expect(body.organization).toMatchObject({ id: "org-1", name: "Former Employer Ltd" });
    expect(body.membership).toEqual({
      id: "member-1",
      organization_id: "org-1",
      user_id: "user-1",
      role: "admin",
    });
  });
});
