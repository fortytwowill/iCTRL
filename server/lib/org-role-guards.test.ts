// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { AuthRequest } from "./auth-middleware.js";
import { requireOrgAdmin, requireOrgMasterAdmin, requireOrgWrite } from "./org-role-guards.js";

/** Runs a guard as `requireOrg` leaves the request: with the caller's current role on it. */
function run(guard: typeof requireOrgWrite, orgRole: string | undefined) {
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const next = vi.fn();
  guard({ organizationId: "org-1", orgRole } as AuthRequest, { status } as never, next);
  return { allowed: next.mock.calls.length === 1, status: status.mock.calls[0]?.[0 as never], body: json.mock.calls[0]?.[0] };
}

describe.each([
  { name: "requireOrgWrite", guard: requireOrgWrite, allows: ["user", "admin", "owner", "master_admin"], refuses: ["read_only", "member", ""] },
  { name: "requireOrgAdmin", guard: requireOrgAdmin, allows: ["admin", "owner", "Master-Admin"], refuses: ["user", "read_only", "member"] },
  { name: "requireOrgMasterAdmin", guard: requireOrgMasterAdmin, allows: ["master_admin"], refuses: ["admin", "owner", "user", "read_only"] },
])("$name", ({ guard, allows, refuses }) => {
  it.each(allows)("allows %j", (role) => {
    expect(run(guard, role)).toMatchObject({ allowed: true, status: undefined });
  });

  it.each(refuses)("refuses %j without naming the role or the organisation", (role) => {
    const { allowed, status, body } = run(guard, role);
    expect({ allowed, status }).toEqual({ allowed: false, status: 403 });
    expect(JSON.stringify(body)).not.toMatch(/read_only|org-1/);
  });

  it("refuses when requireOrg did not run", () => {
    expect(run(guard, undefined)).toMatchObject({ allowed: false, status: 403 });
  });
});
