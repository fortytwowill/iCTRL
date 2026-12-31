// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type * as AiProvider from "../lib/ai-provider.js";

/**
 * Any member may ask the assistant, and each answer reads the inventory and spends the
 * organisation's provider key, so both are limited per member and per organisation.
 */

/** Answers wait here while a test holds them open. */
let held: Promise<void> | null = null;
const orgLookups = vi.fn();
const providerCalls = vi.fn();
const providerState = vi.hoisted(() => ({ failures: 0 }));

vi.mock("../db/index.js", () => {
  const db = {
    select: () => {
      orgLookups();
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: () => chain,
        limit: () => chain,
        then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
          Promise.resolve([{ name: "Organization" }]).then(resolve, reject),
      };
      return chain;
    },
  };
  return { db, accountDb: db };
});
vi.mock("../lib/ai-tools.js", () => ({
  assistantTools: () => [
    { type: "function", function: { name: "find_items", description: "Find", parameters: { type: "object" } } },
  ],
  runTool: async () => ({ result: { total: 0, records: [] } }),
}));
vi.mock("../lib/abc-thresholds.js", () => ({ readAbcThresholds: async () => ({ A: 20, B: 30, C: 40 }) }));
vi.mock("../lib/ai-provider.js", async (importOriginal) => ({
  ...(await importOriginal<typeof AiProvider>()),
  readAiConfig: async () => ({ enabled: true, endpoint: "http://provider.test", model: "m", apiKey: "k" }),
  streamChatStep: async function* () {
    providerCalls();
    await held;
    if (providerState.failures > 0) {
      providerState.failures -= 1;
      throw new Error("provider down");
    }
    yield { type: "delta", text: "answer" };
    return { text: "answer", calls: [] };
  },
}));
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown> & { get: (h: string) => string }, _res: unknown, next: () => void) => {
    req.userId = req.get("x-user");
    req.organizationId = req.get("x-org");
    req.user = { id: req.userId, email: "u@example.test", name: "User", emailVerified: true };
    next();
  },
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = "user";
    next();
  },
}));

describe("POST /api/ai/chat limits", () => {
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules(); // the counts live in the module
    held = null;
    providerState.failures = 0;
    orgLookups.mockClear();
    providerCalls.mockClear();
    const { default: aiRouter } = await import("./ai.js");
    const app = express();
    app.use("/api/ai", aiRouter);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    vi.useRealTimers();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function ask(user = "u1", org = "o1") {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-user": user, "x-org": org },
      body: JSON.stringify({ messages: [{ role: "user", content: "stock?" }] }),
    });
    const text = await response.text();
    return { status: response.status, retryAfter: response.headers.get("retry-after"), text };
  }

  it("allows a member ten questions a minute, then refuses before reading anything", async () => {
    for (let i = 0; i < 10; i++) expect((await ask()).status).toBe(200);

    const refused = await ask();

    expect(refused.status).toBe(429);
    expect(Number(refused.retryAfter)).toBeGreaterThan(0);
    expect(refused.text).toContain("Try again");
    expect(providerCalls).toHaveBeenCalledTimes(10);
    // Another member of the same organisation is not held back.
    expect((await ask("u2")).status).toBe(200);
  });

  it("lets the member ask again once the minute has passed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let i = 0; i < 10; i++) await ask();
    expect((await ask()).status).toBe(429);

    vi.setSystemTime(Date.now() + 61_000);

    expect((await ask()).status).toBe(200);
  });

  it("caps an organisation at sixty a minute however many members ask", async () => {
    for (let i = 0; i < 60; i++) expect((await ask(`u${i % 7}`)).status).toBe(200);

    expect((await ask("newcomer")).status).toBe(429);
    expect((await ask("newcomer", "o2")).status).toBe(200);
  });

  it.each([
    ["a member", 2, () => "u1"],
    ["an organisation", 6, (i: number) => `u${i}`],
  ])("limits how many answers %s can have running", async (_who, atOnce, user) => {
    let finish = () => {};
    held = new Promise<void>((resolve) => (finish = resolve));
    const running = Array.from({ length: atOnce }, (_, i) => ask(user(i)));
    await vi.waitFor(() => expect(providerCalls).toHaveBeenCalledTimes(atOnce));

    expect((await ask(user(atOnce))).status).toBe(429);

    finish();
    for (const answer of await Promise.all(running)) expect(answer.status).toBe(200);
    expect((await ask(user(atOnce))).status).toBe(200);
  });

  it("frees the slot when answering fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    providerState.failures = 2;
    expect((await ask()).status).toBe(502);
    expect((await ask()).status).toBe(502);

    expect((await ask()).status).toBe(200);
  });
});
