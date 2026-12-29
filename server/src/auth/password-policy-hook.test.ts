// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.BETTER_AUTH_SECRET = "test-secret-not-a-real-one";

vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));
vi.mock("../../lib/email.js", () => ({ sendAccountEmail: vi.fn() }));

type Hook = (context: { path?: string; body?: unknown }) => Promise<unknown>;
let hook: Hook;

beforeAll(async () => {
  // The module reads BETTER_AUTH_SECRET at load time, so import it after the
  // environment above is set.
  const mod = await import("./index.js");
  hook = mod.accountInputHook as Hook;
});

describe("Better Auth password-policy hook", () => {
  it.each([
    ["/sign-up/email", { email: "weak@example.com", name: "Weak", password: "abcdefghij" }],
    ["/admin/create-user", { email: "weak-admin@example.com", name: "Weak", password: "abcdefghij" }],
    ["/admin/set-user-password", { userId: "user-1", newPassword: "abcdefghij" }],
    ["/change-password", { currentPassword: "x", newPassword: "abcdefghij" }],
    ["/reset-password", { token: "t", newPassword: "abcdefghij" }],
    // The endpoint reads newPassword, so a strong value in the other field must not vouch for it.
    ["/admin/set-user-password", { userId: "user-1", password: "Strong-pass-123", newPassword: "abcdefghij" }],
  ])("refuses a password with no uppercase letter or digit on %s", async (path, body) => {
    await expect(hook({ path, body })).rejects.toMatchObject({
      status: "BAD_REQUEST",
      body: { code: "PASSWORD_POLICY_NOT_MET", message: expect.stringMatching(/uppercase/) },
    });
  });

  it.each([
    ["ALLUPPERCASE1", /lowercase/],
    ["NoDigitsHere", /number/],
    ["Sh0rtPwd", /10 characters/],
    ["", /required/],
    [undefined, /required/],
  ])("refuses %j as a new password and names the broken rule", async (newPassword, rule) => {
    await expect(hook({ path: "/change-password", body: { newPassword } })).rejects.toMatchObject({
      body: { code: "PASSWORD_POLICY_NOT_MET", message: expect.stringMatching(rule) },
    });
  });

  // A stolen session would otherwise outlive the password it was opened with.
  it.each([{}, { revokeOtherSessions: false }])("ends the other sessions on a password change sent %j", async (extra) => {
    const body = { currentPassword: "Old-Password-1", newPassword: "Str0ngPassword" };
    await expect(hook({ path: "/change-password", body: { ...body, ...extra } })).resolves.toEqual({
      context: { body: { ...body, revokeOtherSessions: true } },
    });
  });

  // The ledger listing repeats the name in every row, so every endpoint that stores one is capped.
  it.each([
    ["/sign-up/email", (name: string) => ({ name, password: "Str0ngPassword" })],
    ["/update-user", (name: string) => ({ name })],
    ["/sign-in/magic-link", (name: string) => ({ email: "a@example.com", name })],
    ["/admin/create-user", (name: string) => ({ name, password: "Str0ngPassword" })],
    ["/admin/update-user", (name: string) => ({ userId: "user-1", data: { name } })],
  ])("caps the display name on %s at 200 characters", async (path, body) => {
    await expect(hook({ path, body: body("x".repeat(200)) })).resolves.toBeUndefined();
    await expect(hook({ path, body: body("x".repeat(201)) })).rejects.toMatchObject({
      status: "BAD_REQUEST",
      body: { message: "name must be at most 200 characters" },
    });
  });

  it("caps the picture address on /update-user", async () => {
    await expect(hook({ path: "/update-user", body: { image: "x".repeat(2001) } })).rejects.toMatchObject({
      status: "BAD_REQUEST",
    });
  });

  it.each(["/sign-in/email", "/request-password-reset"])("leaves %s untouched", async (path) => {
    await expect(hook({ path, body: { password: "abcdefghij" } })).resolves.toBeUndefined();
  });
});
