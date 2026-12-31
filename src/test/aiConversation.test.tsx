import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AI_CHAT_MAX_MESSAGES, AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";
import type { AiDraft, AiItemCard } from "@shared/ai";
import { answeredHistory, useAIConversation, type ConversationMessage } from "@/hooks/useAIAssistant";
import { streamAssistantEvents } from "@/lib/aiAssistant";
import { AskAICard } from "@/components/dashboard/AskAICard";
import { AIAssistant } from "@/components/AIAssistant";
import { fireEvent, render, screen } from "./render";
import "@/i18n";

vi.mock("@/lib/aiAssistant", () => ({ streamAssistantEvents: vi.fn() }));
vi.mock("@/hooks/useOrgSettings", () => ({
  useSettings: () => ({ data: { ai_assistant_enabled: true } }),
}));

const itemCard: AiItemCard = {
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

const checkoutDraft: AiDraft = {
  kind: "checkout",
  project: { id: "p1", name: "Site" },
  items: [{ itemCode: "A-1", description: "Bolt", quantity: 2, available: 5 }],
};

const turn = (question: string, content: string, failed?: boolean): ConversationMessage[] => [
  { role: "user", content: question },
  { role: "assistant", content, failed },
];

describe("answeredHistory", () => {
  it("leaves out questions without an answer, which the server would refuse", () => {
    const messages = [...turn("a", "A"), ...turn("b", ""), ...turn("c", "timed out", true)];
    expect(answeredHistory(messages)).toEqual([
      { role: "user", content: "a" },
      { role: "assistant", content: "A" },
    ]);
  });

  it("keeps an answer that has cards even when its text is empty", () => {
    const messages: ConversationMessage[] = [
      { role: "user", content: "low?" },
      { role: "assistant", content: "", cards: [itemCard], drafts: [checkoutDraft] },
    ];
    expect(answeredHistory(messages)).toEqual([
      { role: "user", content: "low?" },
      { role: "assistant", content: "", cards: [itemCard], drafts: [checkoutDraft] },
    ]);
  });

  it("stays within the server's limits, starting with a question", () => {
    const long = "x".repeat(AI_CHAT_MAX_MESSAGE_CHARS + 1);
    const history = answeredHistory(Array.from({ length: 30 }, () => turn("q", long)).flat());
    expect(history.length).toBeLessThan(AI_CHAT_MAX_MESSAGES);
    expect(history[0].role).toBe("user");
    expect(history[1].content).toHaveLength(AI_CHAT_MAX_MESSAGE_CHARS);
  });
});

describe("useAIConversation", () => {
  beforeEach(() => {
    vi.mocked(streamAssistantEvents).mockReset();
  });

  it("ignores a second question while one is being answered, and can go on after a stop", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(
      (_messages, _onEvent, signal) =>
        new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ok: true }))),
    );
    const { result } = renderHook(() => useAIConversation());

    act(() => void result.current.ask("first"));
    act(() => void result.current.ask("second"));
    expect(streamAssistantEvents).toHaveBeenCalledTimes(1);

    act(() => result.current.stop());
    expect(result.current.isAnswering).toBe(false);
    expect(result.current.messages).toEqual([{ role: "user", content: "first" }]);

    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "delta", text: "yes" });
      return { ok: true };
    });
    await act(() => result.current.ask("third"));
    expect(vi.mocked(streamAssistantEvents).mock.lastCall?.[0]).toEqual([{ role: "user", content: "third" }]);
    expect(result.current.messages[2]).toEqual({ role: "assistant", content: "yes", tool: null });
  });

  it("collects tool, cards, drafts and text into the answer", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "tool", name: "find_items" });
      onEvent({ type: "cards", items: [itemCard], total: 2 });
      onEvent({ type: "draft", draft: checkoutDraft });
      onEvent({ type: "delta", text: "yes" });
      onEvent({ type: "done" });
      return { ok: true };
    });
    const { result } = renderHook(() => useAIConversation());

    await act(() => result.current.ask("low?"));

    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1]).toMatchObject({
      role: "assistant",
      content: "yes",
      cards: [itemCard],
      cardTotal: 2,
      drafts: [checkoutDraft],
      tool: null,
    });
  });

  it("marks a failed turn and keeps streamed cards on stop", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "error", message: "Provider unavailable" });
      return { ok: false, error: "Provider unavailable" };
    });
    const failed = renderHook(() => useAIConversation());
    await act(() => failed.result.current.ask("low?"));
    expect(failed.result.current.messages[1]).toMatchObject({
      content: "Provider unavailable",
      failed: true,
    });

    vi.mocked(streamAssistantEvents).mockImplementation(
      (_messages, onEvent, signal) =>
        new Promise((resolve) => {
          onEvent({ type: "cards", items: [itemCard], total: 1 });
          signal.addEventListener("abort", () => resolve({ ok: true }));
        }),
    );
    const { result } = renderHook(() => useAIConversation());
    act(() => void result.current.ask("low?"));
    expect(result.current.messages[1].cards).toEqual([itemCard]);
    act(() => result.current.stop());
    expect(result.current.messages).toHaveLength(2);
  });

  it("stops the answer when the screen goes away", () => {
    vi.mocked(streamAssistantEvents).mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() => useAIConversation());
    act(() => void result.current.ask("first"));
    unmount();
    expect(vi.mocked(streamAssistantEvents).mock.lastCall?.[2].aborted).toBe(true);
  });
});

describe("dashboard AI surfaces", () => {
  beforeEach(() => {
    vi.mocked(streamAssistantEvents).mockReset();
  });

  it("streams cards and drafts into the dashboard card", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "tool", name: "find_items" });
      onEvent({ type: "cards", items: [itemCard], total: 1 });
      onEvent({ type: "delta", text: "Low bolt." });
      onEvent({ type: "draft", draft: checkoutDraft });
      onEvent({ type: "done" });
      return { ok: true };
    });
    render(
      <MemoryRouter>
        <AskAICard />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Ask about your inventory, trends, or how to optimize..."), {
      target: { value: "What is low?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));

    expect(await screen.findByText("Low bolt.")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/?q=A-1");
    expect(screen.getByRole("button", { name: "Review in Scanner" })).toBeInTheDocument();
  });

  it("shows an alert when the tool stream fails", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "error", message: "Provider unavailable" });
      return { ok: false, error: "Provider unavailable" };
    });
    render(
      <MemoryRouter>
        <AskAICard />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Ask about your inventory, trends, or how to optimize..."), {
      target: { value: "What is low?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Provider unavailable");
  });

  it("renders streamed cards in the dashboard dialog", async () => {
    vi.mocked(streamAssistantEvents).mockImplementation(async (_messages, onEvent) => {
      onEvent({ type: "tool", name: "find_items" });
      onEvent({ type: "cards", items: [itemCard], total: 1 });
      onEvent({ type: "delta", text: "Here it is." });
      onEvent({ type: "done" });
      return { ok: true };
    });
    render(
      <MemoryRouter>
        <AIAssistant />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "AI Assistant" }));
    const input = await screen.findByLabelText("Ask about your inventory...");
    fireEvent.change(input, { target: { value: "What is low?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Here it is.")).toBeInTheDocument();
    expect(screen.getByText("A-1")).toBeInTheDocument();
  });
});
