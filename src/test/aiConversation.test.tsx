import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_CHAT_MAX_MESSAGES, AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";
import { answeredHistory, useAIConversation, type ConversationMessage } from "@/hooks/useAIAssistant";
import { streamAIAnswer } from "@/lib/aiAssistant";

vi.mock("@/lib/aiAssistant", () => ({ streamAIAnswer: vi.fn() }));
vi.mock("@/hooks/useOrgSettings", () => ({ useSettings: () => ({}) }));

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
    vi.mocked(streamAIAnswer).mockReset();
  });

  it("ignores a second question while one is being answered, and can go on after a stop", async () => {
    vi.mocked(streamAIAnswer).mockImplementation(
      (_messages, _onDelta, signal) =>
        new Promise((resolve) => signal.addEventListener("abort", () => resolve({ ok: true }))),
    );
    const { result } = renderHook(() => useAIConversation());

    act(() => void result.current.ask("first"));
    act(() => void result.current.ask("second"));
    expect(streamAIAnswer).toHaveBeenCalledTimes(1);

    act(() => result.current.stop());
    expect(result.current.isAnswering).toBe(false);
    expect(result.current.messages).toEqual([{ role: "user", content: "first" }]);

    vi.mocked(streamAIAnswer).mockImplementation(async (_messages, onDelta) => {
      onDelta("yes");
      return { ok: true };
    });
    await act(() => result.current.ask("third"));
    expect(vi.mocked(streamAIAnswer).mock.lastCall?.[0]).toEqual([{ role: "user", content: "third" }]);
    expect(result.current.messages[2]).toEqual({ role: "assistant", content: "yes" });
  });

  it("stops the answer when the screen goes away", () => {
    vi.mocked(streamAIAnswer).mockReturnValue(new Promise(() => {}));
    const { result, unmount } = renderHook(() => useAIConversation());
    act(() => void result.current.ask("first"));
    unmount();
    expect(vi.mocked(streamAIAnswer).mock.lastCall?.[2].aborted).toBe(true);
  });
});
