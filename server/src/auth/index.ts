import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { organization } from "better-auth/plugins/organization";
import { admin } from "better-auth/plugins/admin";
import { magicLink } from "better-auth/plugins/magic-link";
import { db } from "../../db/index.js";
import { sendAccountEmail } from "../../lib/email.js";
import {
  DEFAULT_DEV_ORIGIN,
  parseTrustedOrigins,
} from "../../lib/trusted-origins.js";
import {
  ADMIN_PLUGIN_ADMIN_ROLES,
  ADMIN_PLUGIN_ROLES,
} from "./access-control.js";

const serverUrl = process.env.BETTER_AUTH_URL || `http://localhost:${process.env.PORT || 3101}`;
const secret = process.env.BETTER_AUTH_SECRET;

if (!secret) {
  throw new Error(
    "BETTER_AUTH_SECRET is required. Generate one with: openssl rand -base64 32",
  );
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
 */
function trustedOrigins(): string[] {
  const configured = parseTrustedOrigins(
    process.env.BETTER_AUTH_TRUSTED_ORIGINS,
  );

  const origins = configured.length > 0 ? configured : [DEFAULT_DEV_ORIGIN];
  return [...new Set([serverUrl, ...origins])];
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg" }),
  baseURL: serverUrl,
  secret,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    // `forgetPassword: { enabled: true }` used to sit at the top level of this
    // config, where betterAuth ignored it, so Login's "Forgot password?" sent
    // nothing at all. Reset mail is this callback.
    // sendAccountEmail, not sendEmail: a reset link is about this account, so
    // it must not ride on any organisation's own stored mail credentials.
    sendResetPassword: async ({ user, url }) => {
      await sendAccountEmail({
        to: user.email,
        subject: "Reset your iCTRL password",
        text: `Open this link to choose a new password:\n\n${url}\n\nIf you did not ask for this, ignore this message and your password stays as it is.`,
      });
    },
  },
  plugins: [
    // Likewise `magicLink: { enabled: true }` at the top level did nothing:
    // magic link is a plugin, and the client needs magicLinkClient() to match.
    magicLink({
      sendMagicLink: async ({ email, url }) => {
        await sendAccountEmail({
          to: email,
          subject: "Your iCTRL sign-in link",
          text: `Open this link to sign in:\n\n${url}\n\nThe link can be used once and expires shortly.`,
        });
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
  trustedOrigins: trustedOrigins(),
});

export type Session = typeof auth.$Infer.Session.session;
export type User = typeof auth.$Infer.Session.user;