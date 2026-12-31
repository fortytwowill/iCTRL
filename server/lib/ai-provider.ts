import { readSettingObject } from "./org-settings.js";
import { isLocalUrl, post } from "./public-http.js";
import { asText } from "./request-values.js";
import { openSettingSecret } from "./setting-secrets.js";

export const AI_SETTINGS_KEY = "ai_assistant";

export interface AiConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  /** Sealed as stored; `openAiConfig` makes it usable. */
  apiKey: string;
}

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: unknown;
}

export type ProviderMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export interface ProviderTool {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export function aiConfigFrom(raw: Record<string, unknown>): AiConfig {
  return {
    enabled: raw.enabled === true,
    endpoint: asText(raw.endpoint),
    model: asText(raw.model),
    apiKey: asText(raw.apiKey),
  };
}

export async function readAiConfig(organizationId: string): Promise<AiConfig> {
  return aiConfigFrom(await readSettingObject(organizationId, AI_SETTINGS_KEY));
}

/** The config with its key readable, for the moment of calling the provider only. */
export function openAiConfig(organizationId: string, c: AiConfig): AiConfig {
  return { ...c, apiKey: openSettingSecret(organizationId, AI_SETTINGS_KEY, c.apiKey) };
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

export class AiProviderError extends Error {
  constructor(readonly status: number) {
    super(`AI provider HTTP ${status}`);
  }
}

/** The text and tool-call fragments carried by one SSE chunk. */
function chunkDelta(chunk: unknown): { text: string; toolCalls: unknown[] } {
  if (typeof chunk !== "object" || chunk === null || !("choices" in chunk)) {
    return { text: "", toolCalls: [] };
  }
  const { choices } = chunk;
  if (!Array.isArray(choices)) return { text: "", toolCalls: [] };
  const first: unknown = choices[0];
  if (typeof first !== "object" || first === null || !("delta" in first)) {
    return { text: "", toolCalls: [] };
  }
  const { delta } = first;
  if (typeof delta !== "object" || delta === null) return { text: "", toolCalls: [] };
  const text = "content" in delta && typeof delta.content === "string" ? delta.content : "";
  const toolCalls =
    "tool_calls" in delta && Array.isArray(delta.tool_calls) ? delta.tool_calls : [];
  return { text, toolCalls };
}

interface PartialCall {
  index?: number;
  id: string;
  name: string;
  args: string;
  extra?: unknown;
}

function argumentText(value: unknown): string {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Folds provider tool-call fragments into complete calls, keeping their order. */
function mergeToolCall(slots: PartialCall[], raw: unknown): void {
  if (typeof raw !== "object" || raw === null) return;
  const fragment = raw as Record<string, unknown>;
  const index = typeof fragment.index === "number" ? fragment.index : undefined;
  const id = typeof fragment.id === "string" ? fragment.id : undefined;
  const fn =
    typeof fragment.function === "object" && fragment.function !== null
      ? (fragment.function as Record<string, unknown>)
      : undefined;
  const name = fn && typeof fn.name === "string" ? fn.name : undefined;
  const args = fn ? argumentText(fn.arguments) : "";

  let slot: PartialCall | undefined;
  if (index !== undefined) slot = slots.find((candidate) => candidate.index === index);
  else if (id !== undefined) slot = slots[slots.length - 1]?.id === id ? slots[slots.length - 1] : undefined;
  else slot = slots[slots.length - 1];
  if (!slot) {
    slot = { index, id: id ?? "", name: "", args: "" };
    slots.push(slot);
  }
  if (id !== undefined && !slot.id) slot.id = id;
  if (name !== undefined) slot.name += name;
  slot.args += args;
  if (fragment.extra_content !== undefined) slot.extra = fragment.extra_content;
}

/** A provider that never ends a line must not grow the buffer without limit. */
const MAX_LINE_LENGTH = 1_000_000;
/** Total bytes read from one answer. Streaming wraps each token in its own JSON,
 * so this is far more than the text a user ever sees. */
const MAX_REPLY_BYTES = 10_000_000;

export async function* streamChatStep(
  c: AiConfig,
  request: { messages: ProviderMessage[]; tools?: ProviderTool[]; toolChoice?: "none" },
  signal: AbortSignal,
): AsyncGenerator<{ type: "delta"; text: string }, { text: string; calls: ToolCall[] }, void> {
  const url = new URL(`${c.endpoint}/chat/completions`);
  // Saved before https was required. A local address is refused by `post` instead.
  if (sendsKeyInClear(url) && !isLocalUrl(url)) throw new InsecureEndpointError();
  const body = {
    model: c.model,
    messages: request.messages,
    stream: true,
    ...(request.tools?.length ? { tools: request.tools } : {}),
    ...(request.toolChoice ? { tool_choice: request.toolChoice } : {}),
  };
  const res = await post(url, {
    headers: {
      Authorization: `Bearer ${c.apiKey}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      // node:http does not decompress.
      "Accept-Encoding": "identity",
    },
    body: JSON.stringify(body),
    signal,
    allowPrivate: privateEndpointsAllowed(),
  });

  const decoder = new TextDecoder();
  let buffer = "";
  let received = 0;
  let text = "";
  let finished = false;
  const slots: PartialCall[] = [];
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
        if (payload === "[DONE]") {
          finished = true;
          break;
        }
        let parsed: unknown;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        const delta = chunkDelta(parsed);
        for (const rawCall of delta.toolCalls) mergeToolCall(slots, rawCall);
        if (delta.text) {
          text += delta.text;
          yield { type: "delta", text: delta.text };
        }
      }
      if (finished) break;
    }
  } finally {
    res.destroy();
  }
  const calls: ToolCall[] = slots.map((slot) => ({
    id: slot.id,
    type: "function",
    function: { name: slot.name, arguments: slot.args },
    ...(slot.extra !== undefined ? { extra_content: slot.extra } : {}),
  }));
  return { text, calls };
}
