import { expireSessionOn401 } from "@/lib/api";
export interface AIChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type AIStreamResult = { ok: true } | { ok: false; error: string };

type StreamEvent = { type: "delta"; text: string } | { type: "done" } | { type: "error"; message: string };

/** One NDJSON line from POST /api/ai/chat; anything else is ignored. */
function parseEvent(line: string): StreamEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || !("type" in parsed)) return null;
  if (parsed.type === "delta" && "text" in parsed && typeof parsed.text === "string") {
    return { type: "delta", text: parsed.text };
  }
  if (parsed.type === "done") return { type: "done" };
  if (parsed.type === "error" && "message" in parsed && typeof parsed.message === "string") {
    return { type: "error", message: parsed.message };
  }
  return null;
}

async function failureReason(res: Response): Promise<string> {
  const body: unknown = await res.json().catch(() => null);
  if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
    return body.error;
  }
  return `The AI assistant failed (HTTP ${res.status})`;
}

/**
 * Asks the organisation's configured AI assistant and calls `onDelta` with each
 * piece of the answer as it arrives. Closing the caller (aborting `signal`) is
 * not a failure.
 */
export async function streamAIAnswer(
  messages: AIChatMessage[],
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<AIStreamResult> {
  try {
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      // The snapshot's days have to match the days these screens show.
      body: JSON.stringify({
        messages,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
    });
    if (!res.ok) {
      expireSessionOn401(res.status);
      return { ok: false, error: await failureReason(res) };
    }
    if (!res.body) return { ok: false, error: "The answer was cut off. Try again." };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const event = parseEvent(line.trim());
        if (!event) continue;
        if (event.type === "delta") onDelta(event.text);
        else if (event.type === "error") return { ok: false, error: event.message };
        else return { ok: true };
      }
    }
    return { ok: false, error: "The answer was cut off. Try again." };
  } catch (error) {
    if (signal.aborted) return { ok: true };
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { ok: false, error: "The AI assistant took too long to answer." };
    }
    return { ok: false, error: "Could not reach the AI assistant." };
  }
}
