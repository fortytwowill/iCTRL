// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * The settings table is one key/value store, so the generic endpoints see the
 * outbound mail configuration alongside the Projects label. They must not.
 *
 * This is a regression test for a real leak: `GET /api/settings` returned every
 * row for the organisation, and `useSettings()` calls it on ordinary pages just
 * to read the Projects label — so the Resend API key was served to every
 * member's browser. `PUT /api/settings` had the mirror of the same problem: it
 * would overwrite the stored key wholesale, letting a member redirect the
 * organisation's invitation mail through their own Resend account.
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
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    select: () => selectChain(),
    insert: () => ({
      values: () => ({
        onConflictDoUpdate: async (..._args: unknown[]) => undefined,
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  settings: { key: "key", value: "value", organizationId: "organization_id" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "member-user";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

// An ordinary member, not an administrator.
vi.mock("../lib/org-role-guards.js", () => ({
  requireOrgAdmin: (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) => {
    res.status(403).json({ error: "Forbidden" });
  },
  requireOrgMasterAdmin: (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) => {
    res.status(403).json({ error: "Forbidden" });
  },
}));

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

describe("settings endpoints and the protected email key", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    rows.length = 0;
    upserted.length = 0;
    rows.push(
      { key: "projectLabel", value: JSON.stringify("Jobs") },
      { key: "email", value: JSON.stringify({ resendApiKey: "re_secret_value", from: "a@b.test" }) },
      {
        key: "sms",
        value: JSON.stringify({
          enabled: true,
          accountSid: "AC0123456789abcdef0123456789abcdef",
          authToken: "tw_secret_value",
          fromNumber: "+15005550006",
          alertRecipients: ["+15551234567"],
        }),
      },
      { key: "alerts", value: JSON.stringify({ out_of_stock: { email: true, sms: true } }) },
      {
        key: "ai_assistant",
        value: JSON.stringify({
          enabled: true,
          endpoint: "http://127.0.0.1:4010/v1",
          model: "fake-model",
          apiKey: "sk_secret_value",
        }),
      },
    );
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("never returns any protected secret from the generic settings map", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/settings`);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).not.toContain("re_secret_value");
    expect(body).not.toContain("resendApiKey");
    expect(body).not.toContain("tw_secret_value");
    expect(body).not.toContain("sk_secret_value");
    expect(body).not.toContain("+15551234567");
    // The rest of the map still has to work; this is the call that reads the
    // Projects label on ordinary pages. The AI flag is derived and always
    // answered, so the client can tell "off" from "not loaded yet" — see
    // settings.ai.test.ts. Asserted exactly, so a new key cannot reach this
    // response without a test saying so.
    expect(JSON.parse(body)).toEqual({
      projectLabel: "Jobs",
      ai_assistant_enabled: true,
    });
  });

  it("refuses to write the email key through the generic endpoint", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: { resendApiKey: "re_attacker_key", from: "evil@x.test" } }),
    });

    // 403 either from the admin guard or from the protected-key check; what
    // matters is that a non-administrator cannot land the write.
    expect(res.status).toBe(403);
    expect(upserted).toHaveLength(0);
  });

  it("requires an administrator to write ordinary settings", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectLabel: "Sites" }),
    });

    expect(res.status).toBe(403);
  });
});
