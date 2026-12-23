// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { rejectNulBytes } from "./nul-byte-guard.js";

describe("rejectNulBytes", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    const app = express();
    app.use(express.json());
    app.use(rejectNulBytes);
    app.post("/api/inventory/items", (req, res) => res.json({ ok: true, body: req.body }));
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    port = (server!.address() as AddressInfo).port;
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    server = undefined;
  });

  function post(path: string, body?: unknown) {
    return fetch(new URL(`http://127.0.0.1:${port}${path}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("refuses a NUL in the URL, the form Postgres rejects with a 500", async () => {
    const response = await post("/api/inventory/items%00");
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBe("Invalid characters");
  });

  it.each([
    ["value", { item_code: "a-1001\u0000" }],
    ["key", { "\u0000item_code": "a-1001" }],
    ["nested value", { data: { label: "a\u0000b" } }],
  ])("refuses a NUL in a body %s", async (_label, body) => {
    const response = await post("/api/inventory/items", body);
    expect(response.status).toBe(400);
  });

  it("passes a clean request through unchanged", async () => {
    const response = await post("/api/inventory/items", { item_code: "a-1001" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, body: { item_code: "a-1001" } });
  });
});
