import { describe, expect, it } from "vitest";
import { toUserRole } from "@/contexts/AuthContext";

/** What the browser offers has to match what the API allows (server/lib/org-roles.ts). */
describe("toUserRole", () => {
  it.each([
    ["master_admin", "master_admin"],
    ["Master-Admin ", "master_admin"],
    ["owner", "admin"],
    ["admin", "admin"],
    ["User", "user"],
    ["read-only", "read_only"],
    ["member", "read_only"],
    ["", "read_only"],
  ])("reads %j as %j", (stored, role) => {
    expect(toUserRole(stored)).toBe(role);
  });
});
