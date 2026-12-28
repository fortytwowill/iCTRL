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

describe("a sign-in with the old password that overlaps", () => {
  const sessionsOf = async (email: string) => {
    const { user } = (await (await auth.$context).internalAdapter.findUserByEmail(email))!;
    return store.session.filter((session) => (session as { userId?: string }).userId === user.id);
  };

  it("a reset opens no session", async () => {
    const email = await account("overlap-reset");
    const token = await resetToken(email);
    const { password } = await auth.$context;
    const verify = password.verify;
    // The reset runs whole between the check of the old password and the new session.
    vi.spyOn(password, "verify").mockImplementationOnce(async (input) => {
      const matches = await verify(input);
      await reset(token, NEW);
      return matches;
    });

    await expect(signIn(email, OLD)).rejects.toMatchObject({ status: "UNAUTHORIZED" });
    expect(await sessionsOf(email)).toEqual([]);
  });

  it.each<{ how: string; write: "updatePassword" | "updateAccount"; left: number }>([
    { how: "reset", write: "updatePassword", left: 0 },
    { how: "change", write: "updateAccount", left: 1 },
  ])("a $how keeps no session either", async ({ how, write, left }) => {
    const email = await account(`overlap-late-${how}`);
    const { internalAdapter } = await auth.$context;
    const original = internalAdapter[write] as (...args: unknown[]) => Promise<unknown>;
    // The sign-in runs whole after the old sessions were ended and before the password is stored.
    vi.spyOn(internalAdapter, write).mockImplementationOnce((async (...args: unknown[]) => {
      await signIn(email, OLD);
      return original(...args);
    }) as never);

    if (how === "reset") await reset(await resetToken(email), NEW);
    else await changePassword(email);

    // Whoever changed the password stays signed in.
    expect(await sessionsOf(email)).toHaveLength(left);
  });
});
