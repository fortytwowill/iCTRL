// @vitest-environment node
import { beforeAll, expect, it, vi } from "vitest";

/** Better Auth limits a network address. Somebody with many of them still has one account to guess at. */
const { store, mail } = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [], rateLimit: [] } as Record<
    string,
    { emailVerified?: boolean }[]
  >,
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
  sendAccountEmail: async (message: { to: string }) => {
    mail.push(message.to);
  },
}));

const SERVER = "http://localhost:3001";
const PASSWORD = "Correct-horse-battery1";
/** The mark of a browser in which the victim has signed in. */
let ownBrowser: string;
let auth: typeof import("./index.js").auth;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", SERVER);
  ({ auth } = await import("./index.js"));
  for (const name of ["victim", "neighbour"]) {
    await auth.api.signUpEmail({ body: { email: `${name}@example.com`, password: PASSWORD, name } });
  }
  for (const user of store.user) user.emailVerified = true;
  const { headers } = await signIn("victim@example.com", PASSWORD);
  ownBrowser = headers.getSetCookie().find((cookie) => cookie.startsWith("ictrl_known="))!.split(";")[0]!;
});

let callers = 0;
/** Each attempt comes from a network address of its own. */
const signIn = (email: string, password: string, cookie = "") =>
  auth.handler(
    new Request(`${SERVER}/api/auth/sign-in/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: SERVER,
        "X-Forwarded-For": `198.51.100.${++callers}`,
        Cookie: cookie,
      },
      body: JSON.stringify({ email, password }),
    }),
  );

it.each(["victim@example.com", "nobody@example.com"])(
  "takes thirty password attempts an hour for %s, from however many addresses",
  async (email) => {
    const already = email.startsWith("victim") ? 1 : 0; // the sign-in above
    for (let i = already; i < 30; i++) expect((await signIn(email.toUpperCase(), "Wrong-guess-1")).status).toBe(401);

    const refused = await signIn(email, PASSWORD);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(((await refused.json()) as { message: string }).message).toMatch(/Try again in .* sign-in link/);

    // Neither the owner on a browser they use nor anybody else is kept out.
    expect((await signIn("victim@example.com", PASSWORD, ownBrowser)).status).toBe(200);
    expect((await signIn("neighbour@example.com", PASSWORD)).status).toBe(200);
  },
  30_000,
);

it("does not count an address too long to exist, so nobody can fill the memory with them", async () => {
  const long = `${"a".repeat(64)}@${`${"b".repeat(60)}.`.repeat(4)}com`;
  for (let i = 0; i < 31; i++) expect((await signIn(long, PASSWORD)).status).toBe(400);
});
