import { createHmac, timingSafeEqual } from "node:crypto";
import { parseCookies } from "better-auth/cookies";

/**
 * Cookies by which this server recognises a browser. Each is a keyed hash of whom it is
 * about, so it cannot be made up, and neither of them signs anybody in.
 *
 * - `registrant`, about an account id: the browser that chose the account's password, until
 *   the address is confirmed. Anyone can register an address they do not own. The mailed link
 *   proves who owns the address, not who chose the password, so the password is kept only
 *   when the link is opened in a browser that has shown it knows it. For an address that was
 *   already registered, Better Auth answers with an invented id, which matches no account.
 * - `known`, about an address: a browser that has signed in to its account. Limits that a
 *   stranger can use up do not hold it back.
 */
export type BrowserMark = "registrant" | "known";

const DAY = 24 * 60 * 60;
export const MARK_MAX_AGE: Record<BrowserMark, number> = { registrant: 7 * DAY, known: 180 * DAY };

/** The prefix makes a browser refuse the cookie from any other host, a sibling subdomain included. It needs HTTPS. */
export const markCookie = (mark: BrowserMark, secure: boolean) => `${secure ? "__Host-" : ""}ictrl_${mark}`;

export function markValue(secret: string, mark: BrowserMark, about: string): string {
  return createHmac("sha256", secret).update(`${mark}:${about}`).digest("base64url");
}

export function hasMark(
  secret: string,
  mark: BrowserMark,
  about: string,
  cookieHeader: string | null | undefined,
  secure: boolean,
): boolean {
  const given = Buffer.from(parseCookies(cookieHeader ?? "").get(markCookie(mark, secure)) ?? "");
  const expected = Buffer.from(markValue(secret, mark, about));
  return given.length === expected.length && timingSafeEqual(given, expected);
}
