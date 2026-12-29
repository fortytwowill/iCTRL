import { AI_CHAT_MAX_MESSAGES, AI_CHAT_MAX_MESSAGE_CHARS } from "@shared/limits";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSettings } from "@/hooks/useOrgSettings";
import { streamAIAnswer, type AIChatMessage } from "@/lib/aiAssistant";

/** The server sets this flag only when the assistant is switched on and fully configured. */
export function useAIAssistant(): { enabled: boolean } {
  const { data } = useSettings();
  return { enabled: data?.ai_assistant_enabled === true };
}

export interface ConversationMessage extends AIChatMessage {
  failed?: boolean;
}

/**
 * The answered questions, as the server accepts them: it refuses the whole request when one
 * message is empty or too long.
 */
export function answeredHistory(messages: ConversationMessage[]): AIChatMessage[] {
  const history: AIChatMessage[] = [];
  messages.forEach((question, index) => {
    const answer = messages[index + 1];
    if (question.role !== "user" || answer?.role !== "assistant" || answer.failed || !answer.content.trim())
      return;
    history.push(
      { role: "user", content: question.content },
      { role: "assistant", content: answer.content.slice(0, AI_CHAT_MAX_MESSAGE_CHARS) },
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
    // Stopped before the first word: no empty bubble.
    setMessages((prev) => (prev[prev.length - 1]?.content === "" ? prev.slice(0, -1) : prev));
  }, []);

  useEffect(() => () => active.current?.abort(), []);

  const ask = async (text: string, { fresh = false }: { fresh?: boolean } = {}): Promise<void> => {
    const question = text.trim();
    if (!question || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setIsAnswering(true);
    const asked: AIChatMessage = { role: "user", content: question };
    const history = [...(fresh ? [] : answeredHistory(messages)), asked];
    setMessages((prev) => [...(fresh ? [] : prev), asked, { role: "assistant", content: "" }]);
    const updateAnswer = (change: (answer: ConversationMessage) => ConversationMessage) =>
      setMessages((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1])]);

    const result = await streamAIAnswer(
      history,
      (delta) => {
        if (!controller.signal.aborted) updateAnswer((a) => ({ ...a, content: a.content + delta }));
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    if (result.ok === false) updateAnswer((a) => ({ ...a, content: result.error, failed: true }));
    active.current = null;
    setIsAnswering(false);
  };

  return { messages, isAnswering, ask, stop };
}
