// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Two settings endpoints stored whatever they were handed.
 *
 *  - `POST /api/settings/abc-thresholds` coerced the three numbers and applied
 *    no bound and no ordering rule, so `A=500, B=-20, C=0` answered 200, and so
 *    did `A=90, B=50, C=5` — which inverts the classes, since the thresholds are
 *    the percentage of optimal inventory at which an item counts as low and
 *    a higher percentage flags sooner. Every A-class item then read as low below
 *    90% of optimal.
 *  - `PUT /api/settings/email` stored `this is not an address <<>>` verbatim, so
 *    outbound mail only failed later, the next time a sign-in link was sent.
 *
 * The caller here is an administrator; settings.protected.test.ts covers the
 * admin guard and the fact that the Resend key never leaves the server.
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
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = "master_admin";
    next();
  },
}));

const DEFAULTS = { A: 10, B: 15, C: 20 };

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

describe("ABC thresholds", () => {
  let server: Server | undefined;
  let port = 0;

  async function save(body: unknown) {
    return fetch(`http://127.0.0.1:${port}/api/settings/abc-thresholds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it.each([
    ["out of range on every field", { A: 500, B: -20, C: 0 }],
    ["above 100%", { A: 10, B: 15, C: 101 }],
    ["below 1%", { A: 0, B: 15, C: 20 }],
    ["not a number at all", { A: "lots", B: 15, C: 20 }],
    ["missing a class", { A: 10, B: 15 }],
  ])("refuses thresholds %s", async (_label, body) => {
    const response = await save({ ...body, organizationId: "org-1" });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
  });

  it("refuses an inverted ordering and says which rule broke", async () => {
    const response = await save({ A: 90, B: 50, C: 5, organizationId: "org-1" });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
    const body = (await response.json()) as { error?: string };
    expect(body.error).toMatch(/A/);
    expect(body.error).toMatch(/B/);
  });

  it("refuses B above C as well", async () => {
    const response = await save({ A: 10, B: 40, C: 20, organizationId: "org-1" });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
  });

  it("accepts the shipped defaults", async () => {
    const response = await save({ ...DEFAULTS, organizationId: "org-1" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["abcThresholds", DEFAULTS]]);
  });

  it("accepts three equal percentages as one deliberate policy", async () => {
    const response = await save({ A: 12, B: 12, C: 12, organizationId: "org-1" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["abcThresholds", { A: 12, B: 12, C: 12 }]]);
  });

  it("stores numbers even when the client sends strings", async () => {
    const response = await save({ A: "10", B: "15", C: "20", organizationId: "org-1" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["abcThresholds", DEFAULTS]]);
  });

  it("reads a row stored before the rule existed back as the defaults", async () => {
    // Such rows exist: the endpoint used to accept them.
    rows.push({ key: "abcThresholds", value: JSON.stringify({ A: 500, B: -20, C: 0 }) });

    const response = await fetch(`http://127.0.0.1:${port}/api/settings/abc-thresholds`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(DEFAULTS);
  });
});

describe("PUT /api/settings/email", () => {
  let server: Server | undefined;
  let port = 0;

  async function put(body: unknown) {
    return fetch(`http://127.0.0.1:${port}/api/settings/email`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it.each([
    "this is not an address <<>>",
    "no-reply",
    "iCTRL <no-reply@>",
    "<a@b.test> trailing",
    "a@b.test, c@d.test",
  ])("refuses the From address %j", async (from) => {
    const response = await put({ from });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
  });

  it.each(["no-reply@example.test", "iCTRL <no-reply@example.test>", "  no-reply@example.test  "])(
    "accepts the From address %j",
    async (from) => {
      const response = await put({ from });

      expect(response.status).toBe(200);
      expect(upserted).toHaveLength(1);
      expect(upserted[0][1]).toEqual({ from: from.trim() });
    },
  );

  it("still lets an empty From clear the stored one", async () => {
    rows.push({ key: "email", value: JSON.stringify({ resendApiKey: "re_k", from: "a@b.test" }) });

    const response = await put({ from: "" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["email", { resendApiKey: "re_k", from: "" }]]);
    // Still never echoed back to the browser.
    expect(await response.json()).toEqual({
      hasResendApiKey: true,
      from: "",
      enabled: false,
      alertRecipients: [],
    });
  });

  it("still keeps the stored key when only the From address is saved", async () => {
    rows.push({ key: "email", value: JSON.stringify({ resendApiKey: "re_k" }) });

    const response = await put({ from: "iCTRL <no-reply@example.test>" });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["email", { resendApiKey: "re_k", from: "iCTRL <no-reply@example.test>" }]]);
  });

  it.each(["iCTRL\r\nBcc: x@evil.test <a@b.test>", "iCTRL\n<a@b.test>", "iCTRL\u2028 <a@b.test>"])(
    "refuses a From with a line break: %j",
    async (from) => {
      const response = await put({ from });

      expect(response.status).toBe(400);
      expect(upserted).toEqual([]);
    },
  );
});

describe("generic PUT /api/settings", () => {
  let server: Server | undefined;
  let port = 0;

  async function put(body: unknown) {
    return fetch(new URL("/api/settings", `http://127.0.0.1:${port}`), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("applies the dedicated ABC validation to the generic map", async () => {
    const response = await put({ abcThresholds: { A: 90, B: 50, C: 5 } });
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/A/);
    expect(upserted).toHaveLength(0);
  });

  it("stores validated thresholds instead of the caller's raw value", async () => {
    const response = await put({
      abcThresholds: { A: "10", B: "15", C: "20" },
      projectLabel: "Jobs",
    });

    expect(response.status).toBe(200);
    expect(Object.fromEntries(upserted)).toEqual({
      abcThresholds: { A: 10, B: 15, C: 20 },
      projectLabel: "Jobs",
    });
    expect(await response.json()).toEqual({
      abcThresholds: { A: 10, B: 15, C: 20 },
      projectLabel: "Jobs",
    });
  });

  it.each([["a number", 5], ["an object", { a: 1 }], ["null", null], ["201 characters", "x".repeat(201)]])(
    "refuses %s as the project label",
    async (_label, projectLabel) => {
      const response = await put({ projectLabel });

      expect(response.status).toBe(400);
      expect(((await response.json()) as { error: string }).error).toMatch(/^projectLabel: /);
      expect(upserted).toHaveLength(0);
    },
  );

  it.each(["Email", "SMS", "AI_Assistant"])("refuses the protected key %j", async (key) => {
    const response = await put({ [key]: { resendApiKey: "re_attacker_key" } });

    expect(response.status).toBe(403);
    expect(upserted).toHaveLength(0);
  });

  it("refuses a case variant of the derived AI flag", async () => {
    const response = await put({ AI_ASSISTANT_ENABLED: false });

    expect(response.status).toBe(403);
    expect(upserted).toHaveLength(0);
  });

  it("refuses to store a __proto__ key", async () => {
    const response = await fetch(new URL("/api/settings", `http://127.0.0.1:${port}`), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: '{"__proto__":{"polluted":true}}',
    });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
  });

  it("hides case-variant protected rows and a stored __proto__ row on GET", async () => {
    rows.push(
      { key: "projectLabel", value: JSON.stringify("Jobs") },
      { key: "Email", value: JSON.stringify({ resendApiKey: "re_case_secret" }) },
      { key: "__proto__", value: JSON.stringify({ polluted: true }) },
    );

    const response = await fetch(new URL("/api/settings", `http://127.0.0.1:${port}`));
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain("re_case_secret");
    expect(text).not.toContain("polluted");
    expect(JSON.parse(text)).toEqual({ projectLabel: "Jobs", ai_assistant_enabled: false });
  });
});

describe("PUT /api/settings keys", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  });

  it("refuses a key the app does not use", async () => {
    const response = await fetch(new URL("/api/settings", `http://127.0.0.1:${port}`), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectLabel: "Jobs", anything: "x" }),
    });

    expect(response.status).toBe(400);
    expect(upserted).toHaveLength(0);
  });
});
