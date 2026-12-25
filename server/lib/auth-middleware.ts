import type { Request, Response, NextFunction } from "express";
import { and, eq } from "drizzle-orm";
import { auth } from "../src/auth/index.js";
import { accountDb } from "../db/index.js";
import { member } from "../db/schema.js";
import { runInOrg } from "../db/scope.js";
import { logError } from "./error-reporting.js";

export interface AuthRequest extends Request {
  user?: { id: string; email: string; name: string; emailVerified: boolean };
  userId?: string;
  organizationId?: string;
  /** Platform-level role from the admin plugin, not the organisation role. */
  role?: string;
  /**
   * The caller's role in the active organisation, as `requireOrg` read it from
   * the `member` table. Only set once requireOrg has run.
   */
  orgRole?: string;
}

/**
 * Authenticates the caller. It does NOT require an organisation: a freshly
 * signed-up user has none yet and still has to reach /api/auth/me to be told
 * so. Routes that touch org-scoped data add requireOrg after this.
 */
export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    // better-auth expects a real Headers instance; passing Express's plain
    // header object silently yields no session and logs everyone out.
    const session = await auth.api.getSession({
      headers: new Headers(req.headers as Record<string, string>),
    });

    if (!session?.user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    req.user = {
      id: session.user.id,
      email: session.user.email,
      emailVerified: session.user.emailVerified,
      name: session.user.name,
    };
    req.userId = session.user.id;
    req.organizationId = session.session?.activeOrganizationId ?? undefined;
    req.role = (session.user as { role?: string }).role ?? "user";
    next();
  } catch {
    res.status(401).json({ error: "Unauthorized" });
  }
}

/**
 * Every org-scoped query must filter on req.organizationId. Without this guard
 * a handler that writes `eq(table.organizationId, req.organizationId!)` would
 * compare against undefined and either throw or, worse, match nothing while
 * looking like it worked.
 *
 * It also proves the caller is still a member of that organisation, which is
 * not the same question. Removing a member deletes their `member` row but
 * leaves `activeOrganizationId` in their live session, so a presence check
 * alone kept answering them: the inventory, the transaction logs, the
 * locations, the categories, the vendors, the projects, the settings and the
 * member list with every colleague's name and email address. Only writes
 * refused, because `requireOrgWrite` re-reads the membership and this did not.
 * The check belongs here because this is the one guard every org-scoped route
 * already mounts; a separate guard would be a line nine routers could forget.
 *
 * The row is re-read per request rather than trusted from the session, for the
 * same reasons as `requireOrgWrite`: one indexed lookup on member_org_user_idx
 * buys immediate effect for both a removal and a role change. The role is
 * published on the request as `orgRole` so a handler that needs it does not
 * have to ask again.
 *
 * The refusal deliberately reuses the no-active-organisation wording. A
 * removed member learns only that they have no organisation, not that the one
 * they were removed from is still there.
 */
export async function requireOrg(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.organizationId) {
    res.status(403).json({ error: "No active organization" });
    return;
  }

  try {
    const [caller] = await accountDb
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, req.userId!), eq(member.organizationId, req.organizationId)))
      .limit(1);

    if (!caller) {
      res.status(403).json({ error: "No active organization" });
      return;
    }

    req.orgRole = caller.role;
    // Everything the rest of the request does sees this organisation's rows only.
    return runInOrg(req.organizationId, () => next(), req.userId);
  } catch (error) {
    // Fail closed: a lookup that did not answer is not proof of membership.
    logError("Error verifying organization membership:", error, req.organizationId);
    res.status(500).json({ error: "Failed to verify organization membership" });
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.role || !roles.includes(req.role)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  };
}
