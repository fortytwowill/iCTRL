// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";

/** The database error the mocked writes throw, matching the active constraint. */
let activeConstraint = "";

function uniqueViolation() {
  const error = new Error("duplicate key value violates unique constraint");
  Object.assign(error, { cause: { code: "23505", constraint_name: activeConstraint } });
  return error;
}

/** The rows whose name matches when case is ignored. */
let sameName: { id: string; name: string }[] = [];

const write = async () => {
  if (activeConstraint) throw uniqueViolation();
  return [{ id: "written" }];
};
const chain = { from: () => chain, where: () => chain, limit: async () => sameName };
const dbMock = {
  select: () => chain,
  insert: () => ({ values: () => ({ returning: write }) }),
  update: () => ({ set: () => ({ where: () => ({ returning: write }) }) }),
  transaction: (run: (tx: unknown) => unknown) => run(dbMock),
};

vi.mock("../db/index.js", () => ({ db: dbMock, accountDb: dbMock }));

vi.mock("../db/schema.js", () => ({
  vendors: {
    id: "id",
    organizationId: "organization_id",
    name: "name",
    contactInfo: "contact_info",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  categories: { id: "id", organizationId: "organization_id", name: "name" },
  items: { organizationId: "organization_id", category: "category", itemCode: "item_code" },
  projects: {
    projectId: "project_id",
    organizationId: "organization_id",
    projectName: "project_name",
    isActive: "is_active",
    createdAt: "created_at",
    updatedAt: "updated_at",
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
  const [{ default: vendorsRouter }, { default: projectsRouter }, { default: categoriesRouter }] = await Promise.all([
    import("./vendors.js"),
    import("./projects.js"),
    import("./categories.js"),
  ]);
  const app = express();
  app.use(express.json());
  app.use("/api/vendors", vendorsRouter);
  app.use("/api/projects", projectsRouter);
  app.use("/api/categories", categoriesRouter);
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  return { server, port: address.port };
}

describe("duplicate vendor, project and category names", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
    activeConstraint = "";
    sameName = [];
    ({ server, port } = await startServer());
  });

  afterEach(async () => {
    if (server) {
      const closing = server;
      await new Promise<void>((resolve) => closing.close(() => resolve()));
    }
    server = undefined;
  });

  const cases: {
    label: string;
    path: string;
    method: "POST" | "PATCH";
    body: Record<string, unknown>;
    constraint: string;
  }[] = [
    {
      label: "vendor create",
      path: "/api/vendors",
      method: "POST",
      body: { name: "Acme" },
      constraint: "vendors_org_name_idx",
    },
    {
      label: "vendor rename",
      path: "/api/vendors/v-1",
      method: "PATCH",
      body: { name: "Acme" },
      constraint: "vendors_org_name_idx",
    },
    {
      label: "project create",
      path: "/api/projects",
      method: "POST",
      body: { project_name: "Site A" },
      constraint: "projects_org_name_idx",
    },
    {
      label: "project rename",
      path: "/api/projects/p-1",
      method: "PATCH",
      body: { project_name: "Site A" },
      constraint: "projects_org_name_idx",
    },
  ];

  for (const testCase of cases) {
    it(`answers 409 on a duplicate ${testCase.label}`, async () => {
      activeConstraint = testCase.constraint;

      const response = await fetch(`http://127.0.0.1:${port}${testCase.path}`, {
        method: testCase.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(testCase.body),
      });
      const body: unknown = await response.json();

      expect(response.status).toBe(409);
      expect(body).toMatchObject({ error: expect.stringMatching(/already exists/i) });
    });
  }

  describe.each([
    ["/api/vendors", "name"],
    ["/api/projects", "project_name"],
    ["/api/categories", "name"],
  ])("%s with another spelling of a name in use", (path, field) => {
    const send = (method: string, url: string, name: string) =>
      fetch(`http://127.0.0.1:${port}${url}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: name }),
      });

    it("is refused on create and on rename", async () => {
      sameName = [{ id: "other", name: "ACME" }];

      for (const response of [await send("POST", path, "Acme"), await send("PATCH", `${path}/row-1`, "Acme")]) {
        expect(response.status).toBe(409);
        expect((await response.json()).error).toMatch(/already exists/i);
      }
    });

    it("is allowed for a free name, and for the row's own name in another case", async () => {
      expect((await send("POST", path, "Acme")).status).toBe(201);

      sameName = [{ id: "row-1", name: "ACME" }];
      expect((await send("PATCH", `${path}/row-1`, "Acme")).status).toBe(200);
    });

    it("does not block saving a row that already shares its name", async () => {
      // Both rows are older than the rule. An edit that keeps the name is not a rename.
      sameName = [
        { id: "row-1", name: "Acme" },
        { id: "other", name: "ACME" },
      ];

      expect((await send("PATCH", `${path}/row-1`, "Acme")).status).toBe(200);
    });
  });
});
