import { and, eq } from "drizzle-orm";
import type { NextFunction, Response } from "express";
import { db } from "../db/index.js";
import { member } from "../db/schema.js";
import { canWriteOrgData } from "./org-roles.js";
import type { AuthRequest } from "./auth-middleware.js";
import { logError } from "./error-reporting.js";

/**
 * Requires that the caller's membership of the active organisation may change
 * data. Mount after requireAuth and requireOrg on every mutating org-scoped
 * route.
 *
 * The `read_only` role used to be enforced only in the browser: `canWrite` in
 * src/contexts/AuthContext.tsx disabled the controls while every mutating route
 * was guarded by requireAuth + requireOrg alone, so a read-only member calling
 * the API directly could create, edit and delete inventory, ledger rows,
 * categories, locations, vendors and projects. A disabled button is not an
 * authorisation control.
 *
 * The membership row is re-read per request rather than taken from the session.
 * That costs one indexed lookup (member_org_user_idx) and buys two things: a
 * role change takes effect immediately instead of at next sign-in, and a member
 * removed from the organisation stops writing at once. Removal deletes the
 * `member` row but leaves `activeOrganizationId` in the session, so requireOrg
 * alone would still admit them.
 */
export async function requireOrgWrite(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const [caller] = await db
      .select({ role: member.role })
      .from(member)
      .where(
        and(
          eq(member.userId, req.userId!),
          eq(member.organizationId, req.organizationId!),
        ),
      )
      .limit(1);

    // No row means the caller is not a member of the organisation their session
    // still points at, which is a refusal rather than a missing role.
    if (!caller || !canWriteOrgData(caller.role)) {
      res
        .status(403)
        .json({ error: "Your role does not allow changes in this organization" });
      return;
    }

    next();
  } catch (error) {
    // Fail closed: a lookup that did not answer is not permission to write.
    logError("Error checking organization write permission:", error, req.organizationId);
    res.status(500).json({ error: "Failed to verify permissions" });
  }
}
