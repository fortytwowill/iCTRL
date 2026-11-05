import type { Request, Response, NextFunction } from "express";
import { auth } from "../src/auth/index.js";

export interface AuthRequest extends Request {
  user?: { id: string; email: string; name: string };
  userId?: string;
  organizationId?: string;
  /** Platform-level role from the admin plugin, not the organisation role. */
  role?: string;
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
 */
export function requireOrg(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.organizationId) {
    res.status(403).json({ error: "No active organization" });
    return;
  }
  next();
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
