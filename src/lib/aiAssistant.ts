import i18n from "@/i18n";
import { expireSessionOn401, serverReason } from "@/lib/api";
import { aiClientSettings, consumeAiStream } from "@/lib/aiStream";
import type { AiHistoryMessage, AiStreamEvent } from "@shared/ai";

export async function streamAssistantEvents(
  messages: AiHistoryMessage[],
  onEvent: (event: AiStreamEvent) => void,
  signal: AbortSignal,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, ...aiClientSettings() }),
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
