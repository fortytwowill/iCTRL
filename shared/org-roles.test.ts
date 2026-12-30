// @vitest-environment node
import { describe, expect, it } from "vitest";
import { canWriteOrgData, isAssignableOrgRole, isOrgAdminRole, isOrgCreatorRole, toOrgRole } from "./org-roles.js";

describe("canWriteOrgData", () => {
  // A role stored by direct SQL or by a plugin route does not have to use the
  // exact spelling the UI writes. All of these once kept write access.
  it.each(["read_only ", " READ_ONLY", "Read_Only", "read-only", "read  only"])(
    "refuses the read-only role spelled %j",
    (role) => {
      expect(canWriteOrgData(role)).toBe(false);
    },
  );

  it.each(["user", "admin", "owner", "master_admin"])("allows a member whose role is %j", (role) => {
    expect(canWriteOrgData(role)).toBe(true);
  });

  // `member` is the column default, so a row inserted without a role reads as this.
  it.each(["member", "", "viewer", "admins"])("refuses the role %j, which is not one of the app's writers", (role) => {
    expect(canWriteOrgData(role)).toBe(false);
  });

  it.each(["User", " ADMIN", "Master-Admin"])("allows a writer spelled %j", (role) => {
    expect(canWriteOrgData(role)).toBe(true);
  });

  it("shares normalisation with the creator check", () => {
    expect(isOrgCreatorRole(" MASTER-ADMIN ")).toBe(true);
    expect(isOrgCreatorRole("admin")).toBe(false);
  });
});

describe("isOrgAdminRole", () => {
  it.each(["admin", "owner", "master_admin", "MASTER_ADMIN", "master-admin "])("accepts %j", (role) => {
    expect(isOrgAdminRole(role)).toBe(true);
  });

  it.each(["user", "read_only", "member", "", "not_admin"])("refuses %j", (role) => {
    expect(isOrgAdminRole(role)).toBe(false);
  });
});

describe("toOrgRole", () => {
  it.each([
    ["Master-Admin", "master_admin"],
    ["owner", "admin"],
    ["admin", "admin"],
    ["user", "user"],
    ["read_only", "read_only"],
    ["member", "read_only"],
    ["", "read_only"],
  ])("shows the stored role %j as %s", (stored, shown) => {
    expect(toOrgRole(stored)).toBe(shown);
  });
});

describe("isAssignableOrgRole", () => {
  it.each(["master_admin", "owner", "Admin", "member", undefined])("refuses %j", (role) => {
    expect(isAssignableOrgRole(role)).toBe(false);
  });
});
