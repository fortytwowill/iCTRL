import { adminAc, userAc } from "better-auth/plugins/admin/access";

/**
 * Access control for the better-auth admin plugin.
 *
 * The plugin gates each `/api/auth/admin/*` endpoint on `hasPermission`, which
 * resolves the caller's `user.role` in this map and returns whatever that
 * role's `authorize` says. The plugin's `adminMiddleware` only requires that a
 * session exists, so this map is the sole authorization boundary for listing
 * accounts, setting passwords, impersonating users and granting roles.
 *
 * The roles below are better-auth's own: `adminAc` carries the full set of
 * admin statements except `user:impersonate-admins`, and `userAc` carries
 * none. They are reused rather than restated so that a statement added by a
 * future better-auth release does not silently fall to a stale local list.
 */

/** The only `user.role` value that confers platform administration. */
export const PLATFORM_ADMIN_ROLE = "platform_admin";

/**
 * Passed to `admin({ roles })`. Any role absent from this map is denied every
 * admin statement, because `hasPermission` finds no `authorize` to call.
 */
export const ADMIN_PLUGIN_ROLES = {
  [PLATFORM_ADMIN_ROLE]: adminAc,
  user: userAc,
};

/**
 * Passed to `admin({ adminRoles })`. This is what makes an account a protected
 * impersonation target: the plugin refuses to impersonate a user holding one
 * of these roles unless the caller also holds `user:impersonate-admins`, which
 * `adminAc` deliberately withholds. Every entry must be a key of
 * `ADMIN_PLUGIN_ROLES` or the plugin throws at startup.
 */
export const ADMIN_PLUGIN_ADMIN_ROLES = [PLATFORM_ADMIN_ROLE];
