// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { handleUncaughtError } from "./error-handler.js";
import { logError } from "./error-reporting.js";

vi.mock("./error-reporting.js", () => ({ logError: vi.fn() }));

let server: Server;
let base: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "1kb" }));
  app.post("/api/echo", (req, res) => void res.json(req.body));
  const boom = () => {
    throw new Error("password=hunter2");
  };
  app.get("/api/boom", boom);
  app.get("/boom", boom);
  app.use(handleUncaughtError);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
beforeEach(() => vi.clearAllMocks());

const post = (body: string) =>
  fetch(`${base}/api/echo`, { method: "POST", headers: { "Content-Type": "application/json" }, body });

describe("the last error handler", () => {
  it("answers a malformed body as the caller's mistake, without logging it", async () => {
    const res = await post("{");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid request" });
    expect(logError).not.toHaveBeenCalled();
  });

  it("says when a body is too large", async () => {
    const res = await post(JSON.stringify({ text: "x".repeat(2000) }));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "Request too large" });
  });

  it("logs a thrown error and keeps its text out of the answer", async () => {
    const res = await fetch(`${base}/api/boom`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong" });
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it("answers in plain text outside the API, with no stack page", async () => {
    const res = await fetch(`${base}/boom`);
    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toMatch(/^text\/plain/);
    const body = await res.text();
    expect(body).not.toContain("hunter2");
    expect(body).not.toContain("<pre>");
  });
});
