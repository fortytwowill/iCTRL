// @vitest-environment node
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Whoever recovers an account by changing its password must be the only one left with a way in. */
const { store, mail } = vi.hoisted(() => ({
  store: { user: [], session: [], account: [], verification: [], rateLimit: [] } as Record<
    string,
    { emailVerified?: boolean }[]
  >,
  mail: [] as { to: string; text: string }[],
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
    mail.push(message);
  },
}));

const OLD = "Correct-horse-battery1";
const NEW = "Another-battery-staple2";
let auth: typeof import("./index.js").auth;

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-1234");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3001");
  ({ auth } = await import("./index.js"));
});
beforeEach(() => {
  mail.length = 0;
});

async function account(name: string): Promise<string> {
  const email = `${name}@example.com`;
  await auth.api.signUpEmail({ body: { email, password: OLD, name } });
  await vi.waitFor(() => expect(mail).toHaveLength(1));
  for (const user of store.user) user.emailVerified = true;
  mail.length = 0;
  return email;
}

const signIn = (email: string, password: string) => auth.api.signInEmail({ body: { email, password } });
const reset = (token: string, newPassword: string) => auth.api.resetPassword({ body: { token, newPassword } });

async function resetToken(email: string): Promise<string> {
  const before = mail.length;
  await auth.api.requestPasswordReset({ body: { email } });
  await vi.waitFor(() => expect(mail).toHaveLength(before + 1));
  return /reset-password\/([^?\s]+)/.exec(mail[before]!.text)![1]!;
}

async function changePassword(email: string): Promise<void> {
  const { headers } = await auth.api.signInEmail({ body: { email, password: OLD }, returnHeaders: true });
  const cookie = headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  await auth.api.changePassword({
    body: { currentPassword: OLD, newPassword: NEW },
    headers: new Headers({ cookie }),
  });
}

describe("reset links mailed earlier", () => {
  it.each([
    ["reset with a newer link", async (email: string) => void (await reset(await resetToken(email), NEW))],
    ["changed", changePassword],
  ])("stop working once the password is %s", async (how, recover) => {
    const email = await account(`links-${how.split(" ")[0]}`);
    const bystander = await account(`bystander-${how.split(" ")[0]}`);
    const [older, others] = [await resetToken(email), await resetToken(bystander)];

    await recover(email);

    await expect(reset(older, "Attackers-choice-3")).rejects.toMatchObject({ body: { code: "INVALID_TOKEN" } });
    await expect(signIn(email, NEW)).resolves.toMatchObject({ user: { email } });
    await expect(reset(others, NEW)).resolves.toEqual({ status: true });
  });
});
