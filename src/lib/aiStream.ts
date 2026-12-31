import type { AiCard, AiDraft, AiLocale, AiStreamEvent, AiToolName } from "@shared/ai";
import { AI_LOCALES, AI_TOOL_NAMES } from "@shared/ai";
import i18n from "@/i18n";

type StreamResult = { ok: true } | { ok: false; error: string };

/** One NDJSON line from the assistant stream; anything else is ignored. */
export function parseAiEvent(line: string): AiStreamEvent | null {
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
  if (parsed.type === "tool" && "name" in parsed && typeof parsed.name === "string") {
    if (!AI_TOOL_NAMES.includes(parsed.name as AiToolName)) return null;
    return { type: "tool", name: parsed.name as AiToolName };
  }
  if (
    parsed.type === "cards" &&
    "items" in parsed &&
    Array.isArray(parsed.items) &&
    "total" in parsed &&
    typeof parsed.total === "number"
  ) {
    return { type: "cards", items: parsed.items as AiCard[], total: parsed.total };
  }
  if (
    parsed.type === "draft" &&
    "draft" in parsed &&
    typeof parsed.draft === "object" &&
    parsed.draft !== null &&
    "kind" in parsed.draft
  ) {
    return { type: "draft", draft: parsed.draft as AiDraft };
  }
  if (parsed.type === "done") return { type: "done" };
  if (parsed.type === "error" && "message" in parsed && typeof parsed.message === "string") {
    return { type: "error", message: parsed.message };
  }
  return null;
}

/** Reads the server's NDJSON event stream, calling `onEvent` for each event. */
export async function consumeAiStream(
  res: Response,
  onEvent: (event: AiStreamEvent) => void,
): Promise<StreamResult> {
  if (!res.body) return { ok: false, error: i18n.t("misc.aiCutOff") };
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
      const event = parseAiEvent(line.trim());
      if (!event) continue;
      onEvent(event);
      if (event.type === "error") return { ok: false, error: event.message };
      if (event.type === "done") return { ok: true };
    }
  }
  return { ok: false, error: i18n.t("misc.aiCutOff") };
}

/** The viewer's zone and language, sent with every assistant request. */
export function aiClientSettings(): { timeZone: string; locale: AiLocale } {
  const locale = AI_LOCALES.find((entry) => entry === i18n.language);
  return {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    locale: locale ?? "en",
  };
}
