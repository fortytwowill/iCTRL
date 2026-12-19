// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiProviderError, streamChatCompletion, type AiConfig } from "./ai-provider.js";

// ai-provider.ts reads settings through org-settings, which opens the database; the stream needs none.
vi.mock("./org-settings.js", () => ({ readSettingObject: vi.fn() }));

const CONFIG: AiConfig = { enabled: true, endpoint: "http://provider.test/v1", model: "m", apiKey: "k" };

function sse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

async function collect(stream: AsyncGenerator<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const piece of stream) out.push(piece);
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("streamChatCompletion", () => {
  it("yields each delta, reassembling lines split across chunks and skipping noise", async () => {
    const fetchMock = vi.fn(async () =>
      sse([
        ': keep-alive\n\ndata: {"choices":[{"delta":{"content":"Sto',
        'ck "}}]}\n\ndata: not json\n\n',
        'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"fine."}}]}\n\ndata: [DONE]\n\n',
        'data: {"choices":[{"delta":{"content":"after done"}}]}\n\n',
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const deltas = await collect(
      streamChatCompletion(CONFIG, [{ role: "user", content: "hi" }], new AbortController().signal),
    );

    expect(deltas).toEqual(["Stock ", "fine."]);
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe("http://provider.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k");
  });

  it("throws AiProviderError carrying the status", async () => {
    vi.stubGlobal("fetch", async () => new Response("nope", { status: 401 }));

    const error = await collect(
      streamChatCompletion(CONFIG, [{ role: "user", content: "hi" }], new AbortController().signal),
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).status).toBe(401);
  });
});
