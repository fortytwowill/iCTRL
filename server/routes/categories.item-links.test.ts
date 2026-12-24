// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

/**
 * `items.category` is free text: nothing in the database keeps it in step
 * with the categories table. Renaming a category used to orphan every item
 * using its old name, and deleting one left items with a dead label.
 */

/** Rows the mocked `db.select()` hands back, in call order. */
const selectQueue: unknown[][] = [];
const itemUpdates: Record<string, unknown>[] = [];
const deletes: string[] = [];

function selectChain() {
  const chain = {
    from: () => chain,
    where: () => chain,
    limit: async () => selectQueue.shift() ?? [],
  };
  return chain;
}

// The transaction callback receives the same mocked handle as the route's db.
const dbMock = {
  select: () => selectChain(),
  // vi.resetModules() in beforeEach means the router is imported after mocks.
  transaction: async (run: (tx: unknown) => Promise<unknown>) => run(dbMock),
  update: (table: { __table?: string }) => ({
    set: (values: Record<string, unknown>) => ({
      where: () => {
        if (table.__table === "items") {
          itemUpdates.push(values);
          return Promise.resolve([]);
        }
        return {
          returning: async () => [{ id: "cat-1", name: values.name ?? "Tools" }],
          then: (resolve: (v: unknown) => void) => resolve([{ id: "cat-1", name: values.name ?? "Tools" }]),
        };
      },
    }),
  }),
  delete: () => ({
    where: () => ({
      returning: async () => {
        deletes.push("delete");
        return [{ id: "cat-1" }];
      },
    }),
  }),
};

vi.mock("../db/index.js", () => ({ db: dbMock, accountDb: dbMock }));

vi.mock("../db/schema.js", () => ({
  categories: {
    __table: "categories",
    id: "id",
    organizationId: "organization_id",
    name: "name",
    description: "description",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  items: {
    __table: "items",
    id: "id",
    itemCode: "item_code",
    organizationId: "organization_id",
    category: "category",
  },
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
  const { default: categoriesRouter } = await import("./categories.js");
  const app = express();
  app.use(express.json());
  app.use("/api/categories", categoriesRouter);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, port: (server.address() as AddressInfo).port };
}

describe("categories and the items that use them", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    selectQueue.length = 0;
    itemUpdates.length = 0;
    deletes.length = 0;
    const started = await startServer();
    server = started.server;
    port = started.port;
  });

  afterEach(async () => {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  });

  function del() {
    return fetch(new URL("/api/categories/cat-1", `http://127.0.0.1:${port}`), { method: "DELETE" });
  }

  function patch(body: unknown) {
    return fetch(new URL("/api/categories/cat-1", `http://127.0.0.1:${port}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  it("refuses to delete a category that items still use", async () => {
    selectQueue.push([{ name: "Tools" }], [{ itemCode: "FST-0041" }, { itemCode: "PWR-0113" }]);

    const response = await del();
    const body = (await response.json()) as { error?: string };

    expect(response.status).toBe(409);
    expect(body.error).toContain("FST-0041");
    expect(body.error).toContain("PWR-0113");
    expect(body.error).toContain("Reassign those items before deleting");
    expect(deletes, "the category was deleted anyway").toEqual([]);
  });

  it("deletes a category no item uses", async () => {
    selectQueue.push([{ name: "Tools" }], []);

    const response = await del();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "cat-1" });
    expect(deletes).toEqual(["delete"]);
  });

  it("carries items along when a category is renamed", async () => {
    // No other category has the new name; then the category itself.
    selectQueue.push([], [{ name: "Tools" }]);

    const response = await patch({ name: "Hand Tools" });

    expect(response.status).toBe(200);
    expect(itemUpdates).toEqual([{ category: "Hand Tools" }]);
  });

  it("leaves items alone when only the description changes", async () => {
    selectQueue.push([{ name: "Tools" }]);

    const response = await patch({ description: "Bin 4" });

    expect(response.status).toBe(200);
    expect(itemUpdates).toEqual([]);
  });
});
