import type { Request, Response, NextFunction } from "express";
import { isAPIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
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
  /** The caller's role in the active organisation, as `requireOrg` read it for this request. */
  orgRole?: string;
}

/**
 * Authenticates the caller. It does NOT require an organisation: a freshly
 * signed-up user has none yet and still has to reach /api/auth/me to be told
 * so. Routes that touch org-scoped data add requireOrg after this.
 */
export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  let session;
  try {
    session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  } catch (error) {
    // Only a refusal is a 401: the browser answers one by signing the person out, which a
    // database outage must not do.
    if (!isAPIError(error) || error.statusCode !== 401) {
      logError("Error reading the session:", error, undefined);
      res.status(500).json({ error: "Failed to verify your session" });
      return;
    }
  }

  if (!session?.user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const { id, email, emailVerified, name } = session.user;
  req.user = { id, email, emailVerified, name };
  req.userId = id;
  req.organizationId = session.session?.activeOrganizationId ?? undefined;
  next();
}

/** The account's membership of an organisation, readable outside an organisation's scope. */
export async function membershipOf(
  userId: string,
  organizationId: string,
): Promise<{ id: string; role: string } | undefined> {
  const [membership] = await accountDb
    .select({ id: member.id, role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, organizationId)))
    .limit(1);
  return membership;
}

/**
 * Proves the caller is still a member of the active organisation. Removing a member deletes
 * their `member` row but leaves `activeOrganizationId` in their live session, so the row is
 * read on every request: a removal or a role change applies at once.
 *
 * A removed member gets the no-active-organisation answer, which does not tell them that the
 * organisation is still there.
 */
export async function requireOrg(req: AuthRequest, res: Response, next: NextFunction) {
  const { organizationId } = req;
  try {
    const caller = organizationId ? await membershipOf(req.userId!, organizationId) : undefined;
    if (!organizationId || !caller) {
      res.status(403).json({ error: "No active organization" });
      return;
    }

    req.orgRole = caller.role;
    // Everything the rest of the request does sees this organisation's rows only.
    return runInOrg(organizationId, () => next(), req.userId);
  } catch (error) {
    logError("Error verifying organization membership:", error, organizationId);
    res.status(500).json({ error: "Failed to verify organization membership" });
  }
}
