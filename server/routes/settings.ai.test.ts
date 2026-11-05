// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * The Puter AI integration is described as optional in three places: the
 * Settings switch, the Privacy page, and PUTER_AI_ENABLED in
 * docs/reference/environment-variables.md. None of the three was true. The
 * switch was a literal `checked={true}` with an empty handler, the variable
 * was read by nothing, and index.html loaded the third-party script into the
 * application origin on every route of every deployment.
 *
 * These are the server-side halves of the fix: the deployment gate is
 * reported, never stored, and never writable; and an organisation cannot
 * switch the integration on in a deployment that forbids it.
 */

const rows: { key: string; value: string }[] = [];
const upserted: [string, unknown][] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    where: async () => rows,
    then: (resolve: (v: unknown) => void) => resolve(rows),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  db: {
    select: () => selectChain(),
    insert: () => ({
      values: (value: Record<string, unknown>) => ({
        onConflictDoUpdate: async () => {
          upserted.push([String(value.key), value.value]);
        },
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  settings: { key: "key", value: "value", organizationId: "organization_id" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "admin-user";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// An administrator, so the PUT guard under test is the AI rule and not the
// role check.
vi.mock("./users.js", () => ({
  requireOrgAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  ASSIGNABLE_ORG_ROLES: ["admin", "user", "read_only"],
  routeParam: (v: unknown) => String(v),
}));

async function startServer() {
  const { default: settingsRouter } = await import("./settings.js");
  const app = express();
  app.use(express.json());
  app.use("/api/settings", settingsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("the AI assistant gates", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(() => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    delete process.env.PUTER_AI_ENABLED;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
    delete process.env.PUTER_AI_ENABLED;
  });

  async function get() {
    ({ server, port } = await startServer());
    const response = await fetch(`http://127.0.0.1:${port}/api/settings`);
    return { status: response.status, body: await response.json() };
  }

  async function put(body: unknown) {
    ({ server, port } = await startServer());
    const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  it("reports the integration unavailable when PUTER_AI_ENABLED is unset", async () => {
    const { body } = await get();
    expect(body.ai_assistant_available).toBe(false);
  });

  it("reports it available only for the exact string 'true'", async () => {
    process.env.PUTER_AI_ENABLED = "1";
    expect((await get()).body.ai_assistant_available).toBe(false);
  });

  it("reports it available when the deployment enables it", async () => {
    process.env.PUTER_AI_ENABLED = "true";
    expect((await get()).body.ai_assistant_available).toBe(true);
  });

  it("answers the organisation switch as false when no row exists", async () => {
    // Absent must not read as undefined on the client, where it would be
    // indistinguishable from "still loading" and could render the feature.
    const { body } = await get();
    expect(body.ai_assistant_enabled).toBe(false);
  });

  it("does not let a stored row masquerade as the deployment's answer", async () => {
    rows.push({ key: "ai_assistant_available", value: "true" });
    const { body } = await get();
    expect(body.ai_assistant_available).toBe(false);
  });

  it("refuses a write to the deployment gate", async () => {
    const { status } = await put({ ai_assistant_available: true });
    expect(status).toBe(403);
    expect(upserted).toEqual([]);
  });

  it("refuses to enable the integration when the deployment forbids it", async () => {
    const { status } = await put({ ai_assistant_enabled: true });
    expect(status).toBe(403);
    expect(upserted).toEqual([]);
  });

  it("refuses a non-boolean, which would be truthy in the client", async () => {
    process.env.PUTER_AI_ENABLED = "true";
    const { status } = await put({ ai_assistant_enabled: "yes" });
    expect(status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("stores the organisation's choice when the deployment allows it", async () => {
    process.env.PUTER_AI_ENABLED = "true";
    const { status } = await put({ ai_assistant_enabled: true });
    expect(status).toBe(200);
    expect(upserted).toEqual([["ai_assistant_enabled", "true"]]);
  });

  it("always allows switching off, whatever the deployment says", async () => {
    const { status } = await put({ ai_assistant_enabled: false });
    expect(status).toBe(200);
    expect(upserted).toEqual([["ai_assistant_enabled", "false"]]);
  });
});
