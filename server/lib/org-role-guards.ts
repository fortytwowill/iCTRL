import type { NextFunction, Response } from "express";
import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { member } from "../db/schema.js";
import type { AuthRequest } from "./auth-middleware.js";
import { logError } from "./error-reporting.js";
import { ORG_ADMIN_ROLES, ORG_CREATOR_ROLE, normaliseOrgRole } from "./org-roles.js";

/**
 * Reads the caller's own membership of the active organisation and requires its
 * role to be one of `allowed`. Mount after requireAuth and requireOrg.
 */
function requireOrgRoles(allowed: readonly string[], refusal: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const [caller] = await db
        .select({ role: member.role })
        .from(member)
        .where(and(eq(member.userId, req.userId!), eq(member.organizationId, req.organizationId!)))
        .limit(1);

      if (!caller || !allowed.includes(normaliseOrgRole(caller.role))) {
        res.status(403).json({ error: refusal });
        return;
      }

      next();
    } catch (error) {
      logError("Error checking organization role:", error, req.organizationId);
      res.status(500).json({ error: "Failed to verify permissions" });
    }
  };
}

/**
 * Reads the caller's own membership of the active organisation and requires it
 * to be an administrative one. Mount after requireAuth and requireOrg.
 */
export const requireOrgAdmin = requireOrgRoles(ORG_ADMIN_ROLES, "Organization administrators only");

/** The organisation's creator only: configuration that spends money or reaches third parties. */
export const requireOrgMasterAdmin = requireOrgRoles(
  [ORG_CREATOR_ROLE],
  "Only the organization's master admin can change configuration",
);
