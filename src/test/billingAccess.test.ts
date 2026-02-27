import { describe, expect, it } from "vitest";
import { canManageBilling, getBillingPermissionMessage } from "@/lib/billingAccess";

describe("billing role access", () => {
  it("allows only master_admin to manage billing", () => {
    expect(canManageBilling("master_admin")).toBe(true);
    expect(canManageBilling("admin")).toBe(false);
    expect(canManageBilling("user")).toBe(false);
    expect(canManageBilling("read_only")).toBe(false);
    expect(canManageBilling(null)).toBe(false);
  });

  it("returns permission guidance for non-master roles", () => {
    expect(getBillingPermissionMessage("master_admin")).toBe("");
    expect(getBillingPermissionMessage("admin")).toContain("Only master_admin");
    expect(getBillingPermissionMessage("user")).toContain("Only master_admin");
    expect(getBillingPermissionMessage("read_only")).toContain("Only master_admin");
  });
});
