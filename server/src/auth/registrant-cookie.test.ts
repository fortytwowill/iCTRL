// @vitest-environment node
import { beforeAll, beforeEach, expect, it, vi } from "vitest";

/** Over HTTPS, a neighbouring subdomain must not be able to vouch for a browser. */
const { store, mail } = vi.hoisted(() => ({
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
  sendAccountEmail: async (message: { text: string }) => {
    mail.push(message.text);
  },
}));

const SERVER = "https://ictrl.example.com";
let auth: typeof import("./index.js").auth;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", SERVER);
  vi.stubEnv("APP_URL", SERVER);
  ({ auth } = await import("./index.js"));
});
beforeEach(() => {
  mail.length = 0;
});

/** Registers an address and returns the cookie the browser got, with the mailed link. */
async function signUp(email: string) {
  const response = await auth.handler(
    new Request(`${SERVER}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: SERVER },
      body: JSON.stringify({ email, password: "Correct-horse-battery1", name: "N" }),
    }),
  );
  await vi.waitFor(() => expect(mail).toHaveLength(1));
  const cookie = response.headers.getSetCookie().find((value) => value.includes("ictrl_registrant"))!;
  return { cookie, value: /=([^;]+)/.exec(cookie)![1], link: /https?:\/\/\S+/.exec(mail[0])![0] };
}

const open = (link: string, cookie: string) => auth.handler(new Request(link, { headers: { Cookie: cookie } }));

it("sets a cookie that only this host can set, and accepts it", async () => {
  const { cookie, value, link } = await signUp("own@example.com");
  expect(cookie).toMatch(/^__Host-ictrl_registrant=/);
  expect(cookie).toMatch(/; Path=\/(;|$)/);
  expect(cookie).toContain("Secure");
  expect(cookie).not.toContain("Domain");

  const response = await open(link, `__Host-ictrl_registrant=${value}`);
  expect(response.headers.get("location")).toBe(`${SERVER}/`);
});

it("drops the password when the proof comes in a cookie another host could have set", async () => {
  const { value, link } = await signUp("victim@example.com");
  const response = await open(link, `ictrl_registrant=${value}`);
  expect(response.headers.get("location")).toContain("/login?");
});
