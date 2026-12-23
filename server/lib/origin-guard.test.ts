// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createOriginGuard } from "./origin-guard.js";

async function startServer(trustProxy: boolean) {
  const app = express();
  if (trustProxy) app.set("trust proxy", true);
  app.use(createOriginGuard(["https://app.example", "http://localhost:8080"]));
  app.use(express.json());
  app.post("/api/write", (_req, res) => res.json({ ok: true }));
  app.get("/api/write", (_req, res) => res.json({ ok: true }));
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("createOriginGuard", () => {
  let server: Server | undefined;
  let port = 0;

  async function start(trustProxy = false) {
    ({ server, port } = await startServer(trustProxy));
  }

  async function write(origin?: string, headers: Record<string, string> = {}) {
    return fetch(new URL(`http://127.0.0.1:${port}/api/write`), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}), ...headers },
      body: "{}",
    });
  }

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    server = undefined;
  });

  it("refuses a state-changing request from a foreign origin", async () => {
    await start();
    const response = await write("http://evil.test");
    expect(response.status).toBe(403);
  });

  it("allows a configured origin and the API's own origin", async () => {
    await start();
    expect((await write("https://app.example/")).status).toBe(200);
    expect((await write(`http://127.0.0.1:${port}`)).status).toBe(200);
  });

  it("allows callers that send no Origin at all", async () => {
    await start();
    expect((await write()).status).toBe(200);
  });

  it("leaves safe methods alone", async () => {
    await start();
    const response = await fetch(new URL(`http://127.0.0.1:${port}/api/write`), {
      headers: { Origin: "http://evil.test" },
    });
    expect(response.status).toBe(200);
  });

  it("uses the forwarded protocol for the own-origin check behind a proxy", async () => {
    await start(true);
    const response = await write(undefined, {
      "X-Forwarded-Proto": "https",
      Host: "app.example",
    });
    expect(response.status).toBe(200);
  });
});
