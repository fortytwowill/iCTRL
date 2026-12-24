// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The emailed magic link landed on the API, not on the application.
 *
 * `signInMagicLink` builds `{baseURL}/api/auth/magic-link/verify?token=…&
 * callbackURL=/` and the verify endpoint then resolves that `callbackURL`
 * against better-auth's own `baseURL`, which is the API's origin. Verification
 * succeeded and set the session, and the browser was then redirected to the
 * API root, which answers 404 with a blank body under a `default-src 'none'`
 * CSP. Rewriting the link's host made no difference, because the redirect is
 * built from `baseURL` either way: the `callbackURL` itself has to be absolute
 * and point at the web application.
 */

process.env.BETTER_AUTH_SECRET = "test-secret-not-a-real-one";

vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));

vi.mock("../../lib/email.js", () => ({
  sendAccountEmail: vi.fn(),
  sendEmail: vi.fn(),
}));

const API_ORIGIN = "http://localhost:3101";
const APP_ORIGIN = "http://localhost:8080";
const VERIFY_URL = `${API_ORIGIN}/api/auth/magic-link/verify?token=abc123&callbackURL=%2F`;

let resolveAppOrigin: (typeof import("./index.js"))["resolveAppOrigin"];
let withAbsoluteCallbacks: (typeof import("./index.js"))["withAbsoluteCallbacks"];

beforeAll(async () => {
  const mod = await import("./index.js");
  resolveAppOrigin = mod.resolveAppOrigin;
  withAbsoluteCallbacks = mod.withAbsoluteCallbacks;
});

describe("resolveAppOrigin", () => {
  it("prefers APP_URL, the same variable invitation links use", () => {
    expect(
      resolveAppOrigin({
        appUrl: "https://app.example",
        serverUrl: API_ORIGIN,
        isProduction: true,
      }),
    ).toBe("https://app.example");
  });

  it("strips trailing slashes and surrounding whitespace from APP_URL", () => {
    expect(
      resolveAppOrigin({
        appUrl: "  https://app.example//  ",
        serverUrl: API_ORIGIN,
        isProduction: true,
      }),
    ).toBe("https://app.example");
  });

  it("falls back to the Vite dev server outside production", () => {
    // This project's own dev setup: web on :8080, API on :3101.
    expect(
      resolveAppOrigin({
        appUrl: undefined,
        serverUrl: API_ORIGIN,
        isProduction: false,
      }),
    ).toBe(APP_ORIGIN);
  });

  it("falls back to the server's own origin in production", () => {
    // Express serves the built SPA from the API's origin there.
    expect(
      resolveAppOrigin({
        appUrl: "   ",
        serverUrl: "https://ictrl.example",
        isProduction: true,
      }),
    ).toBe("https://ictrl.example");
  });
});

describe("withAbsoluteCallbacks", () => {
  it("turns the relative callbackURL into one on the application's origin", () => {
    const rewritten = new URL(withAbsoluteCallbacks(VERIFY_URL, APP_ORIGIN));

    expect(rewritten.searchParams.get("callbackURL")).toBe(`${APP_ORIGIN}/`);
  });

  it("leaves the verify endpoint itself on the API", () => {
    const rewritten = new URL(withAbsoluteCallbacks(VERIFY_URL, APP_ORIGIN));

    expect(rewritten.origin).toBe(API_ORIGIN);
    expect(rewritten.pathname).toBe("/api/auth/magic-link/verify");
    expect(rewritten.searchParams.get("token")).toBe("abc123");
  });

  it("resolves a relative path against the application's origin", () => {
    const url = `${API_ORIGIN}/api/auth/magic-link/verify?token=t&callbackURL=%2Fdashboard`;

    expect(new URL(withAbsoluteCallbacks(url, APP_ORIGIN)).searchParams.get("callbackURL")).toBe(
      `${APP_ORIGIN}/dashboard`,
    );
  });

  it("keeps a callbackURL the client already sent as an absolute URL", () => {
    const url = `${API_ORIGIN}/api/auth/magic-link/verify?token=t&callbackURL=${encodeURIComponent("https://app.example/welcome")}`;

    expect(new URL(withAbsoluteCallbacks(url, APP_ORIGIN)).searchParams.get("callbackURL")).toBe(
      "https://app.example/welcome",
    );
  });

  it("rewrites the new-user and error callbacks too, and only when present", () => {
    const url = `${API_ORIGIN}/api/auth/magic-link/verify?token=t&callbackURL=%2F&newUserCallbackURL=%2Fwelcome&errorCallbackURL=%2Flogin`;

    const params = new URL(withAbsoluteCallbacks(url, APP_ORIGIN)).searchParams;
    expect(params.get("newUserCallbackURL")).toBe(`${APP_ORIGIN}/welcome`);
    expect(params.get("errorCallbackURL")).toBe(`${APP_ORIGIN}/login`);

    const without = new URL(withAbsoluteCallbacks(VERIFY_URL, APP_ORIGIN)).searchParams;
    expect(without.has("newUserCallbackURL")).toBe(false);
    expect(without.has("errorCallbackURL")).toBe(false);
  });
});
