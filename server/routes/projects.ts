import { Router, type Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import { projects } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { requireOrgWrite } from "../lib/org-write-guard.js";

const router = Router();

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

router.get("/", requireAuth, requireOrg, async (req: AuthRequest, res: Response) => {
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
    console.error("GET /api/projects failed", error);
    res.status(500).json({ error: "Failed to fetch projects" });
  }
});

router.post("/", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const projectName =
      typeof req.body?.project_name === "string" ? req.body.project_name.trim() : "";
    if (!projectName) {
      res.status(400).json({ error: "project_name is required" });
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
    console.error("POST /api/projects failed", error);
    res.status(500).json({ error: "Failed to create project" });
  }
});

router.patch("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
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

    const [updated] = await db
      .update(projects)
      .set(updates)
      .where(
        and(
          eq(projects.projectId, String(req.params.id)),
          eq(projects.organizationId, req.organizationId!),
        ),
      )
      .returning(projectColumns);

    if (!updated) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json(updated);
  } catch (error) {
    console.error("PATCH /api/projects/:id failed", error);
    res.status(500).json({ error: "Failed to update project" });
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgWrite, async (req: AuthRequest, res: Response) => {
  try {
    const [deleted] = await db
      .delete(projects)
      .where(
        and(
          eq(projects.projectId, String(req.params.id)),
          eq(projects.organizationId, req.organizationId!),
        ),
      )
      .returning({ project_id: projects.projectId });

    if (!deleted) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project_id: deleted.project_id });
  } catch (error) {
    console.error("DELETE /api/projects/:id failed", error);
    res.status(500).json({ error: "Failed to delete project" });
  }
});

export default router;
