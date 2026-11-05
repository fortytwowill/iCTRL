/**
 * Origin allow-list parsing, shared by the CORS middleware in
 * `server/index.ts` and the Better Auth trusted-origin list in
 * `server/src/auth/index.ts`.
 *
 * Both read the same BETTER_AUTH_TRUSTED_ORIGINS variable and used to parse it
 * with their own copy of the same three lines. One copy is easier to reason
 * about than two that can drift, which is the problem the comment in
 * `server/src/auth/index.ts` already records about an earlier hardcoded list.
 */

/**
 * The Vite dev server's origin. Only ever used outside production, and only
 * when nothing is configured.
 */
export const DEFAULT_DEV_ORIGIN = "http://localhost:8080";

/**
 * Parses a comma-separated origin list, dropping blanks and duplicates.
 *
 * Returns an empty list for an absent, blank or comma-only value, so a caller
 * can tell "nothing configured" from "something configured" and decide what to
 * do about it.
 */
export function parseTrustedOrigins(raw: string | undefined): string[] {
  const origins = (raw ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [...new Set(origins)];
}

/**
 * The origin allow-list for the CORS middleware.
 *
 * Returns a list, never a boolean: `cors({ origin: true })` reflects the
 * request's own `Origin` header, and together with `credentials: true` that
 * tells the browser another site may read this API's responses while sending
 * the session cookie. An empty list is the fail-closed answer, and in
 * production it is also the correct one — Express serves the SPA from this same
 * origin, and same-origin requests do not consult CORS at all.
 *
 * Outside production the Vite dev server is a genuinely different origin when
 * the API is called directly rather than through its proxy, so the dev origin
 * is allowed when nothing is configured. This mirrors the Better Auth fallback
 * so that the two lists agree.
 */
export function resolveCorsOrigins({
  trustedOrigins,
  isProduction,
}: {
  trustedOrigins: string | undefined;
  isProduction: boolean;
}): string[] {
  const configured = parseTrustedOrigins(trustedOrigins);
  if (configured.length > 0) {
    return configured;
  }

  return isProduction ? [] : [DEFAULT_DEV_ORIGIN];
}
