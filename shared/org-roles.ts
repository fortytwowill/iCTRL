/**
 * Organisation roles: what an account may do inside one organisation. The platform role
 * (server/src/auth/access-control.ts) is a different axis.
 */
export type OrgRole = "master_admin" | "admin" | "user" | "read_only";

/**
 * Better Auth writes this for whoever creates an organisation. No route can assign it, so a
 * creator who was demoted or removed could not be restored.
 */
export const ORG_CREATOR_ROLE = "master_admin" satisfies OrgRole;

/** `owner` is Better Auth's own vocabulary; this product never hands it out. */
export const ORG_ADMIN_ROLES: readonly string[] = ["admin", "owner", ORG_CREATOR_ROLE];

/** What an administrator may hand out: never a level above their own. */
export const ASSIGNABLE_ORG_ROLES: readonly OrgRole[] = ["admin", "user", "read_only"];

const WRITER_ORG_ROLES: readonly string[] = [...ORG_ADMIN_ROLES, "user"];

/**
 * One spelling for a stored role: older rows and hand-run SQL can hold `"Read-Only"` or
 * `"master_admin "`. Every check of a stored role reads it through this.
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

export function isOrgAdminRole(role: string): boolean {
  return ORG_ADMIN_ROLES.includes(normaliseOrgRole(role));
}

/** Any other role may only read, including `member`, the column default that no route writes. */
export function canWriteOrgData(role: string): boolean {
  return WRITER_ORG_ROLES.includes(normaliseOrgRole(role));
}

/** For a submitted role. Exact, so every row this application writes has one spelling. */
export function isAssignableOrgRole(value: unknown): value is OrgRole {
  return (ASSIGNABLE_ORG_ROLES as readonly unknown[]).includes(value);
}

/** A stored role as the interface shows it: a role without write access is read-only. */
export function toOrgRole(stored: string): OrgRole {
  if (isOrgCreatorRole(stored)) return ORG_CREATOR_ROLE;
  if (isOrgAdminRole(stored)) return "admin";
  return canWriteOrgData(stored) ? "user" : "read_only";
}
