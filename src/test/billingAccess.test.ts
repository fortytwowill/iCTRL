import { describe, expect, it } from "vitest";
import {
  canAccessBillingPlan,
  canAccessSubscribePage,
  canManageBilling,
  getBillingPermissionMessage,
  getUnauthorizedBillingRedirect,
  shouldShowBillingNav,
  shouldShowBillingPlanCta,
} from "@/lib/billingAccess";

describe("billing role access", () => {
  it("allows only master_admin to manage billing", () => {
    expect(canManageBilling("master_admin")).toBe(true);
    expect(canManageBilling("admin")).toBe(false);
    expect(canManageBilling("user")).toBe(false);
    expect(canManageBilling("read_only")).toBe(false);
    expect(canManageBilling(null)).toBe(false);
  });

  it("restricts billing page visibility to master_admin", () => {
    expect(canAccessBillingPlan("master_admin")).toBe(true);
    expect(shouldShowBillingNav("master_admin")).toBe(true);
    expect(shouldShowBillingPlanCta("master_admin")).toBe(true);

    expect(canAccessBillingPlan("admin")).toBe(false);
    expect(shouldShowBillingNav("user")).toBe(false);
    expect(shouldShowBillingPlanCta("read_only")).toBe(false);
  });

  it("allows subscribe only for master_admin and preserved billing-owner recovery", () => {
    expect(
      canAccessSubscribePage({
        role: "master_admin",
        isBillingOwner: false,
        subscriptionStatus: "active",
      })
    ).toBe(true);

    expect(
      canAccessSubscribePage({
        role: "read_only",
        isBillingOwner: true,
        subscriptionStatus: "canceled",
      })
    ).toBe(true);

    expect(
      canAccessSubscribePage({
        role: "read_only",
        isBillingOwner: true,
        subscriptionStatus: "expired",
      })
    ).toBe(true);

    expect(
      canAccessSubscribePage({
        role: "read_only",
        isBillingOwner: true,
        subscriptionStatus: "pending",
      })
    ).toBe(false);

    expect(
      canAccessSubscribePage({
        role: "read_only",
        isBillingOwner: false,
        subscriptionStatus: "expired",
      })
    ).toBe(false);

    expect(
      canAccessSubscribePage({
        role: "admin",
        isBillingOwner: true,
        subscriptionStatus: "expired",
      })
    ).toBe(false);
  });

  it("redirects unauthorized billing access to the dashboard", () => {
    expect(getUnauthorizedBillingRedirect()).toBe("/");
  });

  it("returns permission guidance for non-master roles", () => {
    expect(getBillingPermissionMessage("master_admin")).toBe("");
    expect(getBillingPermissionMessage("admin")).toContain("Only master_admin");
    expect(getBillingPermissionMessage("user")).toContain("Only master_admin");
    expect(getBillingPermissionMessage("read_only")).toContain("Only master_admin");
  });
});
