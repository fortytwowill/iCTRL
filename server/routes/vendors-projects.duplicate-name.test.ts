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

vi.mock("../db/index.js", () => ({
  db: {
    insert: () => ({
      values: () => ({
        returning: async () => {
          throw uniqueViolation();
        },
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => {
            throw uniqueViolation();
          },
        }),
      }),
    }),
  },
}));

vi.mock("../db/schema.js", () => ({
  vendors: {
    id: "id",
    organizationId: "organization_id",
    name: "name",
    contactInfo: "contact_info",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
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
  const [{ default: vendorsRouter }, { default: projectsRouter }] = await Promise.all([
    import("./vendors.js"),
    import("./projects.js"),
  ]);
  const app = express();
  app.use(express.json());
  app.use("/api/vendors", vendorsRouter);
  app.use("/api/projects", projectsRouter);
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a TCP address");
  return { server, port: address.port };
}

describe("duplicate vendor and project names", () => {
  let server: Server | undefined;
  let port = 0;

  beforeEach(async () => {
    vi.resetModules();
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
});
