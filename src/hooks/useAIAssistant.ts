import { AI_CHAT_MAX_MESSAGES, AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/hooks/useOrgSettings";
import { streamAssistantEvents } from "@/lib/aiAssistant";
import type { AiCard, AiDraft, AiHistoryMessage, AiToolName } from "@shared/ai";

/** The server sets this flag only when the assistant is switched on and fully configured. */
export function useAIAssistant(): { enabled: boolean } {
  const { data } = useSettings();
  return { enabled: data?.ai_assistant_enabled === true };
}

export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
  cards?: AiCard[];
  cardTotal?: number;
  drafts?: AiDraft[];
  failed?: boolean;
  tool?: AiToolName | null;
}

const cardKey = (card: AiCard) => `${card.kind}-${card.id}`;

/**
 * The answered questions, as the server accepts them: it refuses the whole request when one
 * message is empty or too long.
 */
export function answeredHistory(messages: ConversationMessage[]): AiHistoryMessage[] {
  const history: AiHistoryMessage[] = [];
  messages.forEach((question, index) => {
    const answer = messages[index + 1];
    if (question.role !== "user" || answer?.role !== "assistant" || answer.failed) return;
    const cards = answer.cards ?? [];
    const drafts = answer.drafts ?? [];
    if (!answer.content.trim() && cards.length === 0 && drafts.length === 0) return;
    history.push(
      { role: "user", content: question.content },
      {
        role: "assistant",
        content: answer.content.slice(0, AI_CHAT_MAX_MESSAGE_CHARS),
        ...(cards.length > 0 ? { cards } : {}),
        ...(drafts.length > 0 ? { drafts } : {}),
      },
    );
  });
  // Whole pairs, with room for the new question.
  return history.slice(-(AI_CHAT_MAX_MESSAGES - 2));
}

export function useAIConversation() {
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [isAnswering, setIsAnswering] = useState(false);
  const active = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    setIsAnswering(false);
    // Stopped before anything was shown: no empty bubble.
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      const empty =
        last?.role === "assistant" &&
        !last.failed &&
        !last.content.trim() &&
        !last.cards?.length &&
        !last.drafts?.length;
      return empty ? prev.slice(0, -1) : prev;
    });
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  const ask = async (text: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> => {
    const question = text.trim();
    if (!question || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setIsAnswering(true);
    const asked: AiHistoryMessage = { role: "user", content: question };
    const history = [...(fresh ? [] : answeredHistory(messages)), asked];
    setMessages((prev) => [...(fresh ? [] : prev), asked, { role: "assistant", content: "" }]);
    const updateAnswer = (change: (answer: ConversationMessage) => ConversationMessage) =>
      setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1])]);

    const result = await streamAssistantEvents(
      history,
      (event) => {
        if (controller.signal.aborted) return;
        if (event.type === "delta") {
          updateAnswer((answer) => ({ ...answer, content: answer.content + event.text }));
        } else if (event.type === "tool") {
          updateAnswer((answer) => ({ ...answer, tool: event.name }));
        } else if (event.type === "cards") {
          updateAnswer((answer) => {
            const cards = answer.cards ?? [];
            const seen = new Set(cards.map(cardKey));
            const added = event.items.filter((card) => !seen.has(cardKey(card)));
            return { ...answer, cards: [...cards, ...added].slice(0, 20), cardTotal: event.total };
          });
        } else if (event.type === "draft") {
          updateAnswer((answer) => ({ ...answer, drafts: [...(answer.drafts ?? []), event.draft] }));
        } else if (event.type === "error") {
          updateAnswer((answer) => ({ ...answer, content: event.message, failed: true }));
        } else if (event.type === "done") {
          updateAnswer((answer) => ({ ...answer, tool: null }));
        }
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (result.ok === false) {
      updateAnswer((answer) =>
        answer.failed ? answer : { ...answer, content: result.error, failed: true },
      );
    } else {
      updateAnswer((answer) => ({ ...answer, tool: null }));
    }
    active.current = null;
    setIsAnswering(false);
  };

  return { messages, isAnswering, ask, stop };
}
