// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";

/** The real auth configuration on an in-memory database. */
const { store } = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [], rateLimit: [] } as Record<
    string,
    Record<string, unknown>[]
  >,
}));

vi.mock("better-auth/adapters/drizzle", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { drizzleAdapter: () => memoryAdapter(store) };
});
vi.mock("../../db/index.js", () => ({ db: {}, accountDb: {} }));
vi.mock("../../lib/initial-organization.js", () => ({ resolveInitialOrganizationId: async () => null }));
vi.mock("../../lib/account-language.js", () => ({ accountLanguage: async () => null }));
vi.mock("../../lib/email.js", () => ({ sendAccountEmail: async () => {} }));

const SERVER = "http://localhost:3001";
const APP = "http://localhost:8080";
const PASSWORD = "Correct-horse-battery1";
const email = "holder@example.com";

let auth: typeof import("./index.js").auth;

/** A browser: it keeps the cookies it is given and sends them back. */
function browser() {
  const jar = new Map<string, string>();
  const send = async (path: string, body?: object) => {
    const response = await auth.handler(
      new Request(new URL(path, SERVER), {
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
  const token = () => decodeURIComponent(jar.get("better-auth.session_token")!).split(".")[0];
  const session = async () => (await send("/api/auth/get-session")).json() as Promise<{ session: { token: string } } | null>;
  return { send, token, session };
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const stored = () => store.session.map((row) => row.token);

async function signedIn() {
  const device = browser();
  expect((await device.send("/api/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(200);
  return device;
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", SERVER);
  vi.stubEnv("APP_URL", APP);
  ({ auth } = await import("./index.js"));
  await auth.api.signUpEmail({ body: { email, password: PASSWORD, name: "Holder" } });
  store.user[0].emailVerified = true;
});

describe("session token storage", () => {
  it("stores the SHA-256 of the cookie token and still finds the session", async () => {
    const device = await signedIn();
    expect(stored()).toEqual([sha256(device.token())]);
    expect((await device.session())?.session.token).toBe(device.token());
    expect((await device.send("/api/auth/sign-out", {})).status).toBe(200);
    expect(stored()).toEqual([]);
  });

  it("revokes the other sessions on a password change, even when asked not to", async () => {
    const other = await signedIn();
    const device = await signedIn();
    const changed = await device.send("/api/auth/change-password", {
      currentPassword: PASSWORD,
      newPassword: `${PASSWORD}!`,
      revokeOtherSessions: false,
    });
    expect(changed.status).toBe(200);
    expect(stored()).toEqual([sha256(device.token())]);
    expect(await other.session()).toBeNull();
    expect(await device.session()).not.toBeNull();
  });

  it.each([
    ["/api/auth/list-sessions", undefined],
    ["/api/auth/revoke-session", { token: "x" }],
    ["/api/auth/revoke-other-sessions", {}],
    ["/api/auth/admin/list-user-sessions", { userId: "x" }],
    ["/api/auth/admin/revoke-user-session", { sessionToken: "x" }],
  ])("switches off %s", async (path, body) => {
    expect((await browser().send(path, body)).status).toBe(404);
  });
});
