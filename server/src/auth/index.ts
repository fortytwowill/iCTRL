import { randomBytes } from "node:crypto";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins/organization";
import { admin } from "better-auth/plugins/admin";
import { magicLink } from "better-auth/plugins/magic-link";
import { accountDb } from "../../db/index.js";
import { accountLanguage } from "../../lib/account-language.js";
import { sendAccountEmail } from "../../lib/email.js";
import { asLanguage, messages, type Messages } from "../../lib/messages.js";
import { takeAccountMailSlot } from "../../lib/rate-limit.js";
import { runBackground } from "../../lib/background.js";
import { resolveInitialOrganizationId } from "../../lib/initial-organization.js";
import { MIN_PASSWORD_LENGTH, passwordPolicyBreach } from "../../lib/password-policy.js";
import { resolveAppOrigin, resolveCorsOrigins } from "../../lib/trusted-origins.js";
export { resolveAppOrigin };
import {
  REGISTRANT_COOKIE,
  REGISTRANT_COOKIE_MAX_AGE,
  provesRegistrant,
  registrantProof,
} from "./registrant-proof.js";
import { ADMIN_PLUGIN_ADMIN_ROLES, ADMIN_PLUGIN_ROLES } from "./access-control.js";
import { withHashedSessionTokens } from "./session-storage.js";

const serverUrl = process.env.BETTER_AUTH_URL || `http://localhost:${process.env.PORT || 3101}`;
const secret = process.env.BETTER_AUTH_SECRET;

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET is required. Generate one with: openssl rand -base64 32");
}

// Values .env.example has shipped: public, so anyone could forge a session with them.
if (["your-super-secret-key-change-this-in-production", "generate-with-openssl-rand-base64-32", "change-me-in-production"].includes(secret)) {
  throw new Error("BETTER_AUTH_SECRET is a published example value. Generate your own with: openssl rand -base64 32");
}

// Production only: a short secret can be guessed offline from one signed cookie.
if (process.env.NODE_ENV === "production" && secret.length < 32) {
  throw new Error("BETTER_AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 32");
}

const appOrigin = resolveAppOrigin({
  appUrl: process.env.APP_URL,
  serverUrl,
  isProduction: process.env.NODE_ENV === "production",
});

/**
 * The query parameters better-auth resolves against its own `baseURL` before
 * redirecting. They are the application's URLs, not the API's.
 */
const CALLBACK_PARAMS = ["callbackURL", "newUserCallbackURL", "errorCallbackURL"] as const;

/**
 * Makes an emailed link's callback parameters absolute against the web
 * application's origin.
 *
 * The magic link used to carry `callbackURL=/`, and the verify endpoint
 * resolves a relative value against `baseURL` — the API's origin. Verification
 * succeeded and set the session, then sent the browser to the API root, which
 * answers 404 with a blank body that the API's `default-src 'none'` CSP then
 * stripped of everything. Rewriting the link's host did not help, because the
 * redirect is built from `baseURL` regardless; only an absolute `callbackURL`
 * changes where the browser ends up.
 *
 * The verify endpoint itself stays on the API: it is the API that consumes the
 * token and sets the session cookie.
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

/**
 * Auth-trusted origins. Previously a hardcoded list of one developer's LAN and
 * tailnet addresses, which drifted out of sync with `vite.config.ts` and
 * shipped private IPs in the repository. Supply a comma-separated
 * BETTER_AUTH_TRUSTED_ORIGINS instead; the server's own URL is always trusted.
 *
 * The parsing lives in ../../lib/trusted-origins.js, shared with the CORS
 * allow-list in server/index.ts so the two cannot disagree about what the
 * variable means.
 *
 * The web application's own origin is trusted too: `magic-link/verify` runs an
 * origin check on its `callbackURL`, so an APP_URL that was not on this list
 * would make every verified sign-in redirect to an error instead.
 */
export function authTrustedOrigins(): string[] {
  const origins = resolveCorsOrigins({
    trustedOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS,
    isProduction: process.env.NODE_ENV === "production",
  });
  return [...new Set([serverUrl, appOrigin, ...origins])];
}

export const passwordPolicyHook = createAuthMiddleware(async (ctx) => {
  const path = ctx.path;
  if (path !== "/sign-up/email" && path !== "/admin/create-user" && path !== "/admin/set-user-password") {
    return;
  }
  const body = ctx.body as Record<string, unknown> | undefined;
  const breach = passwordPolicyBreach(body?.password ?? body?.newPassword);
  if (breach) {
    throw new APIError("BAD_REQUEST", {
      code: "PASSWORD_POLICY_NOT_MET",
      message: breach,
    });
  }
});

/**
 * Goes with registrant-proof.ts. Marks the browser after a sign-up, and after a sign-in
 * whose password was right but whose address is unconfirmed. When confirming dropped the
 * password, sends the owner to choose one instead of straight into the application.
 */
const registrantHook = createAuthMiddleware(async (ctx) => {
  const { internalAdapter, returned, newSession } = ctx.context;

  if (ctx.path === "/verify-email") {
    if (!newSession) return;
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
  if (!userId) return;
  ctx.setCookie(REGISTRANT_COOKIE, registrantProof(ctx.context.secret, userId), {
    httpOnly: true,
    // Lax, because the link is opened from a mail client.
    sameSite: "lax",
    secure: serverUrl.startsWith("https:"),
    path: "/api/auth",
    maxAge: REGISTRANT_COOKIE_MAX_AGE,
  });
});

/** Deletes the password and sessions of an account whose address is about to be confirmed by somebody else. */
async function dropUnprovenAccess(userId: string): Promise<void> {
  const { internalAdapter } = await auth.$context;
  for (const account of await internalAdapter.findAccounts(userId)) await internalAdapter.deleteAccount(account.id);
  await internalAdapter.deleteUserSessions(userId);
}

// The visual audit bootstraps dozens of disposable accounts from one loopback
// IP; rate limiting would reject its own fixtures rather than test the UI.
const visualAudit = process.env.VISUAL_AUDIT === "1";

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
  // Every sign-in starts with activeOrganizationId null — Better Auth leaves
  // the choice to the application. Nothing made it, so a password or
  // magic-link sign-in produced a session that failed `requireOrg` on every
  // org-scoped route. One hook here covers all of them; the explicit
  // setActiveOrganization in server/routes/auth.ts still handles joining an
  // organisation mid-session, when no new session is created.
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
  // The Express guard in server/routes/auth.ts cannot reach in-process
  // `auth.api.*` callers, and sign-up/admin password writes never pass through
  // it at all. This hook is the one place every write path shares.
  hooks: {
    before: passwordPolicyHook,
    after: registrantHook,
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
    // Better Auth's own floor, below the product's ten-character policy. The
    // full policy is applied by the `hooks.before` above and by the Express
    // guard in server/routes/auth.ts; this value only stops a direct
    // `auth.api` caller from slipping a very short password past both.
    minPasswordLength: MIN_PASSWORD_LENGTH,
    // A reset is the recovery path for a compromised account: every session
    // issued before it (including a thief's) must die with the old password.
    revokeSessionsOnPasswordReset: true,
    // `forgetPassword: { enabled: true }` used to sit at the top level of this
    // config, where betterAuth ignored it, so Login's "Forgot password?" sent
    // nothing at all. Reset mail is this callback.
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
      if (!provesRegistrant(secret, user.id, request?.headers.get("cookie"))) await dropUnprovenAccess(user.id);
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
    // Likewise `magicLink: { enabled: true }` at the top level did nothing:
    // magic link is a plugin, and the client needs magicLinkClient() to match.
    magicLink({
      storeToken: "hashed",
      sendMagicLink: async ({ email, url }, context) => {
        // The link's callbackURL was relative, so the browser was redirected
        // to the API's own root after verifying. See withAbsoluteCallbacks.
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
      creatorRole: "master_admin",
    }),
    // The `roles` map is the only authorization boundary on the plugin's
    // `/api/auth/admin/*` endpoints, which `server/index.ts` mounts wholesale.
    // It previously gave both roles `authorize: () => ({ success: true })`,
    // which made every authenticated account a platform administrator, since
    // `defaultRole` below is the role every signup receives. See
    // ./access-control.ts and its tests.
    admin({
      defaultRole: "user",
      adminRoles: ADMIN_PLUGIN_ADMIN_ROLES,
      roles: ADMIN_PLUGIN_ROLES,
    }),
  ],
  trustedOrigins: authTrustedOrigins(),
});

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
    // server/lib/client-ip.ts has replaced this header with the address Express resolved.
    const slot = takeAccountMailSlot(kind, to, request?.headers.get("x-forwarded-for") ?? "");
    if ("refusal" in slot) throw new Error(slot.refusal);
    await sendAccountEmail({ to, ...write(await accountMessages(to, request)) });
  });
}

/** The account's saved language; without one, the language of the page that asked. */
async function accountMessages(email: string, request: Request | undefined) {
  const language = (await accountLanguage(email)) ?? asLanguage(request?.headers.get("accept-language"));
  return messages[language ?? "en"];
}

export type Session = typeof auth.$Infer.Session.session;
export type User = typeof auth.$Infer.Session.user;
