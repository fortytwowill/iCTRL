// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The Express password guard cannot see sign-up or the admin plugin's user
 * endpoints, and an in-process `auth.api` call never passes through Express.
 * The hook on the Better Auth instance is the one place all of them meet.
 */

process.env.BETTER_AUTH_SECRET = "test-secret-not-a-real-one";

vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));
vi.mock("../../lib/email.js", () => ({ sendAccountEmail: vi.fn() }));

type Hook = (context: { path?: string; body?: unknown }) => Promise<unknown>;
let hook: Hook;
let authOptions: { rateLimit?: { enabled?: boolean; customRules?: Record<string, unknown> } };

beforeAll(async () => {
  // The module reads BETTER_AUTH_SECRET at load time, so import it after the
  // environment above is set.
  const mod = await import("./index.js");
  hook = mod.passwordPolicyHook as Hook;
  // The instance is a better-auth type with a very large options shape; only
  // the two rate-limit fields under test are needed here.
  const withOptions = mod.auth as unknown as { options: typeof authOptions };
  authOptions = withOptions.options;
});

describe("Better Auth password-policy hook", () => {
  it.each([
    ["/sign-up/email", { email: "weak@example.com", name: "Weak", password: "abcdefghij" }],
    ["/admin/create-user", { email: "weak-admin@example.com", name: "Weak", password: "abcdefghij" }],
    ["/admin/set-user-password", { userId: "user-1", newPassword: "abcdefghij" }],
  ])("refuses a password with no uppercase letter or digit on %s", async (path, body) => {
    await expect(hook({ path, body })).rejects.toMatchObject({
      status: "BAD_REQUEST",
      body: { code: "PASSWORD_POLICY_NOT_MET", message: expect.stringMatching(/uppercase/) },
    });
  });

  it.each(["/sign-in/email", "/request-password-reset"])("leaves %s untouched", async (path) => {
    await expect(hook({ path, body: { password: "abcdefghij" } })).resolves.toBeUndefined();
  });
});

describe("Better Auth rate limiting", () => {
  it("is enabled with tighter sign-up and password-reset rules", () => {
    expect(authOptions.rateLimit?.enabled).toBe(true);
    expect(authOptions.rateLimit?.customRules).toEqual({
      "/sign-up/email": { window: 60, max: 10 },
      "/request-password-reset": { window: 60, max: 5 },
      "/send-verification-email": { window: 60, max: 5 },
    });
  });
});
