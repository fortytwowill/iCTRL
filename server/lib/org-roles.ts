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
 * which no application path can undo.
 */
/**
 * One spelling for a role name. Direct API writes, older rows and invitations
 * can carry `"Read-Only"` or `"master_admin "`. Every check of a stored role
 * reads it through this, so a creator whose row is protected keeps the
 * authority it is protected for. Values an administrator submits are still
 * matched exactly, by `isAssignableOrgRole`.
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

/** Whether a stored role may manage the organisation's members. */
export function isOrgAdminRole(role: string): boolean {
  return ORG_ADMIN_ROLES.includes(normaliseOrgRole(role));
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
 * Matching is exact and case-sensitive, so that every row this application
 * writes carries the one canonical spelling.
 */
export function isAssignableOrgRole(value: unknown): value is string {
  return typeof value === "string" && ASSIGNABLE_ORG_ROLES.includes(value);
}

/**
 * Organisation roles that may change data. Anything else may only read.
 *
 * That includes `"member"`, the column default of `member.role`
 * (server/db/schema.ts): no route writes it, so a row holding it was never given
 * a role. An administrator can assign one under Management.
 */
export const WRITER_ORG_ROLES = [...ORG_ADMIN_ROLES, "user"];

/**
 * Whether a role may change organisation-scoped data.
 *
 * `toUserRole` in src/contexts/AuthContext.tsx is the client-side mirror of this;
 * the two must agree, or the UI offers a control the API refuses.
 */
export function canWriteOrgData(role: string): boolean {
  return WRITER_ORG_ROLES.includes(normaliseOrgRole(role));
}
