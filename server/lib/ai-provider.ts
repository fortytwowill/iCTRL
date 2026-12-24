import { readSettingObject } from "./org-settings.js";
import { isLocalUrl, post } from "./public-http.js";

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

// Anyone can sign up, create an organisation and set the endpoint, so the server
// calls public addresses only unless whoever runs it says otherwise.
function privateEndpointsAllowed(): boolean {
  return process.env.AI_ALLOW_PRIVATE_ENDPOINTS === "true";
}

export const AI_PRIVATE_ENDPOINT =
  "The AI endpoint must be a public address. For a model server on this machine or your network, the server operator sets AI_ALLOW_PRIVATE_ENDPOINTS=true";

export const AI_INSECURE_ENDPOINT =
  "The AI endpoint must start with https://. For a model server on your own network, the server operator sets AI_ALLOW_PRIVATE_ENDPOINTS=true";

export function aiEndpointProblem(raw: string): string | null {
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
  if (isLocalUrl(url) && !privateEndpointsAllowed()) return AI_PRIVATE_ENDPOINT;
  if (sendsKeyInClear(url)) return AI_INSECURE_ENDPOINT;
  return null;
}

/** Plain HTTP would carry the API key unencrypted, so only an operator who allows private endpoints may use it. */
function sendsKeyInClear(url: URL): boolean {
  return url.protocol === "http:" && !privateEndpointsAllowed();
}

export class InsecureEndpointError extends Error {
  constructor() {
    super(AI_INSECURE_ENDPOINT);
  }
}

/** Whether both endpoints are on the same server, so a key given for one may be sent to the other. */
export function sameEndpointOrigin(a: string, b: string): boolean {
  return URL.canParse(a) && URL.canParse(b) && new URL(a).origin === new URL(b).origin;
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

/** A provider that never ends a line must not grow the buffer without limit. */
const MAX_LINE_LENGTH = 1_000_000;
/** Total bytes read from one answer. Streaming wraps each token in its own JSON,
 * so this is far more than the text a user ever sees. */
const MAX_REPLY_BYTES = 10_000_000;

/** Yields the text of each streamed delta from an OpenAI-compatible /chat/completions call. */
export async function* streamChatCompletion(
  c: AiConfig,
  messages: AiMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const url = new URL(`${c.endpoint}/chat/completions`);
  // Saved before https was required. A local address is refused by `post` instead.
  if (sendsKeyInClear(url) && !isLocalUrl(url)) throw new InsecureEndpointError();
  const res = await post(url, {
    headers: {
      Authorization: `Bearer ${c.apiKey}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      // node:http does not decompress.
      "Accept-Encoding": "identity",
    },
    body: JSON.stringify({ model: c.model, messages, stream: true }),
    signal,
    allowPrivate: privateEndpointsAllowed(),
  });

  const decoder = new TextDecoder();
  let buffer = "";
  let received = 0;
  try {
    const status = res.statusCode ?? 502;
    if (status < 200 || status >= 300) throw new AiProviderError(status);
    for await (const value of res) {
      received += value.length;
      if (received > MAX_REPLY_BYTES) throw new AiProviderError(502);
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      if (buffer.length > MAX_LINE_LENGTH) throw new AiProviderError(502);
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
    res.destroy();
  }
}
