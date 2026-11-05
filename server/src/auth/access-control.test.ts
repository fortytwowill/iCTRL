// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultStatements } from "better-auth/plugins/admin/access";
import {
  ADMIN_PLUGIN_ADMIN_ROLES,
  ADMIN_PLUGIN_ROLES,
  PLATFORM_ADMIN_ROLE,
} from "./access-control.js";

/**
 * These tests guard the platform-admin boundary.
 *
 * The admin plugin gates every `/api/auth/admin/*` endpoint on
 * `hasPermission`, which does `roles[callerRole].authorize(permissions)` and
 * trusts the result. The plugin's own `adminMiddleware` checks only that a
 * session exists, so this role map is the entire authorization boundary for
 * account listing, password setting, impersonation and role granting.
 *
 * A previous configuration gave both `platform_admin` and `user` the literal
 * `authorize: () => ({ success: true })`. Because `defaultRole` is `user` and
 * an absent `user.role` also resolves to `user`, every authenticated account
 * passed every check. These tests assert the ordinary role is inert, so that
 * regression cannot return silently.
 */

/** Every statement the admin plugin can ask `authorize` about. */
const ALL_ADMIN_PERMISSIONS: ReadonlyArray<readonly [string, string]> =
  Object.entries(defaultStatements).flatMap(([resource, actions]) =>
    (actions as readonly string[]).map(
      (action) => [resource, action] as readonly [string, string],
    ),
  );

describe("admin plugin role map", () => {
  it("exposes exactly the platform_admin and user roles", () => {
    expect(Object.keys(ADMIN_PLUGIN_ROLES).sort()).toEqual([
      PLATFORM_ADMIN_ROLE,
      "user",
    ]);
  });

  it("treats only platform_admin as an administrator role", () => {
    expect(ADMIN_PLUGIN_ADMIN_ROLES).toEqual([PLATFORM_ADMIN_ROLE]);
  });

  it("covers every documented admin statement", () => {
    // Guards the loops below against silently testing nothing if better-auth
    // changes the shape of `defaultStatements`.
    expect(ALL_ADMIN_PERMISSIONS.length).toBeGreaterThan(0);
    expect(ALL_ADMIN_PERMISSIONS).toContainEqual(["user", "set-password"]);
    expect(ALL_ADMIN_PERMISSIONS).toContainEqual(["user", "impersonate"]);
    expect(ALL_ADMIN_PERMISSIONS).toContainEqual(["user", "set-role"]);
    expect(ALL_ADMIN_PERMISSIONS).toContainEqual(["user", "list"]);
  });
});

describe("the ordinary `user` platform role", () => {
  it.each(ALL_ADMIN_PERMISSIONS)(
    "is denied %s:%s",
    (resource, action) => {
      const result = ADMIN_PLUGIN_ROLES.user.authorize({ [resource]: [action] });
      expect(result.success).toBe(false);
    },
  );

  it("is denied a request combining several statements", () => {
    const result = ADMIN_PLUGIN_ROLES.user.authorize({
      user: ["list", "set-password"],
      session: ["revoke"],
    });
    expect(result.success).toBe(false);
  });

  it("holds no statements at all", () => {
    for (const actions of Object.values(ADMIN_PLUGIN_ROLES.user.statements)) {
      expect(actions).toEqual([]);
    }
  });
});

describe("the platform_admin role", () => {
  const grantedToPlatformAdmin = ALL_ADMIN_PERMISSIONS.filter(
    // Impersonating another administrator is withheld deliberately; asserted
    // separately below.
    ([resource, action]) => !(resource === "user" && action === "impersonate-admins"),
  );

  it.each(grantedToPlatformAdmin)("is allowed %s:%s", (resource, action) => {
    const result = ADMIN_PLUGIN_ROLES[PLATFORM_ADMIN_ROLE].authorize({
      [resource]: [action],
    });
    expect(result.success).toBe(true);
  });

  it("cannot impersonate another administrator", () => {
    const result = ADMIN_PLUGIN_ROLES[PLATFORM_ADMIN_ROLE].authorize({
      user: ["impersonate-admins"],
    });
    expect(result.success).toBe(false);
  });
});
