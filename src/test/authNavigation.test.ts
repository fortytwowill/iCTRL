import { describe, expect, it } from "vitest";
import {
  appendPlanToSubscribePath,
  buildLoginHref,
  buildTermsAcceptanceHref,
  getPaidPlanParam,
  getSafeInternalPath,
  getSafePostTermsPath,
  getSafePathFromLocation,
} from "@/lib/authNavigation";

describe("authNavigation", () => {
  it("accepts safe internal paths and rejects unsafe redirects", () => {
    expect(getSafeInternalPath("/subscribe")).toBe("/subscribe");
    expect(getSafeInternalPath("/subscribe?plan=starter")).toBe("/subscribe?plan=starter");
    expect(getSafeInternalPath("https://evil.com")).toBeNull();
    expect(getSafeInternalPath("//evil.com")).toBeNull();
    expect(getSafeInternalPath("/login")).toBeNull();
  });

  it("builds a safe path from a router location object", () => {
    expect(
      getSafePathFromLocation({
        pathname: "/scanner",
        search: "?mode=checkout",
        hash: "#active",
      }),
    ).toBe("/scanner?mode=checkout#active");
  });

  it("adds a selected plan only to subscribe redirects", () => {
    expect(appendPlanToSubscribePath("/subscribe", "business")).toBe("/subscribe?plan=business");
    expect(appendPlanToSubscribePath("/billing-plan", "business")).toBe("/billing-plan");
    expect(appendPlanToSubscribePath("/subscribe?plan=starter", "business")).toBe("/subscribe?plan=starter");
  });

  it("builds login URLs with safe params only", () => {
    expect(
      buildLoginHref({
        mode: "signup",
        next: "/subscribe",
        plan: "enterprise",
      }),
    ).toBe("/login?mode=signup&next=%2Fsubscribe&plan=enterprise");

    expect(
      buildLoginHref({
        mode: "signin",
        next: "https://evil.com",
      }),
    ).toBe("/login?mode=signin");
  });

  it("normalizes safe post-terms redirects", () => {
    expect(getSafePostTermsPath("/scanner?mode=checkout")).toBe("/scanner?mode=checkout");
    expect(getSafePostTermsPath("/legal/accept")).toBe("/");
    expect(getSafePostTermsPath("https://evil.com")).toBe("/");
  });

  it("builds legal acceptance URLs with safe next params only", () => {
    expect(buildTermsAcceptanceHref("/subscribe?plan=starter")).toBe(
      "/legal/accept?next=%2Fsubscribe%3Fplan%3Dstarter",
    );
    expect(buildTermsAcceptanceHref("/legal/accept")).toBe("/legal/accept");
  });

  it("normalizes the plan query param", () => {
    expect(getPaidPlanParam("starter")).toBe("starter");
    expect(getPaidPlanParam("trial")).toBeNull();
    expect(getPaidPlanParam(null)).toBeNull();
  });
});
