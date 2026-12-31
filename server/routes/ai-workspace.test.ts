// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type * as AiProvider from "../lib/ai-provider.js";
import type { ProviderMessage, ToolCall } from "../lib/ai-provider.js";

const state = vi.hoisted(() => ({
  rows: {} as Record<string, unknown[]>,
  inserted: [] as Record<string, unknown>[],
  txUpdates: [] as { table: string; values: Record<string, unknown> }[],
  refunds: [] as Record<string, unknown>[],
  scenario: "tools" as "tools" | "error" | "abort",
  requests: [] as ProviderMessage[][],
}));

vi.mock("../db/index.js", async () => {
  const { getTableName } = await import("drizzle-orm");
  const db = {
    select: () => {
      let table = "";
      const chain: Record<string, unknown> = {
        from: (source: unknown) => {
          table = getTableName(source as never);
          return chain;
        },
        leftJoin: () => chain,
        innerJoin: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: () => chain,
        then: (onFulfilled: (value: unknown) => void, onRejected: (error: unknown) => void) =>
          Promise.resolve()
            .then(() => state.rows[table] ?? [])
            .then(onFulfilled, onRejected),
      };
      return chain;
    },
    execute: async () => [{ organization_id: "org-1" }],
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: () => ({
          values: (values: Record<string, unknown> | Record<string, unknown>[]) => {
            state.inserted.push(...(Array.isArray(values) ? values : [values]));
            return Promise.resolve();
          },
        }),
        update: (table: unknown) => ({
          set: (values: Record<string, unknown>) => ({
            where: async () => {
              state.txUpdates.push({ table: getTableName(table as never), values });
            },
          }),
        }),
      };
      return run(tx);
    },
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: async () => {
          state.refunds.push(values);
        },
      }),
    }),
  };
  return { db, accountDb: db };
});

vi.mock("../lib/ai-tools.js", () => {
  const card = {
    kind: "item",
    id: "i1",
    code: "A-1",
    title: "Bolt",
    status: "low",
    amount: 1,
    optimal: 10,
    category: "Fasteners",
    location: null,
    vendor: null,
    unitValue: 2,
  };
  const draft = {
    kind: "checkout",
    project: { id: "p1", name: "Site" },
    items: [{ itemCode: "A-1", description: "Bolt", quantity: 1, available: 1 }],
  };
  return {
    assistantTools: () => [
      { type: "function", function: { name: "find_items", description: "Find", parameters: { type: "object" } } },
    ],
    runTool: async (_ctx: unknown, name: string) =>
      name === "find_items"
        ? { result: { total: 1, records: [card] }, event: { type: "cards", items: [card], total: 1 } }
        : { result: "Shown to the user.", event: { type: "draft", draft } },
  };
});

vi.mock("../lib/ai-provider.js", async (importOriginal) => {
  const actual = await importOriginal<typeof AiProvider>();
  return {
    ...actual,
    readAiConfig: async () => ({
      enabled: true,
      endpoint: "http://provider.test/v1",
      model: "m",
      apiKey: "k",
    }),
    streamChatStep: async function* (
      _config: unknown,
      request: { messages: ProviderMessage[] },
      signal: AbortSignal,
    ): AsyncGenerator<{ type: "delta"; text: string }, { text: string; calls: ToolCall[] }, void> {
      state.requests.push(request.messages);
      if (state.scenario === "error") {
        yield { type: "delta", text: "partial" };
        throw new Error("dropped");
      }
      if (state.scenario === "abort") {
        yield { type: "delta", text: "partial" };
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve();
          else signal.addEventListener("abort", () => resolve(), { once: true });
        });
        return { text: "partial", calls: [] };
      }
      const last = request.messages[request.messages.length - 1];
      if (last.role === "tool") {
        yield { type: "delta", text: "Ready" };
        return { text: "Ready", calls: [] };
      }
      const calls: ToolCall[] = [
        { id: "c1", type: "function", function: { name: "find_items", arguments: "{}" } },
        { id: "c2", type: "function", function: { name: "draft_checkout", arguments: "{}" } },
      ];
      return { text: "", calls };
    },
  };
});

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "u1";
    req.organizationId = "org-1";
    req.user = { id: "u1", email: "ada@example.test", name: "Ada", emailVerified: true };
    next();
  },
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = "user";
    next();
  },
}));

const conversation = {
  id: "c1",
  organizationId: "org-1",
  ownerUserId: "u1",
  title: "New conversation",
  createdAt: new Date("2026-12-31T10:00:00.000Z"),
  updatedAt: new Date("2026-12-31T10:00:00.000Z"),
};

interface Event {
  type: string;
  text?: string;
  message?: string;
}

async function parseEvents(response: Response): Promise<Event[]> {
  const text = await response.text();
  return text
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Event);
}

describe("POST /api/ai/conversations/:id/messages", () => {
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    state.rows = {
      ai_conversations: [conversation],
      ai_messages: [],
      organization: [{ name: "Acme" }],
    };
    state.inserted.length = 0;
    state.txUpdates.length = 0;
    state.refunds.length = 0;
    state.requests.length = 0;
    state.scenario = "tools";
    const { default: workspaceRouter } = await import("./ai-workspace.js");
    const app = express();
    app.use(express.json());
    app.use("/api/ai", workspaceRouter);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const url = `/api/ai/conversations/c1/messages`;
  const send = (body: unknown, signal?: AbortSignal) =>
    fetch(`http://127.0.0.1:${port}${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });

  it("streams tool, cards, draft, delta and done and saves both rows with data", async () => {
    const response = await send({ content: "What is low?" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");

    const events = await parseEvents(response);
    expect(events.map((event) => event.type)).toEqual(["tool", "cards", "tool", "draft", "delta", "done"]);

    expect(state.inserted).toHaveLength(2);
    expect(state.inserted[0]).toMatchObject({ role: "user", content: "What is low?", sequence: 0, data: null });
    expect(state.inserted[1]).toMatchObject({
      role: "assistant",
      content: "Ready",
      sequence: 1,
      data: {
        cardTotal: 1,
        cards: [expect.objectContaining({ kind: "item", code: "A-1" })],
        drafts: [expect.objectContaining({ kind: "checkout" })],
      },
    });
    expect(state.txUpdates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: "ai_conversations",
          values: expect.objectContaining({ title: "What is low?" }),
        }),
        expect.objectContaining({ table: "ai_usage_monthly" }),
      ]),
    );
    expect(state.refunds).toHaveLength(0);
  });

  it("returns the persisted data on GET /api/ai/conversations/:id", async () => {
    await send({ content: "What is low?" });
    state.rows.ai_messages = state.inserted;

    const response = await fetch(`http://127.0.0.1:${port}/api/ai/conversations/c1`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { messages: { role: string; data: unknown }[] };
    expect(body.messages).toHaveLength(2);
    expect(body.messages[1].data).toMatchObject({
      cards: [expect.objectContaining({ code: "A-1" })],
      drafts: [expect.objectContaining({ kind: "checkout" })],
    });
  });

  it("saves nothing and sends an error event when the provider fails mid-answer", async () => {
    state.scenario = "error";
    const response = await send({ content: "What is low?" });

    expect(response.status).toBe(200);
    const events = await parseEvents(response);
    expect(events.map((event) => event.type)).toEqual(["delta", "error"]);
    expect(events[1].message).toBe("Could not reach the AI endpoint");
    expect(state.inserted).toHaveLength(0);
    expect(state.refunds).toHaveLength(1);
    expect(state.txUpdates).toHaveLength(0);
  });

  it("saves nothing and refunds the reservation when the client leaves", async () => {
    state.scenario = "abort";
    const controller = new AbortController();
    const response = await send({ content: "What is low?" }, controller.signal);
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    await reader.read();
    controller.abort();

    await vi.waitFor(() => expect(state.refunds).toHaveLength(1));
    expect(state.inserted).toHaveLength(0);
    expect(state.txUpdates).toHaveLength(0);
  });
});
