// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { assistantTools, runTool } from "./ai-tools.js";
import type { AiDraft, AiStreamEvent } from "../../shared/ai.js";

const state = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]> }));

vi.mock("./abc-thresholds.js", () => ({
  readAbcThresholds: async () => ({ A: 10, B: 15, C: 20 }),
}));
vi.mock("./error-reporting.js", () => ({ logError: vi.fn() }));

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
        groupBy: () => chain,
        limit: () => chain,
        then: (onFulfilled: (value: unknown) => void, onRejected: (error: unknown) => void) =>
          Promise.resolve()
            .then(() => state.rows[table] ?? [])
            .then(onFulfilled, onRejected),
      };
      return chain;
    },
  };
  return { db, accountDb: db };
});

beforeEach(() => {
  state.rows = {};
});

const itemRow = (overrides: Record<string, unknown> = {}) => ({
  id: "i1",
  itemCode: "A-1",
  description: "Bolt",
  category: "Fasteners",
  amount: 5,
  optimalInventory: 10,
  abcCurve: "C",
  unitValue: 2,
  location: "Depot",
  vendor: "Acme",
  ...overrides,
});

describe("assistantTools", () => {
  const names = (tools: ReturnType<typeof assistantTools>) =>
    tools.map((tool) => tool.function.name);

  it("hides draft tools from read-only roles and offers them to writers", () => {
    expect(names(assistantTools(false))).not.toContain("draft_checkout");
    expect(names(assistantTools(false))).not.toContain("draft_return");
    expect(names(assistantTools(true))).toEqual(
      expect.arrayContaining(["draft_checkout", "draft_return", "find_items", "find_logs"]),
    );
  });

  it("turns each input schema into JSON schema parameters without $schema", () => {
    const tool = assistantTools(false).find((entry) => entry.function.name === "find_items")!;
    expect(tool.function.parameters).toMatchObject({ type: "object" });
    expect(tool.function.parameters).toHaveProperty("properties");
    expect(tool.function.parameters).not.toHaveProperty("$schema");
  });
});

describe("runTool refusals", () => {
  it("refuses unknown tools, forbidden drafts and invalid arguments without querying", async () => {
    const ctx = { organizationId: "o1", canWrite: false };
    await expect(runTool(ctx, "delete_item", "{}")).resolves.toEqual({
      result: { error: "Tool unavailable." },
    });
    await expect(runTool(ctx, "draft_checkout", "{}")).resolves.toEqual({
      result: { error: "Tool unavailable." },
    });
    await expect(runTool(ctx, "find_items", "{")).resolves.toEqual({
      result: { error: "Invalid tool arguments." },
    });
    await expect(runTool(ctx, "find_items", '{"limit":999}')).resolves.toEqual({
      result: { error: "Invalid tool arguments." },
    });
    await expect(runTool({ ...ctx, canWrite: true }, "draft_checkout", "{}")).resolves.toEqual({
      result: { error: "Invalid tool arguments." },
    });
  });
});

describe("lookup tools", () => {
  it("returns compact clipped cards and status from ABC thresholds", async () => {
    state.rows = {
      items: [
        itemRow({
          id: "low",
          itemCode: "LOW",
          amount: 1,
          description: "d".repeat(500),
          category: "c".repeat(500),
          location: "l".repeat(500),
          vendor: "v".repeat(500),
        }),
        itemRow({ id: "out", itemCode: "OUT", amount: 0 }),
        itemRow({ id: "over", itemCode: "OVER", amount: 12 }),
        itemRow({ id: "ok", itemCode: "OK", amount: 5 }),
      ],
    };
    const ctx = { organizationId: "o1", canWrite: false };

    const outcome = await runTool(ctx, "find_items", '{"status":"low"}');

    expect(outcome.result).toMatchObject({ total: 1 });
    const event = outcome.event as { type: "cards"; items: Record<string, unknown>[]; total: number };
    expect(event.type).toBe("cards");
    expect(event.total).toBe(1);
    const card = event.items[0];
    expect(card).toMatchObject({ kind: "item", code: "LOW", status: "low", amount: 1, optimal: 10 });
    expect(card.title).toHaveLength(200);
    expect(card.category).toHaveLength(200);
    expect(card.location).toHaveLength(200);
    expect(card.vendor).toHaveLength(200);
  });

  it("emits nothing when a list lookup matches nothing", async () => {
    state.rows = { items: [] };
    const outcome = await runTool({ organizationId: "o1", canWrite: false }, "find_items", "{}");
    expect(outcome.result).toEqual({ total: 0, records: [] });
    expect(outcome.event).toBeUndefined();
  });

  it("returns not found for an unknown item code", async () => {
    state.rows = { items: [] };
    await expect(
      runTool({ organizationId: "o1", canWrite: false }, "get_item", '{"itemCode":"NOPE"}'),
    ).resolves.toEqual({ result: { error: "Item not found." } });
  });
});

describe("draft tools", () => {
  const ctx = { organizationId: "o1", canWrite: true };

  it("rejects an inactive project", async () => {
    state.rows = { projects: [{ id: "p1", name: "Site", isActive: false }] };
    const outcome = await runTool(ctx, "draft_checkout", '{"projectId":"p1","items":[{"itemCode":"A-1","quantity":1}]}');
    expect(outcome.result).toEqual({ error: "That project is inactive." });
    expect(outcome.event).toBeUndefined();
  });

  it("rejects a missing item", async () => {
    state.rows = { projects: [{ id: "p1", name: "Site", isActive: true }], items: [] };
    const outcome = await runTool(ctx, "draft_checkout", '{"projectId":"p1","items":[{"itemCode":"NOPE","quantity":1}]}');
    expect(outcome.result).toEqual({ error: "Item NOPE not found." });
  });

  it("rejects more than the stock on hand", async () => {
    state.rows = {
      projects: [{ id: "p1", name: "Site", isActive: true }],
      items: [itemRow({ itemCode: "A-1", amount: 2 })],
    };
    const outcome = await runTool(ctx, "draft_checkout", '{"projectId":"p1","items":[{"itemCode":"A-1","quantity":3}]}');
    expect(outcome.result).toEqual({
      error: "Not enough stock for A-1: 2 available, 3 requested.",
    });
  });

  it("aggregates duplicate item codes case-insensitively and clips the description", async () => {
    state.rows = {
      projects: [{ id: "p1", name: "Site", isActive: true }],
      items: [itemRow({ itemCode: "ABC", amount: 10, description: "d".repeat(3000) })],
    };
    const outcome = await runTool(
      ctx,
      "draft_checkout",
      '{"projectId":"p1","items":[{"itemCode":"abc","quantity":2},{"itemCode":"ABC","quantity":3}]}',
    );
    expect(typeof outcome.result).toBe("string");
    const event = outcome.event as { type: "draft"; draft: Extract<AiDraft, { kind: "checkout" }> };
    expect(event.type).toBe("draft");
    expect(event.draft.kind).toBe("checkout");
    expect(event.draft.project).toEqual({ id: "p1", name: "Site" });
    expect(event.draft.items).toHaveLength(1);
    expect(event.draft.items[0]).toMatchObject({ itemCode: "ABC", quantity: 5, available: 10 });
    expect(event.draft.items[0].description).toHaveLength(2000);
  });

  it("rejects a return larger than the project allocation", async () => {
    state.rows = {
      projects: [{ id: "p1", name: "Site", isActive: true }],
      items: [itemRow({ itemCode: "A-1" })],
      transaction_logs: [{ allocated: 2 }],
    };
    const outcome = await runTool(ctx, "draft_return", '{"projectId":"p1","itemCode":"A-1","quantity":3}');
    expect(outcome.result).toEqual({ error: "Only 2 units of A-1 are allocated to this project." });
  });

  it("builds a return draft within the allocation", async () => {
    state.rows = {
      projects: [{ id: "p1", name: "Site", isActive: true }],
      items: [itemRow({ itemCode: "A-1" })],
      transaction_logs: [{ allocated: 4 }],
    };
    const outcome = await runTool(ctx, "draft_return", '{"projectId":"p1","itemCode":"a-1","quantity":2}');
    expect(typeof outcome.result).toBe("string");
    const event = outcome.event as { type: "draft"; draft: Extract<AiDraft, { kind: "return" }> };
    expect(event.draft).toMatchObject({
      kind: "return",
      project: { id: "p1", name: "Site" },
      item: { itemCode: "A-1", description: "Bolt" },
      quantity: 2,
      allocated: 4,
    });
    expect(event as AiStreamEvent).toBeDefined();
  });
});
