import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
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

// Anyone can sign up, create an organisation and set the endpoint, so the server
// calls public addresses only unless whoever runs it says otherwise.
const nonPublicV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier NAT, Tailscale, some cloud metadata services
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3], // multicast and reserved
  ["168.63.129.16", 32], // Azure platform endpoint
] as const) {
  nonPublicV4.addSubnet(network, prefix);
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
// Teredo and 6to4 wrap an IPv4 address, private ones included.
const tunnelV6 = new BlockList();
tunnelV6.addSubnet("2001::", 32, "ipv6");
tunnelV6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !nonPublicV4.check(address);
    case 6:
      return globalV6.check(address, "ipv6") && !tunnelV6.check(address, "ipv6");
    default:
      return false;
  }
}

function privateEndpointsAllowed(): boolean {
  return process.env.AI_ALLOW_PRIVATE_ENDPOINTS === "true";
}

const hostOf = (url: URL) => url.hostname.replace(/^\[(.*)\]$/, "$1");

export class AiEndpointBlockedError extends Error {
  constructor() {
    super(
      "The AI endpoint must be a public address. For a model server on this machine or your network, the server operator sets AI_ALLOW_PRIVATE_ENDPOINTS=true",
    );
  }
}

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
  // Early answer for the obvious cases. Names are checked when they resolve, at connect time.
  const host = hostOf(url);
  const local = host === "localhost" || host.endsWith(".localhost") || (isIP(host) && !isPublicAddress(host));
  if (local && !privateEndpointsAllowed()) return new AiEndpointBlockedError().message;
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

/**
 * Checks the addresses the socket is about to use, so a name cannot pass a check
 * and then resolve somewhere else (DNS rebinding).
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!addresses.every((a) => isPublicAddress(a.address))) return callback(new AiEndpointBlockedError(), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** node:http rather than fetch: it takes the lookup above and never follows a redirect. */
function post(
  url: URL,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal,
): Promise<http.IncomingMessage> {
  const allowPrivate = privateEndpointsAllowed();
  // An address literal is never looked up, so it is checked here.
  const host = hostOf(url);
  if (!allowPrivate && isIP(host) && !isPublicAddress(host)) return Promise.reject(new AiEndpointBlockedError());
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    // agent: false, because a pooled socket would skip the lookup.
    const options = { method: "POST", headers, signal, agent: false, lookup: allowPrivate ? undefined : publicLookup };
    transport.request(url, options, resolve).on("error", reject).end(body);
  });
}

/** A provider that never ends a line must not grow the buffer without limit. */
const MAX_LINE_LENGTH = 1_000_000;

/** Yields the text of each streamed delta from an OpenAI-compatible /chat/completions call. */
export async function* streamChatCompletion(
  c: AiConfig,
  messages: AiMessage[],
  signal: AbortSignal,
): AsyncGenerator<string> {
  const res = await post(
    new URL(`${c.endpoint}/chat/completions`),
    {
      Authorization: `Bearer ${c.apiKey}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      // node:http does not decompress.
      "Accept-Encoding": "identity",
    },
    JSON.stringify({ model: c.model, messages, stream: true }),
    signal,
  );

  const decoder = new TextDecoder();
  let buffer = "";
  try {
    const status = res.statusCode ?? 502;
    if (status < 200 || status >= 300) throw new AiProviderError(status);
    for await (const value of res) {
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
