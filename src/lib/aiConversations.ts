import i18n from "@/i18n";
import { expireSessionOn401, serverReason } from "@/lib/api";
import { aiClientSettings, consumeAiStream } from "@/lib/aiStream";
import type { AiMessageData, AiStreamEvent } from "@shared/ai";

/** Mirrors the server's camelCase rows from /api/ai/conversations. */
export interface ConversationSummary {
  id: string;
  title: string;
  ownerUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sequence: number;
  data?: AiMessageData | null;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export interface AIUsageSummary {
  month: string;
  cap: number;
  usedTokens: number;
}

/** Every active member of the organisation, with whether the conversation is shared with them. No email. */
export interface ConversationShare {
  id: string | null;
  userId: string;
  name: string | null;
  shared: boolean;
}

export async function sendConversationMessage(
  conversationId: string,
  content: string,
  signal: AbortSignal,
  onEvent: (event: AiStreamEvent) => void,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/ai/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, ...aiClientSettings() }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)]),
    });
    if (!res.ok) {
      expireSessionOn401(res.status);
      return {
        ok: false,
        error: (await serverReason(res)) || i18n.t("misc.requestFailed", { status: res.status }),
      };
    }
    return await consumeAiStream(res, onEvent);
  } catch (error) {
    if (signal.aborted) return { ok: true };
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { ok: false, error: i18n.t("misc.aiTimedOut") };
    }
    return { ok: false, error: i18n.t("misc.aiUnreachable") };
  }
}
