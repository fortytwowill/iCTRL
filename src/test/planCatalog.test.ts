import { describe, expect, it } from "vitest";
import {
  getDowngradeTierComparison,
  getLowerTierOptions,
  getNextTier,
  getNextTierComparison,
} from "@/lib/planCatalog";

describe("plan catalog upgrade helpers", () => {
  it("resolves next tier correctly", () => {
    expect(getNextTier("starter")).toBe("business");
    expect(getNextTier("business")).toBe("enterprise");
    expect(getNextTier("enterprise")).toBeNull();
  });

  it("builds starter to business comparison", () => {
    const comparison = getNextTierComparison("starter");
    expect(comparison).not.toBeNull();
    expect(comparison?.current.key).toBe("starter");
    expect(comparison?.next.key).toBe("business");
    expect(comparison?.gainedUsers).toBe("+20 users");
    expect(comparison?.gainedItems).toBe("+500 items");
  });

  it("builds business to enterprise comparison", () => {
    const comparison = getNextTierComparison("business");
    expect(comparison).not.toBeNull();
    expect(comparison?.current.key).toBe("business");
    expect(comparison?.next.key).toBe("enterprise");
    expect(comparison?.gainedUsers).toBe("Unlimited users");
    expect(comparison?.gainedItems).toBe("Unlimited items");
  });

  it("returns null for enterprise comparison", () => {
    expect(getNextTierComparison("enterprise")).toBeNull();
  });

  it("returns lower tier downgrade options correctly", () => {
    expect(getLowerTierOptions("enterprise")).toEqual(["business", "starter"]);
    expect(getLowerTierOptions("business")).toEqual(["starter"]);
    expect(getLowerTierOptions("starter")).toEqual([]);
  });

  it("builds enterprise to starter downgrade comparison", () => {
    const comparison = getDowngradeTierComparison("enterprise", "starter");
    expect(comparison).not.toBeNull();
    expect(comparison?.current.key).toBe("enterprise");
    expect(comparison?.target.key).toBe("starter");
    expect(comparison?.lostUsers).toBe("Capped at 5 users");
    expect(comparison?.lostItems).toBe("Capped at 200 items");
  });

  it("rejects non-downgrade comparison paths", () => {
    expect(getDowngradeTierComparison("starter", "business")).toBeNull();
    expect(getDowngradeTierComparison("business", "business")).toBeNull();
  });
});
