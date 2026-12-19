/**
 * Organisation role vocabulary.
 *
 * These live in their own module because more than one route needs them and
 * because the modules that hold them must stay free of side effects: importing
 * a route module to borrow a constant drags in its database handles and its
 * middleware chain.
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
 * The role better-auth writes for whoever created the organisation. It must
 * stay in step with `creatorRole` in `server/src/auth/index.ts`, which is the
 * only writer of this value anywhere: no route in this application can assign
 * it, because it is deliberately absent from `ASSIGNABLE_ORG_ROLES`.
 *
 * That one-way door is why `server/routes/users.ts` refuses to change or remove
 * a membership holding it. An `admin` who demoted the creator would destroy a
 * standing that no application path could restore, and the last-administrator
 * rule would not notice, because the demotion leaves the demoting admin behind
 * as an administrator. better-auth's own `update-member-role` and
 * `remove-member` endpoints hold the same rule for `creatorRole`; this
 * application refuses those endpoints (see `auth-surface-guard.ts`) and so has
 * to hold it itself.
 */
export const ORG_CREATOR_ROLE = "master_admin";

/**
 * Whether a stored `member.role` is the creator's, whatever its spelling.
 *
 * `member.role` is free text written by more than one producer (this
 * application's routes, better-auth's organisation flows, hand-run SQL), so a
 * creator row can carry `"MASTER_ADMIN"`, `"master_admin "` or `"master-admin"`.
 * An exact comparison would let an `admin` demote or remove such a creator,
 * which no application path can undo. Use this for protecting the creator's
 * row only; authority checks elsewhere stay exact on purpose, so an odd
 * spelling never *gains* standing.
 */
/**
 * One spelling for a role name. Direct API writes, older rows and invitations
 * can carry `"Read-Only"` or `"read_only "`; comparing raw strings let such a
 * member keep write access. Only the checks that must not be bypassed use it.
 */
export function normaliseOrgRole(role: string): string {
  return role
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function isOrgCreatorRole(role: string): boolean {
  return normaliseOrgRole(role) === ORG_CREATOR_ROLE;
}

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
  return !READ_ONLY_ORG_ROLES.includes(normaliseOrgRole(role));
}
