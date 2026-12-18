import type { NextFunction, Request, Response } from "express";

/**
 * Refuses the better-auth plugin endpoints that this application reimplements
 * with stricter rules.
 *
 * `server/index.ts` mounts the entire plugin surface with
 * `toNodeHandler(auth)`. That is the right default for sign-in, sessions and
 * password reset, but the organization plugin also ships its own member,
 * invitation and organisation-lifecycle endpoints. Those were written against
 * better-auth's own role vocabulary (`owner`, `admin`, `member`) and its own
 * rules, neither of which match this product's:
 *
 * - `invite-member` and `update-member-role` validate a submitted role against
 *   the union of better-auth's default role keys and any configured custom
 *   ones, so `owner` is accepted no matter how `organization({ roles })` is
 *   configured. `ORG_ADMIN_ROLES` counts `owner` as an organisation
 *   administrator, and the creator guard protects only `creatorRole`, which is
 *   `master_admin` here. An `admin` could therefore grant itself `owner`.
 * - `accept-invitation` writes `invitation.role` into `member.role` without
 *   consulting `ASSIGNABLE_ORG_ROLES`, which is the rule
 *   `POST /api/auth/invitations/accept` enforces.
 * - `remove-member` and `leave` know nothing of the "an organisation keeps at
 *   least one administrator" rule that `server/routes/users.ts` holds under a
 *   row lock.
 * - `list-invitations` exposes pending invitation ids and roles to any member,
 *   which `GET /api/invitations` deliberately restricts to administrators.
 * - `get-full-organization` and `list-members` do the same thing by another
 *   door. `getFullOrganization` answers with `members` and `invitations`
 *   together, so any member — `read_only` included — could read every
 *   colleague's name and email address alongside every pending invitation's
 *   address, role, inviter and expiry. Blocking `list-invitations` while
 *   leaving these two open closed the front door and left the side one ajar.
 * - `delete` and `update` have no counterpart in this application at all;
 *   organisation deletion cascades every domain table.
 *
 * Reconfiguring the plugin cannot express these rules, so the endpoints are
 * refused instead. This is safe because nothing in the client calls them: the
 * only consumer of the organization plugin anywhere in the repository is
 * `auth.api.setActiveOrganization` in `server/routes/auth.ts`, which is an
 * in-process call and does not pass through Express middleware.
 *
 * The guard must be mounted on `/api/auth` *before* `toNodeHandler(auth)`.
 */

/**
 * Paths refused by the guard, relative to the `/api/auth` mount.
 *
 * Read endpoints the application might plausibly want (`set-active`, `list`,
 * `get-active-member`) are left alone, as are every sign-in, session,
 * password-reset, magic-link and admin-plugin route. The two member-directory
 * reads are not among them: see the `get-full-organization` note above.
 */
export const BLOCKED_AUTH_SUBPATHS: readonly string[] = [
  // Invitation lifecycle: /api/invitations and
  // /api/auth/invitations/accept own this, with role and admin checks.
  "/organization/invite-member",
  "/organization/accept-invitation",
  "/organization/reject-invitation",
  "/organization/cancel-invitation",
  "/organization/list-invitations",
  "/organization/list-user-invitations",
  "/organization/get-invitation",
  // Member directory reads: GET /api/users owns the member list and restricts
  // it to administrators. getFullOrganization also returns the pending
  // invitations, which is what list-invitations above is blocked for.
  "/organization/get-full-organization",
  "/organization/list-members",
  // Membership and role writes: /api/users owns these, with the assignable-role
  // list and the last-administrator rule.
  "/organization/update-member-role",
  "/organization/remove-member",
  "/organization/leave",
  // Organisation lifecycle: no application route offers update or delete, and
  // a delete cascades every org-scoped table. Create is reimplemented in
  // server/routes/auth.ts so slug races answer 400, not 500.
  "/organization/update",
  "/organization/delete",
  "/organization/create",
  // Dynamic access control is not enabled; these would only ever add a second
  // role vocabulary on top of the one this app already struggles to keep single.
  "/organization/create-role",
  "/organization/update-role",
  "/organization/delete-role",
  "/organization/list-roles",
  "/organization/get-role",
];

/**
 * Normalises a request path for comparison.
 *
 * Percent-decoded, lower-cased and stripped of a trailing slash, so that no
 * spelling of the same path walks past the list. Over-blocking a near-miss is
 * the safe direction for this guard.
 *
 * The decode is why this is not a plain string compare. `req.path` is not
 * decoded, so `/organization/get%2Dfull%2Dorganization` misses an exact match
 * on the literal spelling. Today better-auth's own router does not match that
 * spelling either, so it answers 404 anyway — but that is the router's
 * behaviour protecting the member directory, not this guard's, and the two
 * can drift apart in a dependency bump. A malformed escape sequence makes
 * decodeURIComponent throw; the raw path is then compared, which still blocks
 * every spelling the list names literally.
 */
function normalise(path: string) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // Malformed percent-encoding: compare what arrived.
  }
  const lowered = decoded.toLowerCase();
  return lowered.length > 1 && lowered.endsWith("/")
    ? lowered.slice(0, -1)
    : lowered;
}

const blocked = new Set(BLOCKED_AUTH_SUBPATHS.map(normalise));

export function blockReimplementedAuthRoutes(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (!blocked.has(normalise(req.path))) {
    return next();
  }

  // 404 rather than 403: as far as this deployment's API contract goes these
  // endpoints do not exist, and saying so confirms nothing about the schema.
  return res.status(404).json({ error: "Not found" });
}
