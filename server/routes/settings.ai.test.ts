// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * The AI assistant is configured per organisation: endpoint, model, API key and
 * a switch. `ai_assistant_enabled` in GET /api/settings is derived from that
 * config (on AND complete), never stored, and the key never leaves the server.
 */

const rows: { key: string; value: string }[] = [];
const upserted: [string, unknown][] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => rows,
    then: (resolve: (v: unknown) => void) => resolve(rows),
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
      values: (v: { key: string; value: string }) => ({
        onConflictDoUpdate: async () => {
          upserted.push([v.key, JSON.parse(v.value)]);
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

// Master admin, so the rules under test are the AI ones and not the role check.
vi.mock("../lib/org-role-guards.js", () => ({
  requireOrgAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireOrgMasterAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const COMPLETE = {
  enabled: true,
  endpoint: "http://127.0.0.1:4010/v1",
  model: "fake-model",
  apiKey: "sk_secret_value",
};

function store(config: Record<string, unknown>) {
  rows.push({ key: "ai_assistant", value: JSON.stringify(config) });
}

async function startServer() {
  const { default: settingsRouter } = await import("./settings.js");
  const app = express();
  app.use(express.json());
  app.use("/api/settings", settingsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("the AI assistant settings", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  const url = (path: string) => `http://127.0.0.1:${port}/api/settings${path}`;
  const send = (path: string, method: string, body: unknown) =>
    fetch(url(path), {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("reports the assistant on only for an enabled, complete config", async () => {
    store(COMPLETE);
    const response = await fetch(url(""));
    const body = await response.text();

    expect(JSON.parse(body).ai_assistant_enabled).toBe(true);
    expect(body).not.toContain("sk_secret_value");
  });

  it("reports it off when enabled but keyless", async () => {
    store({ ...COMPLETE, apiKey: "" });
    expect((await (await fetch(url(""))).json()).ai_assistant_enabled).toBe(false);
  });

  it("reports it off when nothing is stored", async () => {
    expect((await (await fetch(url(""))).json()).ai_assistant_enabled).toBe(false);
  });

  it("never returns the stored key from GET /ai-assistant", async () => {
    store(COMPLETE);
    const response = await fetch(url("/ai-assistant"));
    const text = await response.text();

    expect(JSON.parse(text)).toEqual({
      enabled: true,
      endpoint: COMPLETE.endpoint,
      model: COMPLETE.model,
      hasApiKey: true,
    });
    expect(text).not.toContain("sk_secret_value");
  });

  it("refuses to enable an incomplete config", async () => {
    const response = await send("/ai-assistant", "PUT", { enabled: true, model: "m" });

    expect(response.status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("keeps the stored key when apiKey is omitted and clears it on an empty string", async () => {
    store({ ...COMPLETE, enabled: false });

    expect((await send("/ai-assistant", "PUT", { model: "m2" })).status).toBe(200);
    expect(upserted[0]).toEqual(["ai_assistant", { ...COMPLETE, enabled: false, model: "m2" }]);

    expect((await send("/ai-assistant", "PUT", { apiKey: "" })).status).toBe(200);
    expect(upserted[1][1]).toMatchObject({ apiKey: "" });
  });

  it("strips trailing slashes from the endpoint it stores", async () => {
    await send("/ai-assistant", "PUT", { endpoint: "https://api.example.test/v1///" });
    expect(upserted[0][1]).toMatchObject({ endpoint: "https://api.example.test/v1" });
  });

  describe("when a key is stored for one provider", () => {
    const STORED = { ...COMPLETE, endpoint: "https://one.example.test/v1" };
    beforeEach(() => {
      vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
      store(STORED);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it.each([
      ["another host", "https://two.example.test/v1"],
      ["another port", "https://one.example.test:8443/v1"],
    ])("asks for the key again to move to %s", async (_what, endpoint) => {
      const response = await send("/ai-assistant", "PUT", { endpoint });

      expect(response.status).toBe(400);
      expect((await response.json()).error).toContain("API key");
      expect(upserted).toEqual([]);
    });

    it("moves when the request brings a key", async () => {
      const body = { endpoint: "https://two.example.test/v1", apiKey: "two-key" };

      expect((await send("/ai-assistant", "PUT", body)).status).toBe(200);
      expect(upserted[0][1]).toMatchObject({ endpoint: body.endpoint });
      expect(JSON.stringify(upserted[0][1])).not.toContain(STORED.apiKey);
    });

    it("keeps the key for another path on the same server", async () => {
      expect((await send("/ai-assistant", "PUT", { endpoint: "https://one.example.test/v2" })).status).toBe(200);
      expect(upserted[0][1]).toMatchObject({ endpoint: "https://one.example.test/v2", apiKey: STORED.apiKey });
    });

    it("forgets the key when the endpoint is cleared", async () => {
      expect((await send("/ai-assistant", "PUT", { enabled: false, endpoint: "" })).status).toBe(200);
      expect(upserted[0][1]).toMatchObject({ endpoint: "", apiKey: "" });
    });
  });

  it.each(["ftp://x.test", "not a url", "https://user:pw@x.test/v1"])(
    "refuses the endpoint %j",
    async (endpoint) => {
      const response = await send("/ai-assistant", "PUT", { endpoint });

      expect(response.status).toBe(400);
      expect(upserted).toEqual([]);
    },
  );

  it("refuses to set the derived flag through the generic endpoint", async () => {
    const response = await send("", "PUT", { ai_assistant_enabled: true });

    expect(response.status).toBe(403);
    expect(upserted).toEqual([]);
  });

  it("refuses to write the stored config through the generic endpoint", async () => {
    const response = await send("", "PUT", { ai_assistant: COMPLETE });

    expect(response.status).toBe(403);
    expect(upserted).toEqual([]);
  });
});
