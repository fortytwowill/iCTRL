// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** The limit follows the mailbox, because the caller's network address is easy to change. */
const { store, mail, texts } = vi.hoisted(() => ({
  texts: [] as string[],
  store: { user: [], session: [], account: [], verification: [], rateLimit: [] } as Record<string, unknown[]>,
  mail: [] as string[],
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(store) };
});
vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));
vi.mock("../../lib/initial-organization.js", () => ({ resolveInitialOrganizationId: async () => null }));
vi.mock("../../lib/account-language.js", () => ({ accountLanguage: async () => null }));
vi.mock("../../lib/email.js", () => ({
  sendAccountEmail: async (message: { to: string; text: string }) => {
    mail.push(message.to);
    texts.push(message.text);
  },
}));

let auth: typeof import("./index.js").auth;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3001");
  ({ auth } = await import("./index.js"));
});

const PASSWORD = "Correct-horse-battery1";
const headers = new Headers();
const signUp = (email: string) => auth.api.signUpEmail({ body: { email, password: PASSWORD, name: "N" } });

describe("account mail to one address", () => {
  beforeEach(() => {
    mail.length = 0;
  });

  it.each([
    [
      "reset links",
      async (email: string) => {
        await signUp(email);
        await vi.waitFor(() => expect(mail).toHaveLength(1));
        mail.length = 0;
        return () => auth.api.requestPasswordReset({ body: { email } });
      },
    ],
    ["sign-in links", async (email: string) => () => auth.api.signInMagicLink({ body: { email }, headers })],
    [
      "confirmation links",
      async (email: string) => {
        await signUp(email);
        await vi.waitFor(() => expect(mail).toHaveLength(1));
        return () => auth.api.sendVerificationEmail({ body: { email } });
      },
    ],
  ])("stops after five %s, with the same answer as before", async (what, prepare) => {
    const email = `${what.replaceAll(" ", "-")}@example.com`;
    const send = await prepare(email);
    const first = await send();

    for (let i = 0; i < 7; i++) expect(await send()).toEqual(first);

    await vi.waitFor(() => expect(mail).toHaveLength(5));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mail).toEqual(Array(5).fill(email));
  });

  it("counts each caller's network address apart", async () => {
    const email = "callers@example.com";
    const sendFrom = (address: string) =>
      auth.api.signInMagicLink({
        body: { email },
        headers,
        request: new Request("http://localhost:3001", { headers: { "x-forwarded-for": address } }),
      });

    for (let i = 0; i < 7; i++) await sendFrom("192.0.2.1");
    await sendFrom("192.0.2.2");

    await vi.waitFor(() => expect(mail).toEqual(Array(6).fill(email)));
  });
});

describe("somebody else asking for an address's mail", () => {
  const SERVER = "http://localhost:3001";
  let callers = 0;
  const cookiesOf = (response: Response) =>
    response.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  /** Each call comes from a network address of its own. */
  const askLink = (email: string, cookie = "") =>
    auth.handler(
      new Request(`${SERVER}/api/auth/sign-in/magic-link`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: SERVER,
          "X-Forwarded-For": `203.0.113.${++callers}`,
          Cookie: cookie,
        },
        body: JSON.stringify({ email }),
      }),
    );
  /** Signs in from a mailed link and keeps only what stays after signing out. */
  async function signedInBefore(email: string): Promise<string> {
    mail.length = texts.length = 0;
    await askLink(email);
    await vi.waitFor(() => expect(texts).toHaveLength(1));
    const response = await auth.handler(new Request(/https?:\/\/\S+/.exec(texts[0]!)![0]));
    return cookiesOf(response)
      .split("; ")
      .filter((cookie) => !cookie.startsWith("better-auth."))
      .join("; ");
  }

  it("does not stop the links of a browser that has signed in to the account", async () => {
    const own = await signedInBefore("target@example.com");
    const other = await signedInBefore("attacker@example.com");
    mail.length = 0;
    for (let i = 0; i < 20; i++) await askLink("target@example.com");
    await vi.waitFor(() => expect(mail).toHaveLength(14));

    await askLink("target@example.com", other);
    for (let i = 0; i < 7; i++) await askLink("target@example.com", own);
    await vi.waitFor(() => expect(mail).toHaveLength(14 + 5));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mail).toHaveLength(14 + 5);
  });
});

describe("requests from one network address", () => {
  it.each([
    ["/sign-up/email", 10, { email: "burst@example.com", password: "weak", name: "N" }],
    ["/request-password-reset", 5, { email: "burst@example.com" }],
    ["/send-verification-email", 5, { email: "burst@example.com" }],
  ])("%s takes %i a minute, then answers 429", async (path, allowed, body) => {
    const send = async (address: string) => {
      const response = await auth.handler(
        new Request(`http://localhost:3001/api/auth${path}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3001",
            "X-Forwarded-For": address,
          },
          body: JSON.stringify(body),
        }),
      );
      return response.status;
    };

    for (let i = 0; i < allowed; i++) expect(await send("198.51.100.1")).not.toBe(429);
    expect(await send("198.51.100.1")).toBe(429);
    expect(await send("198.51.100.2")).not.toBe(429);
  });
});
