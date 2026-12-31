// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { AiProviderError, aiEndpointProblem, streamChatStep, type AiConfig } from "./ai-provider.js";
import { BlockedAddressError } from "./public-http.js";

// ai-provider.ts reads settings through org-settings, which opens the database; the stream needs none.
vi.mock("./org-settings.js", () => ({ readSettingObject: vi.fn() }));

const CONFIG: AiConfig = { enabled: true, endpoint: "http://provider.test/v1", model: "m", apiKey: "k" };

const servers: Server[] = [];

async function serve(handler: RequestListener) {
  const requests: { url?: string; authorization?: string }[] = [];
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    requests.push({ url: req.url, authorization: req.headers.authorization });
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      bodies.push(Buffer.concat(chunks).toString("utf8"));
      handler(req, res);
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, requests, bodies };
}

async function run(
  endpoint: string,
  request: { tools?: Parameters<typeof streamChatStep>[1]["tools"]; toolChoice?: "none" } = {},
) {
  const stream = streamChatStep(
    { ...CONFIG, endpoint },
    { messages: [{ role: "user", content: "hi" }], ...request },
    new AbortController().signal,
  );
  const deltas: string[] = [];
  for (;;) {
    const next = await stream.next();
    if (next.done) return { deltas, text: next.value.text, calls: next.value.calls };
    deltas.push(next.value.text);
  }
}

async function ask(endpoint: string): Promise<string[]> {
  return (await run(endpoint)).deltas;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(
    servers.splice(0).map((server) => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    }),
  );
});

describe("streamChatStep", () => {
  beforeEach(() => {
    vi.stubEnv("AI_ALLOW_PRIVATE_ENDPOINTS", "true");
  });

  it("yields each delta, reassembling lines split across chunks and skipping noise", async () => {
    const provider = await serve((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const chunk of [
        ': keep-alive\n\ndata: {"choices":[{"delta":{"content":"Sto',
        'ck "}}]}\n\ndata: not json\n\n',
        'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"fine."}}]}\n\ndata: [DONE]\n\n',
        'data: {"choices":[{"delta":{"content":"after done"}}]}\n\n',
      ]) {
        res.write(chunk);
      }
      res.end();
    });

    const answer = await run(`http://127.0.0.1:${provider.port}/v1`);
    expect(answer.deltas).toEqual(["Stock ", "fine."]);
    expect(answer.calls).toEqual([]);
    expect(provider.requests).toEqual([{ url: "/v1/chat/completions", authorization: "Bearer k" }]);
  });

  it("merges fragmented tool calls and keeps extra_content", async () => {
    const provider = await serve((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      for (const chunk of [
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","type":"function","function":{"name":"find_items","arguments":"{\\"sta"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"tus\\":\\"low\\"}"}}]}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
        'data: {"choices":[{"delta":{"tool_calls":[{"index":1,"id":"c2","type":"function","function":{"name":"draft_return","arguments":"{}"},"extra_content":{"k":"v"}}]}}]}\n\n',
        "data: [DONE]\n\n",
      ]) {
        res.write(chunk);
      }
      res.end();
    });

    const answer = await run(`http://127.0.0.1:${provider.port}/v1`);

    expect(answer.deltas).toEqual(["Hi"]);
    expect(answer.text).toBe("Hi");
    expect(answer.calls).toEqual([
      { id: "c1", type: "function", function: { name: "find_items", arguments: '{"status":"low"}' } },
      {
        id: "c2",
        type: "function",
        function: { name: "draft_return", arguments: "{}" },
        extra_content: { k: "v" },
      },
    ]);
  });

  it("sends tools and tool_choice only when given", async () => {
    const provider = await serve((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n');
    });
    const tools = [
      {
        type: "function" as const,
        function: { name: "find_items", description: "Find items", parameters: { type: "object" } },
      },
    ];

    await run(`http://127.0.0.1:${provider.port}/v1`, { tools, toolChoice: "none" });
    await run(`http://127.0.0.1:${provider.port}/v1`);

    expect(JSON.parse(provider.bodies[0])).toMatchObject({ tools, tool_choice: "none", stream: true });
    expect(JSON.parse(provider.bodies[1])).not.toHaveProperty("tools");
    expect(JSON.parse(provider.bodies[1])).not.toHaveProperty("tool_choice");
  });

  it("throws AiProviderError carrying the status", async () => {
    const provider = await serve((_req, res) => void res.writeHead(401).end("nope"));

    const error = await ask(`http://127.0.0.1:${provider.port}`).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).status).toBe(401);
  });

  it.each([
    { lines: 90, outcome: "resolves" },
    { lines: 110, outcome: "rejects" },
  ])("$outcome an answer of $lines lines of 100 kB", async ({ lines, outcome }) => {
    const line = `data: ${JSON.stringify({ choices: [{ delta: { content: "x".repeat(100_000) } }] })}\n`;
    const provider = await serve((_req, res) => void res.end(line.repeat(lines)));
    const answer = ask(`http://127.0.0.1:${provider.port}`);
    if (outcome === "resolves") await expect(answer).resolves.toHaveLength(lines);
    else await expect(answer).rejects.toMatchObject({ status: 502 });
  });

  it("does not follow a redirect", async () => {
    const internal = await serve((_req, res) => void res.end());
    const provider = await serve((_req, res) => {
      res.writeHead(307, { Location: `http://127.0.0.1:${internal.port}/` }).end();
    });

    await expect(ask(`http://127.0.0.1:${provider.port}`)).rejects.toMatchObject({ status: 307 });
    expect(internal.requests).toEqual([]);
  });

  it("gives up on a line that never ends", async () => {
    const provider = await serve((_req, res) => void res.end("x".repeat(1_100_000)));

    await expect(ask(`http://127.0.0.1:${provider.port}`)).rejects.toMatchObject({ status: 502 });
  });
});

describe("private endpoints", () => {
  it("never connects to an internal address unless the operator allows it", async () => {
    const internal = await serve((_req, res) => void res.end());

    for (const host of ["127.0.0.1", "localhost"]) {
      await expect(ask(`http://${host}:${internal.port}/v1`), host).rejects.toBeInstanceOf(BlockedAddressError);
    }
    expect(internal.requests).toEqual([]);
  });

  it("refuses plain HTTP unless the operator allows private endpoints", () => {
    expect(aiEndpointProblem("http://api.example.com/v1")).toContain("https");

    vi.stubEnv("AI_ALLOW_PRIVATE_ENDPOINTS", "true");
    expect(aiEndpointProblem("http://api.example.com/v1")).toBeNull();
  });

  it("does not send the key to a plain HTTP endpoint saved earlier", async () => {
    await expect(ask("http://api.example.com/v1")).rejects.toThrow("https");
  });

  it("refuses to save a local endpoint unless the operator allows it", () => {
    for (const endpoint of ["http://localhost:11434/v1", "http://192.168.1.5/v1", "http://[::1]/v1"]) {
      expect(aiEndpointProblem(endpoint), endpoint).toContain("AI_ALLOW_PRIVATE_ENDPOINTS");
    }
    expect(aiEndpointProblem("https://api.openai.com/v1")).toBeNull();

    vi.stubEnv("AI_ALLOW_PRIVATE_ENDPOINTS", "true");
    expect(aiEndpointProblem("http://localhost:11434/v1")).toBeNull();
  });
});
