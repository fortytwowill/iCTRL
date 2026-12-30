// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import express, { type NextFunction, type Response } from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { AuthRequest } from "./auth-middleware.js";
import { orgRouter } from "./org-router.js";

/** Stand-ins for the session and membership lookups: the caller names its own standing. */
vi.mock("./auth-middleware.js", () => ({
  requireAuth: (req: AuthRequest, res: Response, next: NextFunction) => {
    if (req.get("x-user")) next();
    else res.status(401).end();
  },
  requireOrg: (req: AuthRequest, res: Response, next: NextFunction) => {
    req.orgRole = req.get("x-role");
    if (req.orgRole) next();
    else res.status(403).end();
  },
}));

let server: Server;
let handled = 0;

beforeAll(async () => {
  const router = orgRouter();
  router.all("/thing", (_req, res) => {
    handled++;
    res.json({ ok: true });
  });
  router.post("/echo", (req, res) => res.json(req.body));
  server = express().use(router).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
});

afterAll(() => {
  server.close();
});

const NOBODY = {};
const OUTSIDER = { "x-user": "u" };
const READER = { "x-user": "u", "x-role": "read_only" };
const WRITER = { "x-user": "u", "x-role": "user" };

// The route itself declares no guard: that is the case a forgotten guard used to produce.
it.each([
  ["GET", "nobody", NOBODY, 401],
  ["GET", "an outsider", OUTSIDER, 403],
  ["GET", "a read-only member", READER, 200],
  ["POST", "nobody", NOBODY, 401],
  ["POST", "an outsider", OUTSIDER, 403],
  ["POST", "a read-only member", READER, 403],
  ["PUT", "a read-only member", READER, 403],
  ["PATCH", "a read-only member", READER, 403],
  ["DELETE", "a read-only member", READER, 403],
  ["POST", "a writing member", WRITER, 200],
  ["PATCH", "a writing member", WRITER, 200],
  ["DELETE", "a writing member", WRITER, 200],
])("%s from %s answers as the role allows", async (method, _who, headers, status) => {
  handled = 0;
  const { port } = server.address() as AddressInfo;

  const response = await fetch(`http://127.0.0.1:${port}/thing`, { method, headers });

  expect(response.status).toBe(status);
  expect(handled).toBe(status === 200 ? 1 : 0);
});

// Parsing costs time and memory, so nobody gets it before they are known.
it("reads a request body only once the caller is signed in", async () => {
  const { port } = server.address() as AddressInfo;
  const post = (headers: Record<string, string>, body: string) =>
    fetch(`http://127.0.0.1:${port}/echo`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body,
    });

  expect((await post(NOBODY, "{ not json")).status).toBe(401);
  expect((await post(WRITER, "{ not json")).status).toBe(400);
  expect((await post(WRITER, '{"a":"\\u0000"}')).status).toBe(400);
  expect(await (await post(WRITER, '{"a":1}')).json()).toEqual({ a: 1 });
});
