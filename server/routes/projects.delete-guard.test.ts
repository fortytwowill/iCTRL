// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * Deleting a project with checkout history used to succeed. The ledger row
 * kept the deleted project id, so the outstanding balance on that item could
 * no longer be attributed to a project — and no return could reverse it.
 */
const selectQueue: unknown[][] = [];
const deletes: string[] = [];

function selectChain() {
  const chain: Record<string, unknown> = {
    from: () => chain,
    where: () => chain,
    limit: () => chain,
    for: () => chain,
    then: (resolve: (v: unknown) => void) => Promise.resolve().then(() => resolve(selectQueue.shift() ?? [])),
  };
  return chain;
}

vi.mock("../db/index.js", () => ({
  get accountDb() {
    return (this as { db?: unknown }).db;
  },
  db: {
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      run({
        select: () => selectChain(),
        delete: () => ({
          where: () => ({
            returning: async () => {
              deletes.push("project");
              return [{ project_id: "p-1" }];
            },
          }),
        }),
      }),
  },
}));

vi.mock("../db/schema.js", () => ({
  projects: { projectId: "project_id", organizationId: "organization_id" },
  transactionLogs: { id: "id", organizationId: "organization_id", projectId: "project_id" },
}));

vi.mock("../lib/auth-middleware.js", () => ({
  requireAuth: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req.userId = "user-1";
    req.organizationId = "org-1";
    next();
  },
  requireOrg: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../lib/org-write-guard.js", () => ({
  requireOrgWrite: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

async function startServer() {
  // Static import cannot see the mocks: beforeEach calls vi.resetModules() so
  // every test gets a router bound to fresh scripted queues.
  const { default: projectsRouter } = await import("./projects.js");
  const app = express();
  app.use(express.json());
  app.use("/api/projects", projectsRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("DELETE /api/projects/:id", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    deletes.length = 0;
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function del() {
    return fetch(new URL(`/api/projects/p-1`, `http://127.0.0.1:${port}`), { method: "DELETE" });
  }

  it("refuses a project with ledger history", async () => {
    selectQueue.push([{ projectId: "p-1" }], [{ id: "log-1" }]);

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toMatch(/ledger history.*mark it inactive/i);
    expect(deletes, "the project was deleted anyway").toEqual([]);
  });

  it("answers 404 for a project the org does not own", async () => {
    selectQueue.push([]);

    const response = await del();

    expect(response.status).toBe(404);
    expect(deletes).toEqual([]);
  });

  it("deletes a project with no ledger history", async () => {
    selectQueue.push([{ projectId: "p-1" }], []);

    const response = await del();

    expect(response.status).toBe(200);
    expect(deletes).toEqual(["project"]);
  });
});
