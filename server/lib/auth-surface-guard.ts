import type { NextFunction, Request, Response } from "express";

/**
 * The organization plugin's endpoints that stay reachable. `toNodeHandler(auth)` mounts all of
 * them, and the rest break this product's rules:
 *
 * - `invite-member` and `update-member-role` accept `owner` however the roles are configured,
 *   and `accept-invitation` stores it, so an `admin` could make itself `owner`.
 * - `remove-member` and `leave` can remove an organisation's last administrator.
 * - `list-invitations`, `list-members` and `get-full-organization` show every member the
 *   addresses and pending invitations that only administrators may read.
 * - `delete` cascades every organisation-scoped table.
 *
 * The application has its own routes for what it needs of these. A list of what is allowed, so
 * an endpoint that a Better Auth upgrade adds stays closed until somebody looks at it.
 */
const ALLOWED_ORGANIZATION_PATHS = new Set([
  "/organization/set-active",
  "/organization/list",
  "/organization/get-active-member",
  "/organization/get-active-member-role",
  "/organization/has-permission",
]);

/**
 * The only spelling of a path this guard will judge: plain segments.
 *
 * better-auth builds a `new URL()` from the raw path, which resolves `..`, `%2e%2e` and `\`, so
 * `/x/../organization/list-members` runs `list-members`. No endpoint needs dots,
 * percent-encoding or empty segments, so every such path is refused.
 */
const PLAIN_PATH = /^(?:\/[\w-]+)*\/?$/;

/** Mount on `/api/auth`, before `toNodeHandler(auth)`. */
export function blockReimplementedAuthRoutes(req: Request, res: Response, next: NextFunction) {
  const path = req.path.toLowerCase().replace(/\/$/, "");
  const isOrganizationPath = path === "/organization" || path.startsWith("/organization/");
  if (PLAIN_PATH.test(req.path) && (!isOrganizationPath || ALLOWED_ORGANIZATION_PATHS.has(path))) {
    return next();
  }

  // 404 rather than 403: as far as this deployment's API contract goes these
  // endpoints do not exist, and saying so confirms nothing about the schema.
  return res.status(404).json({ error: "Not found" });
}
