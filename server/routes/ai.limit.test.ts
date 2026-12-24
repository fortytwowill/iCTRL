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
const snapshots = vi.fn(async () => ({
  itemRows: [],
  total: 0,
  movements: [],
  outstanding: [],
  projectRows: [],
}));
const providerCalls = vi.fn();

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: { transaction: () => snapshots() }
}));
vi.mock("../lib/abc-thresholds.js", () => ({ readAbcThresholds: async () => ({ A: 20, B: 30, C: 40 }) }));
vi.mock("../lib/ai-provider.js", async (importOriginal) => ({
  ...(await importOriginal<typeof AiProvider>()),
  readAiConfig: async () => ({ enabled: true, endpoint: "http://provider.test", model: "m", apiKey: "k" }),
  streamChatCompletion: async function* () {
    providerCalls();
    await held;
    yield "answer";
  },
}));
vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown> & { get: (h: string) => string }, _res: unknown, next: () => void) => {
    req.userId = req.get("x-user");
    req.organizationId = req.get("x-org");
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

describe("POST /api/ai/chat limits", () => {
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules(); // the counts live in the module
    held = null;
    snapshots.mockClear();
    providerCalls.mockClear();
    const { default: aiRouter } = await import("./ai.js");
    const app = express();
    app.use(express.json());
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
    expect(snapshots).toHaveBeenCalledTimes(10);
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
    snapshots.mockRejectedValueOnce(new Error("db down")).mockRejectedValueOnce(new Error("db down"));
    expect((await ask()).status).toBe(500);
    expect((await ask()).status).toBe(500);

    expect((await ask()).status).toBe(200);
  });
});
