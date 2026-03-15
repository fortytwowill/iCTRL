import { describe, expect, it } from "vitest";
import { getBillingRouteForPlan } from "@/lib/planCatalog";

describe("billing route resolver", () => {
  it("routes paid tiers to billing page", () => {
    expect(getBillingRouteForPlan("starter")).toBe("/billing-plan");
    expect(getBillingRouteForPlan("business")).toBe("/billing-plan");
    expect(getBillingRouteForPlan("enterprise")).toBe("/billing-plan");
  });

  it("routes non-paid states to subscribe page", () => {
    expect(getBillingRouteForPlan("pending")).toBe("/subscribe");
    expect(getBillingRouteForPlan("trial")).toBe("/subscribe");
    expect(getBillingRouteForPlan("expired")).toBe("/subscribe");
    expect(getBillingRouteForPlan(null)).toBe("/subscribe");
    expect(getBillingRouteForPlan(undefined)).toBe("/subscribe");
  });
});
