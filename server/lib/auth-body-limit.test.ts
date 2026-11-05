// @vitest-environment node
import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { AUTH_BODY_LIMIT_BYTES, limitAuthBody } from "./auth-body-limit.js";

/**
 * Regression test for an unbounded unauthenticated surface: `express.json({
 * limit: '1mb' })` is mounted after every `/api/auth` mount in
 * `server/index.ts`, because better-auth reads the raw stream, so no
 * server-chosen cap applied to sign-in, sign-up, forget-password or
 * magic-link. An anonymous caller sized the pre-authentication allocation in
 * the one process that serves every tenant.
 *
 * The middleware must also leave the request stream unread, or the fix would
 * break sign-in exactly the way parsing first does — hence the sentinel below,
 * which asserts the body is still readable after the middleware ran.
 */

/** A sentinel standing in for `toNodeHandler(auth)`, which reads the raw stream. */
function startServer() {
  const app = express();
  app.use("/api/auth", limitAuthBody);
  app.use("/api/auth", (req, res) => {
    let bytes = 0;
    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
    });
    req.on("end", () => {
      res.json({ reached: true, bytes, consumed: req.readableEnded });
    });
  });
  return new Promise<{ server: Server; port: number }>((resolve) => {
    const server = app.listen(0, () => {
      resolve({ server, port: (server.address() as AddressInfo).port });
    });
  });
}

async function withServer<T>(
  run: (call: (init: RequestInit) => Promise<Response>) => Promise<T>,
) {
  const { server, port } = await startServer();
  try {
    return await run((init) =>
      fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, init),
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

describe("limitAuthBody", () => {
  it("passes an ordinary sign-in body through with the stream still unread", async () => {
    await withServer(async (call) => {
      const body = JSON.stringify({ email: "a@b.ca", password: "secret" });
      const response = await call({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });

      expect(response.status).toBe(200);
      // The handler behind the middleware read every byte itself: proof the
      // middleware did not consume the stream.
      expect(await response.json()).toEqual({
        reached: true,
        bytes: Buffer.byteLength(body),
        consumed: true,
      });
    });
  });

  it("refuses a body that declares more than the cap", async () => {
    await withServer(async (call) => {
      const response = await call({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.alloc(AUTH_BODY_LIMIT_BYTES + 1, 0x61),
      });

      expect(response.status).toBe(413);
    });
  });

  it("allows a body exactly at the cap", async () => {
    await withServer(async (call) => {
      const response = await call({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: Buffer.alloc(AUTH_BODY_LIMIT_BYTES, 0x61),
      });

      expect(response.status).toBe(200);
    });
  });

  it("refuses a chunked body, which declares no length to hold it to", async () => {
    await withServer(async (call) => {
      // A ReadableStream body makes undici send Transfer-Encoding: chunked
      // with no Content-Length, which is the case that would otherwise reach
      // better-call's unset body_size_limit and stay unbounded.
      const response = await call({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        duplex: "half",
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("{}"));
            controller.close();
          },
        }),
      } as RequestInit);

      expect(response.status).toBe(411);
    });
  });

  it("lets a GET through, which carries no body", async () => {
    await withServer(async (call) => {
      const response = await call({ method: "GET" });
      expect(response.status).toBe(200);
    });
  });
});
