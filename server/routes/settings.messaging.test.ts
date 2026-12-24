// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Twilio SMS settings, the alert grid and the alert email recipient. As with
 * email, the secret (the Auth Token) never travels back to the browser.
 */

const rows: { key: string; value: string }[] = [];
const upserted: [string, unknown][] = [];

/** Addresses the members lookup finds; it is the only query here with a join. */
const members: string[] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    innerJoin: () => ({ where: async () => members.map((email) => ({ email })) }),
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
  member: { userId: "user_id", organizationId: "organization_id" },
  user: { id: "id", email: "email" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "admin-user";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../lib/org-role-guards.js", () => ({
  requireOrgAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
  requireOrgMasterAdmin: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

const SMS = {
  enabled: true,
  accountSid: "AC0123456789abcdef0123456789abcdef",
  authToken: "tw_secret_value",
  fromNumber: "+15005550006",
  alertRecipients: ["+15551234567", "+15557654321"],
};

function store(key: string, value: unknown) {
  rows.length = 0;
  rows.push({ key, value: JSON.stringify(value) });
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

describe("SMS, alerts and alert email settings", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    delete process.env.SMTP_URL;
    delete process.env.RESEND_API_KEY;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  const url = (path: string) => `http://127.0.0.1:${port}/api/settings${path}`;
  const put = (path: string, body: unknown) =>
    fetch(url(path), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  it("never returns the Auth Token", async () => {
    store("sms", SMS);
    const text = await (await fetch(url("/sms"))).text();

    expect(JSON.parse(text)).toEqual({
      enabled: true,
      accountSid: SMS.accountSid,
      fromNumber: SMS.fromNumber,
      alertRecipients: SMS.alertRecipients,
      hasAuthToken: true,
    });
    expect(text).not.toContain("tw_secret_value");
  });

  describe("saving a provider key", () => {
    const cases: [string, string, string][] = [
      ["/email", "email", "resendApiKey"],
      ["/sms", "sms", "authToken"],
      ["/ai-assistant", "ai_assistant", "apiKey"],
    ];

    it.each(cases)("through %s never stores the typed text", async (path, key, field) => {
      vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));

      const response = await put(path, { [field]: "typed-secret" });

      expect(response.status).toBe(200);
      expect(await response.text()).not.toContain("typed-secret");
      expect(upserted[0][0]).toBe(key);
      expect(JSON.stringify(upserted[0][1])).not.toContain("typed-secret");
      expect(upserted[0][1]).toMatchObject({ [field]: expect.stringMatching(/^v1:/) });
    });

    it.each(cases)("through %s is refused while the server has no encryption key", async (path, key, field) => {
      vi.stubEnv("SETTINGS_ENCRYPTION_KEY", "");

      const response = await put(path, { [field]: "typed-secret" });

      expect(response.status).toBe(409);
      expect((await response.json()).error).toContain("SETTINGS_ENCRYPTION_KEY");
      expect(upserted).toEqual([]);

      // Clearing a key and saving other fields need no encryption.
      store(key, { [field]: "stored-before" });
      expect((await put(path, { [field]: "" })).status).toBe(200);
    });
  });

  it("keeps the stored token when authToken is omitted", async () => {
    store("sms", SMS);
    expect((await put("/sms", { alertRecipients: ["+15557654321"] })).status).toBe(200);
    expect(upserted[0]).toEqual(["sms", { ...SMS, alertRecipients: ["+15557654321"] }]);
  });

  it("stores de-duplicated recipient numbers", async () => {
    const response = await put("/sms", {
      alertRecipients: ["+15551230001", " +15551230001 ", "+15551230002"],
    });

    expect(response.status).toBe(200);
    expect(upserted[0][1]).toMatchObject({ alertRecipients: ["+15551230001", "+15551230002"] });
  });

  it.each([
    ["a bad SID", { accountSid: "ACnothex" }],
    ["a bad recipient number", { alertRecipients: ["+15551230001", "555-1234"] }],
    ["a bad From number", { fromNumber: "555-1234" }],
    ["a string instead of a list", { alertRecipients: "+15551230001" }],
    ["enabling an incomplete config", { enabled: true }],
  ])("refuses %s", async (_label, body) => {
    const response = await put("/sms", body);

    expect(response.status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("refuses to switch SMS on, or leave it on, without a recipient", async () => {
    store("sms", { ...SMS, enabled: false, alertRecipients: [] });
    expect((await put("/sms", { enabled: true })).status).toBe(400);

    store("sms", SMS);
    expect((await put("/sms", { alertRecipients: [] })).status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("refuses an unknown alert type", async () => {
    const response = await put("/alerts", { rules: { not_a_kind: { email: true, sms: true } } });

    expect(response.status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("stores the full normalised rules map", async () => {
    const response = await put("/alerts", { rules: { out_of_stock: { email: true, sms: false } } });

    expect(response.status).toBe(200);
    const [key, rules] = upserted[0] as [string, Record<string, unknown>];
    expect(key).toBe("alerts");
    expect(Object.keys(rules)).toHaveLength(9);
    expect(rules.out_of_stock).toEqual({ email: true, sms: false });
    expect(rules.low_stock).toEqual({ email: false, sms: false });
  });

  it("reports smsReady only for an enabled, complete config with a recipient", async () => {
    store("sms", SMS);
    expect((await (await fetch(url("/alerts"))).json()).smsReady).toBe(true);

    store("sms", { ...SMS, enabled: false });
    expect((await (await fetch(url("/alerts"))).json()).smsReady).toBe(false);

    store("sms", { ...SMS, alertRecipients: [] });
    expect((await (await fetch(url("/alerts"))).json()).smsReady).toBe(false);
  });

  it("reports emailReady only when switched on, with a recipient and a transport", async () => {
    vi.stubEnv("SMTP_URL", "smtp://127.0.0.1:1025");
    const ready = async () => (await (await fetch(url("/alerts"))).json()).emailReady;

    store("email", { enabled: true, alertRecipients: [] });
    expect(await ready()).toBe(false);

    store("email", { enabled: false, alertRecipients: ["ops@example.test"] });
    expect(await ready()).toBe(false);

    // Without a key of its own the organisation can mail its members only.
    store("email", { enabled: true, alertRecipients: ["ops@example.test"] });
    expect(await ready()).toBe(false);
    members.push("ops@example.test");
    expect(await ready()).toBe(true);
    members.length = 0;

    store("email", { enabled: true, resendApiKey: "re_own", alertRecipients: ["ops@example.test"] });
    expect(await ready()).toBe(true);
  });

  it("stores trimmed, de-duplicated alert email recipients", async () => {
    const response = await put("/email", {
      alertRecipients: [" ops@example.test ", "OPS@example.test", "dev@example.test"],
    });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([["email", { alertRecipients: ["ops@example.test", "dev@example.test"] }]]);
    expect(await response.json()).toMatchObject({
      enabled: false,
      alertRecipients: ["ops@example.test", "dev@example.test"],
    });
  });

  it.each([
    ["a malformed address", { alertRecipients: ["ops@example.test", "nope"] }],
    ["a string instead of a list", { alertRecipients: "ops@example.test" }],
    ["turning email alerts on with no recipient", { enabled: true }],
    [
      "more recipients than the cap",
      { alertRecipients: Array.from({ length: 21 }, (_, i) => `u${i}@example.test`) },
    ],
  ])("refuses %s", async (_label, body) => {
    expect((await put("/email", body)).status).toBe(400);
    expect(upserted).toEqual([]);
  });

  it("refuses to remove the last recipient while email alerts are on", async () => {
    store("email", { enabled: true, alertRecipients: ["ops@example.test"] });

    expect((await put("/email", { alertRecipients: [] })).status).toBe(400);
    expect(upserted).toEqual([]);

    // Switching off first, in the same save, is allowed.
    expect((await put("/email", { enabled: false, alertRecipients: [] })).status).toBe(200);
  });

  it("lets email alerts be switched on once a recipient exists, keeping the Resend key", async () => {
    store("email", { resendApiKey: "re_k", alertRecipients: ["ops@example.test"] });

    const response = await put("/email", { enabled: true });

    expect(response.status).toBe(200);
    expect(upserted).toEqual([
      ["email", { resendApiKey: "re_k", enabled: true, alertRecipients: ["ops@example.test"] }],
    ]);
  });
});
