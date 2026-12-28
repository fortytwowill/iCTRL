import { createHmac, timingSafeEqual } from "node:crypto";
import { parseCookies } from "better-auth/cookies";

/**
 * Marks the browser that chose an account's password, until the address is confirmed.
 *
 * Anyone can register an address they do not own. The mailed link proves who owns the
 * address, not who chose the password, so the password is kept only when the link is
 * opened in a browser that has shown it knows it. The cookie is a keyed hash of the
 * account's id: it cannot be made up, and for an address that was already registered,
 * where Better Auth answers with an invented id, it matches no account.
 */
const REGISTRANT_COOKIE = "ictrl_registrant";
/** The prefix makes a browser refuse the cookie from any other host, a sibling subdomain included. It needs HTTPS. */
export const registrantCookie = (secure: boolean) => (secure ? `__Host-${REGISTRANT_COOKIE}` : REGISTRANT_COOKIE);
export const REGISTRANT_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

export function registrantProof(secret: string, userId: string): string {
  return createHmac("sha256", secret).update(`registrant:${userId}`).digest("base64url");
}

export function provesRegistrant(
  secret: string,
  userId: string,
  cookieHeader: string | null | undefined,
  secure: boolean,
): boolean {
  const given = Buffer.from(parseCookies(cookieHeader ?? "").get(registrantCookie(secure)) ?? "");
  const expected = Buffer.from(registrantProof(secret, userId));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
