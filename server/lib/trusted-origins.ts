/**
 * The Vite dev server's origin. Only ever used outside production, and only
 * when nothing is configured.
 */
const DEFAULT_DEV_ORIGIN = "http://localhost:8080";

const withoutTrailingSlash = (url: string) => url.trim().replace(/\/+$/, "");

/** A comma-separated list. A browser's Origin header never ends in a slash, so none is kept. */
function originList(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map(withoutTrailingSlash).filter(Boolean);
}

/**
 * Where this deployment is reached, and which origins may act as it in a browser.
 *
 * `appOrigin` is where an emailed link lands. In production Express serves the web application
 * from the API's own origin; in development it is Vite's.
 */
export function deploymentAddresses() {
  const isProduction = process.env.NODE_ENV === "production";
  const serverUrl =
    withoutTrailingSlash(process.env.BETTER_AUTH_URL ?? "") || `http://localhost:${process.env.PORT || 3101}`;
  const appOrigin =
    withoutTrailingSlash(process.env.APP_URL ?? "") || (isProduction ? serverUrl : DEFAULT_DEV_ORIGIN);
  const configured = originList(process.env.BETTER_AUTH_TRUSTED_ORIGINS);
  const extra = configured.length === 0 && !isProduction ? [DEFAULT_DEV_ORIGIN] : configured;
  return { serverUrl, appOrigin, trustedOrigins: [...new Set([serverUrl, appOrigin, ...extra])] };
}

/**
 * Production must have a configured address: the localhost default would mail a dead link, and
 * the request's Host header belongs to the caller, who could point the link at their own site.
 */
export function invitationLink(invitationId: string): string {
  const configured = process.env.APP_URL?.trim() || process.env.BETTER_AUTH_URL?.trim();
  if (process.env.NODE_ENV === "production" && !configured) {
    throw new Error("Set APP_URL or BETTER_AUTH_URL to build invitation links");
  }
  return `${deploymentAddresses().appOrigin}/accept-invitation?invitation=${encodeURIComponent(invitationId)}`;
}
