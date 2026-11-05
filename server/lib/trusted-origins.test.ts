// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DEFAULT_DEV_ORIGIN,
  parseTrustedOrigins,
  resolveCorsOrigins,
} from "./trusted-origins.js";

/**
 * `cors({ origin: true })` reflects whatever `Origin` the request carries and,
 * with `credentials: true`, tells the browser the response may be read. On a
 * cookie-authenticated API that lets another site drive it as the signed-in
 * user. The previous configuration fell back to exactly that whenever
 * BETTER_AUTH_TRUSTED_ORIGINS was unset, which is the shipped docker-compose
 * case, and the comment above it described the opposite intent.
 *
 * The resolver must therefore never be able to produce a reflect-anything
 * result: it returns a list of origins and nothing else.
 */

describe("parseTrustedOrigins", () => {
  it("splits a comma-separated list", () => {
    expect(parseTrustedOrigins("https://a.example,https://b.example")).toEqual([
      "https://a.example",
      "https://b.example",
    ]);
  });

  it("trims whitespace and drops empty entries", () => {
    expect(
      parseTrustedOrigins(" https://a.example , ,, https://b.example "),
    ).toEqual(["https://a.example", "https://b.example"]);
  });

  it("returns an empty list for an absent or blank value", () => {
    expect(parseTrustedOrigins(undefined)).toEqual([]);
    expect(parseTrustedOrigins("")).toEqual([]);
    expect(parseTrustedOrigins("   ")).toEqual([]);
    expect(parseTrustedOrigins(",,,")).toEqual([]);
  });

  it("de-duplicates repeated origins", () => {
    expect(
      parseTrustedOrigins("https://a.example,https://a.example"),
    ).toEqual(["https://a.example"]);
  });
});

describe("resolveCorsOrigins", () => {
  it("uses the configured origins when there are any", () => {
    expect(
      resolveCorsOrigins({
        trustedOrigins: "https://app.example",
        isProduction: true,
      }),
    ).toEqual(["https://app.example"]);
  });

  it("honours configured origins in development too", () => {
    expect(
      resolveCorsOrigins({
        trustedOrigins: "https://app.example",
        isProduction: false,
      }),
    ).toEqual(["https://app.example"]);
  });

  it("allows no cross-origin request in production when unconfigured", () => {
    // Fail closed. The SPA is served from this same origin in production, and
    // same-origin requests need no CORS headers at all, so an empty list is
    // not an outage: it refuses only genuine cross-origin callers.
    for (const trustedOrigins of [undefined, "", "   "]) {
      expect(
        resolveCorsOrigins({ trustedOrigins, isProduction: true }),
      ).toEqual([]);
    }
  });

  it("falls back to the dev origin outside production", () => {
    expect(
      resolveCorsOrigins({ trustedOrigins: undefined, isProduction: false }),
    ).toEqual([DEFAULT_DEV_ORIGIN]);
  });

  it("never returns a value that would reflect any origin", () => {
    // The regression guard: an array is the only shape this may return, so no
    // configuration can turn into `origin: true`.
    for (const isProduction of [true, false]) {
      for (const trustedOrigins of [undefined, "", "https://a.example"]) {
        const result = resolveCorsOrigins({ trustedOrigins, isProduction });
        expect(Array.isArray(result)).toBe(true);
        expect(result).not.toContain("*");
        for (const origin of result) {
          expect(typeof origin).toBe("string");
        }
      }
    }
  });
});
