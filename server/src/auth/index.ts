import { randomBytes } from "node:crypto";
import { BASE_ERROR_CODES } from "@better-auth/core/error";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins/organization";
import { admin } from "better-auth/plugins/admin";
import { magicLink } from "better-auth/plugins/magic-link";
import { accountDb } from "../../db/index.js";
import { accountLanguage } from "../../lib/account-language.js";
import { sendAccountEmail } from "../../lib/email.js";
import { messages, type Messages } from "../../lib/messages.js";
import { takeAccountMailSlot, takeKnownBrowserMailSlot, takePasswordAttemptSlot } from "../../lib/rate-limit.js";
import { RequestError } from "../../lib/errors.js";
import { requireTextWithin } from "../../lib/request-values.js";
import { runBackground } from "../../lib/background.js";
import { resolveInitialOrganizationId } from "../../lib/initial-organization.js";
import { passwordPolicyBreach } from "../../lib/password-policy.js";
import { deploymentAddresses } from "../../lib/trusted-origins.js";
import { asLanguage } from "../../../shared/languages.js";
import { ORG_CREATOR_ROLE } from "../../../shared/org-roles.js";
import { MIN_PASSWORD_LENGTH } from "../../../shared/password.js";
import {
  MARK_MAX_AGE,
  hasMark,
  markCookie,
  markValue,
  type BrowserMark,
} from "./browser-marks.js";
import { ADMIN_PLUGIN_ADMIN_ROLES, ADMIN_PLUGIN_ROLES } from "./access-control.js";
import { withHashedSessionTokens } from "./session-storage.js";

const { serverUrl, appOrigin, trustedOrigins } = deploymentAddresses();
const isHttps = serverUrl.startsWith("https:");
const isProduction = process.env.NODE_ENV === "production";

const secret = process.env.BETTER_AUTH_SECRET;

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET is required. Generate one with: openssl rand -base64 32");
}

// Values .env.example has shipped: public, so anyone could forge a session with them.
if (["your-super-secret-key-change-this-in-production", "generate-with-openssl-rand-base64-32", "change-me-in-production"].includes(secret)) {
  throw new Error("BETTER_AUTH_SECRET is a published example value. Generate your own with: openssl rand -base64 32");
}

// Production only: a short secret can be guessed offline from one signed cookie.
if (isProduction && secret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32");
}

/**
 * The query parameters better-auth resolves against its own `baseURL` before
 * redirecting. They are the application's URLs, not the API's.
 */
const CALLBACK_PARAMS = ["callbackURL", "newUserCallbackURL", "errorCallbackURL"] as const;

/**
 * Makes an emailed link's callback parameters absolute against the web application's origin.
 * The verify endpoint stays on the API, and redirects a relative value to the API's own root.
 */
export function withAbsoluteCallbacks(url: string, origin: string): string {
  const link = new URL(url);

  for (const param of CALLBACK_PARAMS) {
    const value = link.searchParams.get(param);
    if (value === null) continue;
    // An absolute value is kept as it is: `new URL` ignores the base then, so
    // a client that already sent a full URL is not second-guessed.
    link.searchParams.set(param, new URL(value, origin).toString());
  }

  return link.toString();
}

/** Every endpoint that stores a new password, with the field it reads the password from. */
const NEW_PASSWORD_FIELD: Record<string, "password" | "newPassword"> = {
  "/sign-up/email": "password",
  "/admin/create-user": "password",
  "/admin/set-user-password": "newPassword",
  "/change-password": "newPassword",
  "/reset-password": "newPassword",
};

/** Lists repeat a person's name in every row, so no endpoint may store an unbounded one. */
function refuseLongProfileText(body: unknown): void {
  try {
    requireTextWithin(body, { name: "name", image: "description" });
  } catch (error) {
    if (error instanceof RequestError) throw new APIError("BAD_REQUEST", { message: error.message });
    throw error;
  }
}

export const accountInputHook = createAuthMiddleware(async (ctx) => {
  refuseLongProfileText(ctx.body);
  // `/admin/update-user` nests the fields it stores.
  refuseLongProfileText((ctx.body as { data?: unknown } | undefined)?.data);

  if (ctx.path === "/sign-in/email" && !visualAudit) {
    const email = String((ctx.body as { email?: unknown } | undefined)?.email);
    // Counting keeps the address in memory. No mail server accepts a longer one (RFC 5321).
    if (email.length > 254) throw APIError.from("BAD_REQUEST", BASE_ERROR_CODES.INVALID_EMAIL);
    const slot = takePasswordAttemptSlot(email, isKnownBrowser(email, ctx.headers));
    if ("refusal" in slot) {
      throw new APIError(
        "TOO_MANY_REQUESTS",
        { code: "TOO_MANY_ATTEMPTS", message: `${slot.refusal} You can also ask for a sign-in link.` },
        { "Retry-After": String(slot.retryAfter) },
      );
    }
    return;
  }

  const field = NEW_PASSWORD_FIELD[ctx.path];
  if (!field) return;

  const body = ctx.body as Record<string, unknown> | undefined;
  const breach = passwordPolicyBreach(body?.[field]);
  if (breach) {
    throw new APIError("BAD_REQUEST", { code: "PASSWORD_POLICY_NOT_MET", message: breach });
  }

  // A stolen session must not survive its owner changing the password, whatever the client sent.
  if (ctx.path === "/change-password") {
    return { context: { body: { ...body, revokeOtherSessions: true } } };
  }
});

/**
 * Ends what is left of the old access after a password change, and refuses a sign-in that the
 * change overtook.
 *
 * The rest goes with browser-marks.ts. Marks a browser that signed in, and marks the browser after a sign-up, and after a sign-in
 * whose password was right but whose address is unconfirmed. When confirming dropped the
 * password, sends the owner to choose one instead of straight into the application.
 */
const afterHook = createAuthMiddleware(async (ctx) => {
  const { internalAdapter, returned, newSession } = ctx.context;
  const setMark = (mark: BrowserMark, about: string) =>
    ctx.setCookie(markCookie(mark, isHttps), markValue(secret, mark, about), {
      httpOnly: true,
      // Lax, because the links are opened from a mail client.
      sameSite: "lax",
      secure: isHttps,
      // The __Host- prefix requires it.
      path: "/",
      maxAge: MARK_MAX_AGE[mark],
    });

  if (ctx.path === "/magic-link/verify") {
    if (newSession) setMark("known", newSession.user.email);
    return;
  }

  if (ctx.path === "/verify-email") {
    if (!newSession) return;
    setMark("known", newSession.user.email);
    const userId = newSession.user.id;
    const accounts = await internalAdapter.findAccounts(userId);
    if (accounts.some((account) => account.providerId === "credential")) return;

    const token = randomBytes(24).toString("base64url");
    await internalAdapter.createVerificationValue({
      identifier: `reset-password:${token}`,
      value: userId,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    const target = new URL("/login", appOrigin);
    target.searchParams.set("token", token);
    target.searchParams.set("confirmed", "1");
    const next = new URL(String(ctx.query?.callbackURL ?? "/"), appOrigin);
    if (next.origin === target.origin && next.pathname !== "/") {
      target.searchParams.set("next", next.pathname + next.search);
    }
    throw ctx.redirect(target.toString());
  }

  if (ctx.path === "/change-password") {
    if (newSession) await endOldAccess(newSession.user.id, newSession.session.token);
    return;
  }

  // The password can change between its check and the start of the session. Either this sees the
  // new one, or the session was there in time for endOldAccess to end it.
  if (ctx.path === "/sign-in/email" && newSession) {
    const accounts = await internalAdapter.findAccounts(newSession.user.id);
    const hash = accounts.find((account) => account.providerId === "credential")?.password;
    if (!hash || !(await ctx.context.password.verify({ hash, password: String(ctx.body?.password) }))) {
      await internalAdapter.deleteSession(newSession.session.token);
      throw APIError.from("UNAUTHORIZED", BASE_ERROR_CODES.INVALID_EMAIL_OR_PASSWORD);
    }
    setMark("known", newSession.user.email);
    return;
  }

  let userId: string | undefined;
  if (ctx.path === "/sign-up/email") {
    userId = (returned as { user?: { id?: string } } | undefined)?.user?.id;
  } else if (
    ctx.path === "/sign-in/email" &&
    returned instanceof APIError &&
    returned.body?.code === "EMAIL_NOT_VERIFIED"
  ) {
    userId = (await internalAdapter.findUserByEmail(String(ctx.body?.email).toLowerCase()))?.user.id;
  }
  if (userId) setMark("registrant", userId);
});

/**
 * Runs after a password was changed. A reset link mailed before would let its holder undo the
 * change, and Better Auth ends the old sessions before it stores the password, so a sign-in
 * with the old one can have started another since.
 */
async function endOldAccess(userId: string, keptSessionToken?: string): Promise<void> {
  const { adapter } = await auth.$context;
  await adapter.deleteMany({
    model: "session",
    where: [
      { field: "userId", value: userId },
      ...(keptSessionToken ? [{ field: "token", operator: "ne" as const, value: keptSessionToken }] : []),
    ],
  });
  // By value: the identifier is stored hashed. Of all verification rows, only a reset holds a bare user id.
  await adapter.deleteMany({ model: "verification", where: [{ field: "value", value: userId }] });
}

/** Deletes the password and sessions of an account whose address is about to be confirmed by somebody else. */
async function dropUnprovenAccess(userId: string): Promise<void> {
  const { internalAdapter } = await auth.$context;
  for (const account of await internalAdapter.findAccounts(userId)) await internalAdapter.deleteAccount(account.id);
  await internalAdapter.deleteUserSessions(userId);
}

// The visual audit bootstraps dozens of disposable accounts from one loopback
// IP; rate limiting would reject its own fixtures rather than test the UI.
const visualAudit = !isProduction && process.env.VISUAL_AUDIT === "1";

export const auth = betterAuth({
  database: withHashedSessionTokens(drizzleAdapter(accountDb, { provider: "pg" })),
  // These read session tokens back from the database, which holds only hashes.
  disabledPaths: [
    "/list-sessions",
    "/revoke-session",
    "/revoke-other-sessions",
    "/admin/list-user-sessions",
    "/admin/revoke-user-session",
  ],
  baseURL: serverUrl,
  secret,
  // Reset tokens are looked up by identifier; a database reader must not get a usable one.
  verification: { storeIdentifier: "hashed" },
  // Better Auth starts every session without an active organisation, and every org-scoped
  // route refuses one. Joining an organisation mid-session is handled in server/routes/auth.ts.
  databaseHooks: {
    session: {
      create: {
        before: async (session) => ({
          data: {
            ...session,
            activeOrganizationId: await resolveInitialOrganizationId(session.userId),
          },
        }),
      },
    },
  },
  // In-process `auth.api.*` calls run these too.
  hooks: {
    before: accountInputHook,
    after: afterHook,
  },
  // Better Auth enables this only in production by default; password
  // guessing and password-reset mail flooding are not development-only
  // problems. Express replaces X-Forwarded-For with its own trusted client
  // address (server/index.ts), so the key cannot be spoofed by a caller.
  rateLimit: {
    enabled: !visualAudit,
    customRules: {
      "/sign-up/email": { window: 60, max: 10 },
      "/request-password-reset": { window: 60, max: 5 },
      "/send-verification-email": { window: 60, max: 5 },
    },
  },
  advanced: {
    // Explicit, so a future default cannot silently switch the key to a
    // header this server does not control.
    ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
  },

  emailAndPassword: {
    enabled: true,
    // No session until the address is proven: invitations and magic links are
    // addressed by email, so an unproven one must not stand for its owner.
    requireEmailVerification: true,
    // accountInputHook applies the full rule; this covers an endpoint missing from its list.
    minPasswordLength: MIN_PASSWORD_LENGTH,
    // A reset is the recovery path for a compromised account: every session
    // issued before it (including a thief's) must die with the old password.
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: ({ user }) => endOldAccess(user.id),
    // sendAccountEmail, not sendEmail: a reset link is about this account, so
    // it must not ride on any organisation's own stored mail credentials.
    sendResetPassword: async ({ user, url }, request) => {
      // The reset endpoint answers the same way whether or not the mail left
      // (by design — it must not leak which addresses exist), so the send is
      // dispatched in the background instead of adding up to its 10 s bound
      // to the response.
      mailAccount("reset", user.email, request, (text) => ({ subject: text.resetSubject, text: text.resetText(url) }));
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Accounts that predate the requirement, and expired links, get a new one.
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    // Runs after the link was checked and before the address counts as confirmed.
    beforeEmailVerification: async (user, request) => {
      const cookies = request?.headers.get("cookie");
      if (!hasMark(secret, "registrant", user.id, cookies, isHttps)) await dropUnprovenAccess(user.id);
    },
    sendVerificationEmail: async ({ user, url }, request) => {
      const verifyUrl = withAbsoluteCallbacks(url, appOrigin);
      // Dispatched like the reset and magic-link mail above.
      mailAccount("verification", user.email, request, (text) => ({
        subject: text.verifySubject,
        text: text.verifyText(verifyUrl),
      }));
    },
  },
  plugins: [
    magicLink({
      storeToken: "hashed",
      sendMagicLink: async ({ email, url }, context) => {
        const signInUrl = withAbsoluteCallbacks(url, appOrigin);

        // Dispatched rather than awaited for the same reason as the reset
        // mail: the sign-in answer does not depend on the send, which is
        // bounded at 10 s and logged if it fails.
        mailAccount("magic-link", email, context?.request, (text) => ({
          subject: text.magicLinkSubject,
          text: text.magicLinkText(signInUrl),
        }));
      },
    }),
    organization({
      allowUserToCreateOrganization: true,
      creatorRole: ORG_CREATOR_ROLE,
    }),
    // The `roles` map is the only authorization boundary on the plugin's
    // `/api/auth/admin/*` endpoints, which `server/index.ts` mounts wholesale, and
    // every signup receives `defaultRole`. See ./access-control.ts and its tests.
    admin({
      defaultRole: "user",
      adminRoles: ADMIN_PLUGIN_ADMIN_ROLES,
      roles: ADMIN_PLUGIN_ROLES,
    }),
  ],
  trustedOrigins,
});

/** Whether this browser has signed in to the account of `email` before. */
function isKnownBrowser(email: string, headers: Headers | undefined): boolean {
  return hasMark(secret!, "known", email.toLowerCase(), headers?.get("cookie"), isHttps);
}

/**
 * Sends one account message in the background. Over the address's limit it is dropped and
 * logged, never reported to the caller: the answer must not depend on the address.
 */
function mailAccount(
  kind: Parameters<typeof takeAccountMailSlot>[0],
  to: string,
  request: Request | undefined,
  write: (text: Messages) => { subject: string; text: string },
): void {
  runBackground(`${kind} email`, async () => {
    const slot = isKnownBrowser(to, request?.headers)
      ? takeKnownBrowserMailSlot(kind, to)
      : // server/lib/client-ip.ts has replaced this header with the address Express resolved.
        takeAccountMailSlot(kind, to, request?.headers.get("x-forwarded-for") ?? "");
    if ("refusal" in slot) throw new Error(slot.refusal);
    await sendAccountEmail({ to, ...write(await accountMessages(to, request)) });
  });
}

async function accountMessages(email: string, request: Request | undefined) {
  const language = (await accountLanguage(email)) ?? asLanguage(request?.headers.get("accept-language"));
  return messages[language ?? "en"];
}
