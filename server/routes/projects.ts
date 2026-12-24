import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { projects, transactionLogs } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { orgRouter } from "../lib/org-router.js";
import { isNameTaken } from "../lib/name-taken.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { requireTextWithin } from "../lib/request-values.js";
import { ConflictError, sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const PROJECT_TEXT = { project_name: "name" } as const;

const NAMES = {
  table: projects,
  id: projects.projectId,
  organizationId: projects.organizationId,
  name: projects.projectName,
};

const DUPLICATE_NAME_MESSAGE = "A project with that name already exists";

// The client reads these fields verbatim off the JSON (src/types/inventory.ts),
// so every select aliases drizzle's camelCase columns back to snake_case.
const projectColumns = {
  project_id: projects.projectId,
  organization_id: projects.organizationId,
  project_name: projects.projectName,
  is_active: projects.isActive,
  created_at: projects.createdAt,
  updated_at: projects.updatedAt,
};

router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select(projectColumns)
      .from(projects)
      .where(eq(projects.organizationId, req.organizationId!))
      // Bounded reference data, capped so no client can pull an unbounded table.
      .orderBy(asc(projects.projectName))
      .limit(1000);
    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "GET /api/projects", "Failed to fetch projects");
  }
});

router.post("/", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, PROJECT_TEXT);
    const projectName = typeof req.body?.project_name === "string" ? req.body.project_name.trim() : "";
    if (!projectName) {
      res.status(400).json({ error: "project_name is required" });
      return;
    }

    if (await isNameTaken(NAMES, req.organizationId!, projectName)) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [created] = await db
      .insert(projects)
      .values({
        projectId: randomUUID(),
        organizationId: req.organizationId!,
        projectName,
        isActive: typeof req.body?.is_active === "boolean" ? req.body.is_active : true,
      })
      .returning(projectColumns);
    res.status(201).json(created);
  } catch (error) {
    if (isUniqueViolation(error, "projects_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    sendRouteError(res, error, "POST /api/projects", "Failed to create project");
  }
});

router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, PROJECT_TEXT);
    const updates: { projectName?: string; isActive?: boolean } = {};
    if (typeof req.body?.project_name === "string" && req.body.project_name.trim()) {
      updates.projectName = req.body.project_name.trim();
    }
    if (typeof req.body?.is_active === "boolean") {
      updates.isActive = req.body.is_active;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }

    if (updates.projectName && (await isNameTaken(NAMES, req.organizationId!, updates.projectName, String(req.params.id)))) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }

    const [updated] = await db
      .update(projects)
      .set(updates)
      .where(
        and(eq(projects.projectId, String(req.params.id)), eq(projects.organizationId, req.organizationId!)),
      )
      .returning(projectColumns);

    if (!updated) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    if (isUniqueViolation(error, "projects_org_name_idx")) {
      res.status(409).json({ error: DUPLICATE_NAME_MESSAGE });
      return;
    }
    sendRouteError(res, error, "PATCH /api/projects/:id", "Failed to update project");
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const deleted = await db.transaction(async (tx) => {
      const projectRow = and(
        eq(projects.projectId, String(req.params.id)),
        eq(projects.organizationId, req.organizationId!),
      );
      // Locked so a checkout committing its ledger row in between cannot be
      // deleted with the project it belongs to.
      const [project] = await tx
        .select({ projectId: projects.projectId })
        .from(projects)
        .where(projectRow)
        .limit(1)
        .for("update");
      if (!project) return null;

      const [history] = await tx
        .select({ id: transactionLogs.id })
        .from(transactionLogs)
        .where(
          and(
            eq(transactionLogs.organizationId, req.organizationId!),
            eq(transactionLogs.projectId, project.projectId),
          ),
        )
        .limit(1);
      if (history) {
        throw new ConflictError(
          "This project has ledger history and cannot be deleted. Mark it inactive instead.",
        );
      }

      const [row] = await tx.delete(projects).where(projectRow).returning({ project_id: projects.projectId });
      return row;
    });

    if (!deleted) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project_id: deleted.project_id });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/projects/:id", "Failed to delete project");
  }
});

export default router;
