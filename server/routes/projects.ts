import type { Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { projects, transactionLogs } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { ConflictError } from "../lib/errors.js";
import { requireFreeName } from "../lib/name-taken.js";
import { orgRouter } from "../lib/org-router.js";
import { requireTextWithin, toRouteParam, toTrimmedString } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";

const router = orgRouter();

const PROJECT_TEXT = { project_name: "name" } as const;

const NAMES = {
  table: projects,
  id: projects.projectId,
  organizationId: projects.organizationId,
  name: projects.projectName,
  taken: new ConflictError("A project with that name already exists"),
};

/** The same refusal, for two identical names arriving at once. */
const CONSTRAINTS = { projects_org_name_idx: NAMES.taken };

const projectRow = (req: AuthRequest) =>
  and(eq(projects.projectId, toRouteParam(req.params.id)), eq(projects.organizationId, req.organizationId!));

// The client reads these names verbatim off the JSON (src/types/inventory.ts).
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
    const projectName = toTrimmedString(req.body?.project_name);
    if (!projectName) {
      res.status(400).json({ error: "project_name is required" });
      return;
    }
    await requireFreeName(NAMES, req.organizationId!, projectName);

    const [created] = await db
      .insert(projects)
      .values({
        projectId: randomUUID(),
        organizationId: req.organizationId!,
        projectName,
        // Not coerced: Boolean("false") is true.
        isActive: typeof req.body?.is_active === "boolean" ? req.body.is_active : true,
      })
      .returning(projectColumns);
    res.status(201).json(created);
  } catch (error) {
    sendRouteError(res, error, "POST /api/projects", "Failed to create project", CONSTRAINTS);
  }
});

router.patch("/:id", async (req: AuthRequest, res: Response) => {
  try {
    requireTextWithin(req.body, PROJECT_TEXT);
    const updates: { projectName?: string; isActive?: boolean } = {};
    const projectName = toTrimmedString(req.body?.project_name);
    if (projectName) updates.projectName = projectName;
    // Not coerced: Boolean("false") is true.
    if (typeof req.body?.is_active === "boolean") updates.isActive = req.body.is_active;

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ error: "No updatable fields supplied" });
      return;
    }
    if (projectName) await requireFreeName(NAMES, req.organizationId!, projectName, toRouteParam(req.params.id));

    const [updated] = await db.update(projects).set(updates).where(projectRow(req)).returning(projectColumns);

    if (!updated) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/projects/:id", "Failed to update project", CONSTRAINTS);
  }
});

router.delete("/:id", async (req: AuthRequest, res: Response) => {
  try {
    const found = await db.transaction(async (tx) => {
      // Locked, so a checkout committing its ledger row in between cannot be deleted with
      // the project it belongs to.
      const [project] = await tx
        .select({ projectId: projects.projectId })
        .from(projects)
        .where(projectRow(req))
        .limit(1)
        .for("update");
      if (!project) return false;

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

      await tx.delete(projects).where(projectRow(req));
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project_id: toRouteParam(req.params.id) });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/projects/:id", "Failed to delete project");
  }
});

export default router;
