// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  AiEndpointBlockedError,
  AiProviderError,
  aiEndpointProblem,
  isPublicAddress,
  streamChatCompletion,
  type AiConfig,
} from "./ai-provider.js";

// ai-provider.ts reads settings through org-settings, which opens the database; the stream needs none.
vi.mock("./org-settings.js", () => ({ readSettingObject: vi.fn() }));

// "rebind.test" passes any check on the name and resolves to this machine.
vi.mock("node:dns", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:dns")>();
  const lookup = (host: string, options: object, done: (...args: unknown[]) => void) =>
    host === "rebind.test"
      ? done(null, [{ address: "127.0.0.1", family: 4 }])
      : (real.lookup as (...args: unknown[]) => void)(host, options, done);
  return { ...real, default: { ...real, lookup }, lookup };
});

const CONFIG: AiConfig = { enabled: true, endpoint: "http://provider.test/v1", model: "m", apiKey: "k" };

const servers: Server[] = [];

async function serve(handler: RequestListener) {
  const requests: { url?: string; authorization?: string }[] = [];
  const server = createServer((req, res) => {
    requests.push({ url: req.url, authorization: req.headers.authorization });
    handler(req, res);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, requests };
}

function ask(endpoint: string): Promise<string[]> {
  return collect(
    streamChatCompletion(
      { ...CONFIG, endpoint },
      [{ role: "user", content: "hi" }],
      new AbortController().signal,
    ),
  );
}

async function collect(stream: AsyncGenerator<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const piece of stream) out.push(piece);
  return out;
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

describe("streamChatCompletion", () => {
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

    expect(await ask(`http://127.0.0.1:${provider.port}/v1`)).toEqual(["Stock ", "fine."]);
    expect(provider.requests).toEqual([{ url: "/v1/chat/completions", authorization: "Bearer k" }]);
  });

  it("throws AiProviderError carrying the status", async () => {
    const provider = await serve((_req, res) => void res.writeHead(401).end("nope"));

    const error = await ask(`http://127.0.0.1:${provider.port}`).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AiProviderError);
    expect((error as AiProviderError).status).toBe(401);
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
  it("never connects to an internal address, written out or behind a name", async () => {
    const internal = await serve((_req, res) => void res.end());

    for (const host of ["127.0.0.1", "[::ffff:127.0.0.1]", "2130706433", "localhost", "rebind.test"]) {
      await expect(ask(`http://${host}:${internal.port}/v1`), host).rejects.toBeInstanceOf(AiEndpointBlockedError);
    }
    expect(internal.requests).toEqual([]);
  });

  it("tells public addresses from the rest", () => {
    for (const address of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "2606:4700::1111"]) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      "0.0.0.0", "10.1.2.3", "100.100.100.200", "127.0.0.2", "169.254.169.254", "172.31.255.255",
      "192.168.1.1", "168.63.129.16", "224.0.0.1", "255.255.255.255", "::", "::1", "fd00::1",
      "fe80::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "not-an-address",
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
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
