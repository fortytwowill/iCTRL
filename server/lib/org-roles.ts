/**
 * Organisation role vocabulary.
 *
 * These live in their own module because more than one route needs them and
 * because the modules that hold them must stay free of side effects: importing
 * a route module to borrow a constant drags in its database handles and its
 * middleware chain. `server/routes/users.ts` re-exports both lists so existing
 * importers keep working.
 *
 * This is a different axis from the platform role in
 * `server/src/auth/access-control.ts`: that one describes the account, this one
 * describes an account's standing inside one organisation.
 */

/**
 * Organisation roles that may manage other members. `member.role` for the
 * active organisation, not `req.role`.
 *
 * `owner` is included because better-auth's organization plugin can write it
 * (its default role set is `owner`/`admin`/`member`) even though this product
 * never hands it out.
 */
export const ORG_ADMIN_ROLES = ["admin", "owner", "master_admin"];

/**
 * Roles an administrator is allowed to hand out. `owner` and `master_admin`
 * are deliberately absent: ownership is not reassignable, so an admin cannot
 * promote an account (or an invitee) past their own level.
 */
export const ASSIGNABLE_ORG_ROLES = ["admin", "user", "read_only"];

/**
 * Whether a value is a role an administrator may assign.
 *
 * Use this on any path that writes `member.role` from data the request did not
 * have to prove it was allowed to choose — in particular an `invitation.role`,
 * since the `invitation` table has a second writer in better-auth's own
 * `invite-member` endpoint, which validates against its own role vocabulary
 * rather than this one.
 *
 * Matching is exact and case-sensitive, because every consumer of `member.role`
 * compares it exactly: a stored `"ADMIN"` would satisfy no check in the
 * codebase and would read as an ordinary member with an administrator's label.
 */
export function isAssignableOrgRole(value: unknown): value is string {
  return typeof value === "string" && ASSIGNABLE_ORG_ROLES.includes(value);
}

/**
 * Organisation roles that may read but not change anything.
 *
 * This is a deny-list rather than an allow-list of writers on purpose.
 * `member.role` has a column default of `"member"` (server/db/schema.ts) and
 * better-auth's own organisation flows can write values from their vocabulary,
 * so an allow-list of known writers would silently strip write access from any
 * membership row this application did not create itself. Adding a new
 * view-only role therefore means adding it here too.
 */
export const READ_ONLY_ORG_ROLES = ["read_only"];

/**
 * Whether a role may change organisation-scoped data.
 *
 * `canWrite` in src/contexts/AuthContext.tsx is the client-side mirror of this;
 * the two must agree, or the UI offers a control the API refuses.
 */
export function canWriteOrgData(role: string): boolean {
  return !READ_ONLY_ORG_ROLES.includes(role);
}
