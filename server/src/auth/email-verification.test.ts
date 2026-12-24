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
vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));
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

/** A browser: it keeps the cookies it is given and sends them back. */
function browser() {
  const jar = new Map<string, string>();
  return async (url: string | URL, body?: object) => {
    const response = await auth.handler(
      new Request(new URL(url, SERVER), {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Origin: APP,
          Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      jar.set(name, value);
    }
    return response;
  };
}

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
    const open = browser();
    // The first sign-in on this device: it proves that this browser knows the password.
    expect((await open("/api/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(403);
    await vi.waitFor(() => expect(mail).toHaveLength(3));
    const response = await open(mailedLink());

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${APP}/`);
    expect(response.headers.get("set-cookie")).toContain("session_token");
    expect(store.user[0].emailVerified).toBe(true);
    await expect(signIn()).resolves.toMatchObject({ user: { email } });
  });
});

/** Confirming proves who owns the address, not who chose the password. */
describe("the password an address was registered with", () => {
  const signUp = (address: string, password = PASSWORD) => ({
    email: address,
    password,
    name: "Somebody",
    callbackURL: "/accept-invitation?invitation=abc",
  });
  const signInWith = (address: string, password: string) =>
    auth.api.signInEmail({ body: { email: address, password } });

  it("is kept when the link is opened in the browser that registered", async () => {
    const own = browser();
    mail.length = 0;
    await own("/api/auth/sign-up/email", signUp("same@example.com"));
    await vi.waitFor(() => expect(mail).toHaveLength(1));

    const response = await own(mailedLink());

    expect(response.headers.get("location")).toBe(`${APP}/accept-invitation?invitation=abc`);
    await expect(signInWith("same@example.com", PASSWORD)).resolves.toMatchObject({ token: expect.any(String) });
  });

  it("is dropped in any other browser, where the owner chooses one instead", async () => {
    mail.length = 0;
    await browser()("/api/auth/sign-up/email", signUp("owner@example.com"));
    await vi.waitFor(() => expect(mail).toHaveLength(1));

    const response = await browser()(mailedLink());

    const landing = new URL(response.headers.get("location")!);
    expect(landing.origin + landing.pathname).toBe(`${APP}/login`);
    expect(landing.searchParams.get("confirmed")).toBe("1");
    expect(landing.searchParams.get("next")).toBe("/accept-invitation?invitation=abc");
    await expect(signInWith("owner@example.com", PASSWORD)).rejects.toMatchObject({ status: "UNAUTHORIZED" });

    const chosen = "Another-battery-staple2";
    await auth.api.resetPassword({ body: { newPassword: chosen, token: landing.searchParams.get("token")! } });
    await expect(signInWith("owner@example.com", chosen)).resolves.toMatchObject({ token: expect.any(String) });
    await expect(signInWith("owner@example.com", PASSWORD)).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  });

  it("is dropped for a browser whose own sign-up came second", async () => {
    mail.length = 0;
    await browser()("/api/auth/sign-up/email", signUp("second@example.com"));
    await vi.waitFor(() => expect(mail).toHaveLength(1));
    const owner = browser();
    // Answered like a first sign-up, and nothing is stored or sent.
    expect((await owner("/api/auth/sign-up/email", signUp("second@example.com", "Owners-own-choice3"))).status).toBe(200);

    const response = await owner(mailedLink());

    expect(response.headers.get("location")).toContain("/login?");
    await expect(signInWith("second@example.com", PASSWORD)).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  });

  // The library does this one, not our hooks, so an upgrade could silently undo it.
  it("is dropped when the address is confirmed by a sign-in link, even in the registering browser", async () => {
    mail.length = 0;
    const registrant = browser();
    await registrant("/api/auth/sign-up/email", signUp("linked@example.com"));
    await vi.waitFor(() => expect(mail).toHaveLength(1));
    await registrant("/api/auth/sign-in/magic-link", { email: "linked@example.com", callbackURL: `${APP}/` });
    await vi.waitFor(() => expect(mail).toHaveLength(2));

    const response = await registrant(mailedLink());

    expect(response.headers.get("set-cookie")).toContain("session_token");
    await expect(signInWith("linked@example.com", PASSWORD)).rejects.toMatchObject({ status: "UNAUTHORIZED" });
  });

  it("is not touched by a link that is forged or used again", async () => {
    const forged = await browser()("/api/auth/verify-email?token=e30.e30.x&callbackURL=%2F");
    expect(forged.headers.get("location")).toContain("error=INVALID_TOKEN");

    // same@example.com is confirmed already, so its old link changes nothing.
    await expect(signInWith("same@example.com", PASSWORD)).resolves.toMatchObject({ token: expect.any(String) });
  });
});
