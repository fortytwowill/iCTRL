// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from "vitest";

/** The real auth configuration, with an in-memory database and a captured mailbox. */
const { store, mail } = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [], rateLimit: [] } as Record<string, { emailVerified?: boolean }[]>,
  mail: [] as { to: string; subject: string; text: string }[],
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(store) };
});
vi.mock("../../db/index.js", () => ({ db: {} }));
vi.mock("../../lib/initial-organization.js", () => ({ resolveInitialOrganizationId: async () => null }));
vi.mock("../../lib/account-language.js", () => ({ accountLanguage: async () => null }));
vi.mock("../../lib/email.js", () => ({
  sendAccountEmail: async (message: { to: string; subject: string; text: string }) => {
    mail.push(message);
  },
}));

const SERVER = "http://localhost:3001";
const APP = "http://localhost:8080";
const PASSWORD = "Correct-horse-battery1";
const email = "newcomer@example.com";

let auth: typeof import("./index.js").auth;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", SERVER);
  vi.stubEnv("APP_URL", APP);
  ({ auth } = await import("./index.js"));
});

const signIn = () => auth.api.signInEmail({ body: { email, password: PASSWORD } });
const mailedLink = () => new URL(mail.at(-1)!.text.match(/https?:\/\/\S+/)![0]);

describe("email verification", () => {
  it("opens no session at sign-up and mails a link back to the application", async () => {
    const result = await auth.api.signUpEmail({
      body: { email, password: PASSWORD, name: "Newcomer", callbackURL: "/accept-invitation?invitation=abc" },
    });

    expect(result.token).toBeNull();
    expect(store.session).toHaveLength(0);
    await vi.waitFor(() => expect(mail).toHaveLength(1));
    expect(mail[0].to).toBe(email);
    expect(mailedLink().pathname).toBe("/api/auth/verify-email");
    expect(mailedLink().searchParams.get("callbackURL")).toBe(`${APP}/accept-invitation?invitation=abc`);
  });

  it("refuses the password until the address is confirmed, and mails a new link", async () => {
    await expect(signIn()).rejects.toMatchObject({ body: { code: "EMAIL_NOT_VERIFIED" } });

    expect(store.session).toHaveLength(0);
    await vi.waitFor(() => expect(mail).toHaveLength(2));
  });

  it("signs the owner in from the link, after which the password works", async () => {
    const response = await auth.handler(new Request(mailedLink()));

    expect(response.status).toBe(302);
    expect(response.headers.get("set-cookie")).toContain("session_token");
    expect(store.user[0].emailVerified).toBe(true);
    await expect(signIn()).resolves.toMatchObject({ user: { email } });
  });
});
