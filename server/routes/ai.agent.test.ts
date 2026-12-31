// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type * as AiProvider from "../lib/ai-provider.js";
import type { ProviderMessage, ProviderTool, ToolCall } from "../lib/ai-provider.js";

const mockState = vi.hoisted(() => ({
  requests: [] as { messages: ProviderMessage[]; tools?: ProviderTool[]; toolChoice?: "none" }[],
  scenario: "tools" as "tools" | "fail" | "postHeaderFail",
}));
const orgLookups = vi.fn();

vi.mock("../db/index.js", () => {
  const db = {
    select: () => {
      orgLookups();
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: () => chain,
        limit: () => chain,
        then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
          Promise.resolve([{ name: "Acme" }]).then(resolve, reject),
      };
      return chain;
    },
  };
  return { db, accountDb: db };
});

vi.mock("../lib/ai-tools.js", () => {
  const itemCard = {
    kind: "item",
    id: "i1",
    code: "A-1",
    title: "Bolt",
    status: "low",
    amount: 1,
    optimal: 10,
    category: "Fasteners",
    location: "Depot",
    vendor: "Acme",
    unitValue: 2,
  };
  const findItemsTool = {
    type: "function",
    function: { name: "find_items", description: "Find", parameters: { type: "object" } },
  };
  const draftTool = (name: string) => ({
    type: "function",
    function: { name, description: "Draft", parameters: { type: "object" } },
  });
  return {
    assistantTools: (canWrite: boolean) => [
      findItemsTool,
      ...(canWrite ? [draftTool("draft_checkout"), draftTool("draft_return")] : []),
    ],
    runTool: async (_ctx: unknown, name: string) =>
      name === "find_items"
        ? { result: { total: 1, records: [itemCard] }, event: { type: "cards", items: [itemCard], total: 1 } }
        : { result: "Shown to the user." },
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
      request: { messages: ProviderMessage[]; tools?: ProviderTool[]; toolChoice?: "none" },
    ): AsyncGenerator<{ type: "delta"; text: string }, { text: string; calls: ToolCall[] }, void> {
      mockState.requests.push({
        messages: request.messages,
        tools: request.tools,
        toolChoice: request.toolChoice,
      });
      if (mockState.scenario === "fail") throw new actual.AiProviderError(401);
      if (mockState.scenario === "postHeaderFail") {
        yield { type: "delta", text: "partial" };
        throw new Error("connection dropped");
      }
      const last = request.messages[request.messages.length - 1];
      if (last.role === "tool") {
        yield { type: "delta", text: "Found" };
        yield { type: "delta", text: " bolt" };
        return { text: "Found bolt", calls: [] };
      }
      const call: ToolCall = {
        id: "c1",
        type: "function",
        function: { name: "find_items", arguments: '{"status":"low"}' },
      };
      return { text: "", calls: [call] };
    },
  };
});

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown> & { get: (name: string) => string }, _res: unknown, next: () => void) => {
    req.userId = "u1";
    req.organizationId = "o1";
    req.user = { id: "u1", email: "ada@example.test", name: "Ada", emailVerified: true };
    next();
  },
  requireOrg: (req: Record<string, unknown> & { get: (name: string) => string }, _res: unknown, next: () => void) => {
    req.orgRole = req.get("x-role") || "user";
    next();
  },
}));

interface Event {
  type: string;
  text?: string;
  name?: string;
  items?: unknown[];
  total?: number;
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

describe("POST /api/ai/chat agent loop", () => {
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    mockState.requests = [];
    mockState.scenario = "tools";
    orgLookups.mockClear();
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  function ask(body: unknown, role = "user") {
    return fetch(`http://127.0.0.1:${port}/api/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-role": role },
      body: JSON.stringify(body),
    });
  }

  it("streams tool progress, cards, text and done", async () => {
    const response = await ask({ messages: [{ role: "user", content: "What is low?" }] });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");

    const events = await parseEvents(response);
    expect(events.map((event) => event.type)).toEqual(["tool", "cards", "delta", "delta", "done"]);
    expect(events[0].name).toBe("find_items");
    expect(events[1]).toMatchObject({ total: 1, items: [{ kind: "item", code: "A-1" }] });
    expect(events.slice(2, 4).map((event) => event.text)).toEqual(["Found", " bolt"]);

    expect(mockState.requests).toHaveLength(2);
    const first = mockState.requests[0];
    const system = first.messages[0] as { role: string; content: string };
    expect(system.role).toBe("system");
    expect(system.content).toContain("You are the iCTRL inventory assistant for one organisation.");
    expect(system.content).toContain("Company: Acme.");
    expect(system.content).toContain("Person: Ada.");
    expect(system.content).toContain("Answer in English.");
    expect(first.tools?.map((tool) => tool.function.name)).toEqual([
      "find_items",
      "draft_checkout",
      "draft_return",
    ]);
    const second = mockState.requests[1];
    expect(second.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: "assistant", tool_calls: [expect.objectContaining({ id: "c1" })] }),
        expect.objectContaining({ role: "tool", tool_call_id: "c1" }),
      ]),
    );
  });

  it("omits draft tools for a read-only role", async () => {
    const response = await ask(
      { messages: [{ role: "user", content: "What is low?" }] },
      "read_only",
    );
    expect(response.status).toBe(200);
    await response.text();

    const names = mockState.requests[0].tools?.map((tool) => tool.function.name) ?? [];
    expect(names).toContain("find_items");
    expect(names).not.toContain("draft_checkout");
    expect(names).not.toContain("draft_return");
  });

  it("adds earlier cards and drafts to the assistant history sent to the provider", async () => {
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
      kind: "return",
      project: { id: "p1", name: "Site" },
      item: { itemCode: "A-1", description: "Bolt" },
      quantity: 1,
      allocated: 2,
    };
    const response = await ask({
      messages: [
        { role: "user", content: "first" },
        { role: "assistant", content: "", cards: [card], drafts: [draft] },
        { role: "user", content: "second" },
      ],
    });
    expect(response.status).toBe(200);
    await response.text();

    const history = mockState.requests[0].messages.map((message) => message.content);
    expect(history[2]).toContain('[Cards shown: item A-1 "Bolt"]');
    expect(history[2]).toContain("[Drafts prepared, not saved: return A-1 x1 to Site]");
  });

  it("answers 502 when the provider fails before the first event", async () => {
    mockState.scenario = "fail";
    const response = await ask({ messages: [{ role: "user", content: "hi" }] });

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "The AI provider rejected the API key" });
  });

  it("sends an error event when the provider fails after headers", async () => {
    mockState.scenario = "postHeaderFail";
    const response = await ask({ messages: [{ role: "user", content: "hi" }] });

    expect(response.status).toBe(200);
    const events = await parseEvents(response);
    expect(events.map((event) => event.type)).toEqual(["delta", "error"]);
    expect(events[1].message).toBe("Could not reach the AI endpoint");
  });
});
