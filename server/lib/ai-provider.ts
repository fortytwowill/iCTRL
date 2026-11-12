import { readSettingObject } from "./org-settings.js";

export const AI_SETTINGS_KEY = "ai_assistant";

export interface AiConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  apiKey: string;
}

export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function aiConfigFrom(raw: Record<string, unknown>): AiConfig {
  return {
    enabled: raw.enabled === true,
    endpoint: text(raw.endpoint),
    model: text(raw.model),
    apiKey: text(raw.apiKey),
  };
}

export async function readAiConfig(organizationId: string): Promise<AiConfig> {
  return aiConfigFrom(await readSettingObject(organizationId, AI_SETTINGS_KEY));
}

export function aiConfigReady(c: AiConfig): boolean {
  return c.enabled && Boolean(c.endpoint && c.model && c.apiKey);
}

export function aiEndpointProblem(raw: string): string | null {
  // Any http(s) host is accepted by owner decision, internal addresses included.
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Endpoint must be an http(s) URL such as https://api.openai.com/v1";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Endpoint must be an http(s) URL such as https://api.openai.com/v1";
  }
  if (url.username || url.password) {
    return "Endpoint must not contain credentials; put the key in the API key field";
  }
  return null;
}

export class AiProviderError extends Error {
  constructor(readonly status: number) {
    super(`AI provider HTTP ${status}`);
  }
}

function deltaText(chunk: unknown): string {
  if (typeof chunk !== "object" || chunk === null || !("choices" in chunk)) return "";
  const { choices } = chunk;
  if (!Array.isArray(choices)) return "";
  const first: unknown = choices[0];
  if (typeof first !== "object" || first === null || !("delta" in first)) return "";
  const { delta } = first;
  if (typeof delta !== "object" || delta === null || !("content" in delta)) return "";
  return typeof delta.content === "string" ? delta.content : "";
}

/** Yields the text of each streamed delta from an OpenAI-compatible /chat/completions call. */
export async function* streamChatCompletion(
  c: AiConfig,
  messages: AiMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const res = await fetch(`${c.endpoint}/chat/completions`, {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${c.apiKey}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ model: c.model, messages, stream: true }),
  });
  if (!res.ok) throw new AiProviderError(res.status);
  if (!res.body) throw new AiProviderError(502);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        const piece = deltaText(parsed);
        if (piece) yield piece;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}
