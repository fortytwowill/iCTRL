// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import workspaceRouter from "./ai-workspace.js";

let callerRole = "master_admin";
let usageRow: { cap: number; inputTokens: number; outputTokens: number; estimatedTokens: number; reservedTokens: number } | undefined;
let selectCalls = 0;

vi.mock("../db/index.js", () => ({
  db: {
    select: () => {
      selectCalls += 1;
      const chain = {
        from: () => chain,
        where: () => chain,
        limit: async () => usageRow ? [usageRow] : [],
      };
      return chain;
    },
  },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "u1";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.orgRole = callerRole;
    next();
  },
}));

describe("AI workspace monthly usage", () => {
  let server: Server;
  let port = 0;

  beforeEach(async () => {
    callerRole = "master_admin";
    usageRow = { cap: 100, inputTokens: 2, outputTokens: 3, estimatedTokens: 9, reservedTokens: 11 };
    selectCalls = 0;
    const app = express();
    app.use("/api/ai", workspaceRouter);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("returns aggregate usage and the cap to the master admin", async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/usage`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      month: expect.stringMatching(/^\d{4}-\d{2}$/),
      cap: 100,
      usedTokens: 25,
    });
    expect(selectCalls).toBe(1);
  });

  it("refuses usage access for other organization roles before reading it", async () => {
    callerRole = "admin";
    const response = await fetch(`http://127.0.0.1:${port}/api/ai/usage`);
    expect(response.status).toBe(403);
    expect(selectCalls).toBe(0);
  });
});
