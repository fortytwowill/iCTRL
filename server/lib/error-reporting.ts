import type { ErrorEvent as SentryErrorEvent, Scope } from "@sentry/core";
import { describeError, isUsableSentryDsn, scrubText } from "./error-reporting-rules.js";
import { BlockedAddressError, isLocalUrl, post } from "./public-http.js";

export const SENTRY_SETTINGS_KEY = "sentry";

/** The stored DSN, or "" when the row is missing or does not hold a usable one. */
export function sentryDsnFrom(raw: Record<string, unknown>): string {
  return typeof raw.dsn === "string" && isUsableSentryDsn(raw.dsn) ? raw.dsn : "";
}

// Read at call time, so tests and a restarted server see the current value.
const privateHostsAllowed = () => process.env.SENTRY_ALLOW_PRIVATE_HOSTS === "true";

const PRIVATE_DSN_HOST =
  "The DSN host must be a public address. For a Sentry on this machine or your network, the server operator sets SENTRY_ALLOW_PRIVATE_HOSTS=true";

/** Why this server will not take the DSN, for a usable one; null when it will. */
export function sentryHostProblem(dsn: string): string | null {
  if (privateHostsAllowed() || !URL.canParse(dsn) || !isLocalUrl(new URL(dsn))) return null;
  return PRIVATE_DSN_HOST;
}

// ponytail: known DSNs live in this process's memory, refreshed by GET and PUT
// /api/settings/sentry. Every signed-in page load calls the GET, so after a restart an
// organisation's errors go unreported only until one of its members loads a page. Read the
// settings table at start-up if that gap ever matters. Kept in memory on purpose: looking
// the DSN up in the database would fail exactly when the database is what broke.
const dsnByOrganization = new Map<string, string>();

// One client per DSN in use, and no more than this many. A dropped client is built again
// if its organisation reports another error.
export const MAX_SENTRY_CLIENTS = 100;
const scopes = new Map<string, Promise<Scope>>();

function dropClient(dsn: string): void {
  const pending = scopes.get(dsn);
  if (!pending) return;
  scopes.delete(dsn);
  // Queued behind any report already waiting on this client, so that report is captured
  // first; close() then sends what the client holds before turning it off.
  pending.then((scope) => scope.getClient()?.close()).catch(() => {});
}

export function rememberSentryDsn(organizationId: string, dsn: string): void {
  const previous = dsnByOrganization.get(organizationId);
  if (dsn) dsnByOrganization.set(organizationId, dsn);
  else dsnByOrganization.delete(organizationId);
  // Organisations may share a project, so look for another user before closing.
  if (previous && previous !== dsn && ![...dsnByOrganization.values()].includes(previous)) dropClient(previous);
}

function scrubEvent(event: SentryErrorEvent): SentryErrorEvent {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.message) event.message = scrubText(event.message);
  return event;
}

/** Loads Sentry only once an organisation has a DSN; a deployment without one never imports it. */
async function createScope(dsn: string): Promise<Scope> {
  // Lazy load on purpose: a deployment that never saves a DSN must never import,
  // instrument or initialise Sentry at all — the module specifier is known, but
  // loading it is runtime-selected by the stored DSN.
  const core = await import("@sentry/core");
  const { ServerRuntimeClient, nodeStackLineParser } = await import("@sentry/core/server");
  const client = new ServerRuntimeClient({
    dsn,
    platform: "node",
    environment: process.env.NODE_ENV ?? "development",
    stackParser: core.createStackParser(nodeStackLineParser()),
    // linkedErrors follows `error.cause`, where Drizzle keeps the database's own message.
    integrations: [core.linkedErrorsIntegration()],
    // No tracing is used; "static" stops the client adding its span-streaming integration.
    traceLifecycle: "static",
    sendClientReports: false,
    dataCollection: { userInfo: false },
    beforeSend: scrubEvent,
    transport: (options) =>
      core.createTransport(options, async (request) => {
        const response = await post(new URL(options.url), {
          headers: options.headers,
          body: request.body,
          signal: AbortSignal.timeout(5_000),
          allowPrivate: privateHostsAllowed(),
        }).catch((error: unknown) => {
          // Sentry swallows a failed send, so say why nothing arrives.
          if (error instanceof BlockedAddressError) console.warn(`Error report not sent. ${PRIVATE_DSN_HOST}`);
          throw error;
        });
        response.resume();
        const header = (name: string) => response.headers[name]?.toString() ?? null;
        return {
          statusCode: response.statusCode,
          headers: {
            "x-sentry-rate-limits": header("x-sentry-rate-limits"),
            "retry-after": header("retry-after"),
          },
        };
      }),
  });
  const scope = new core.Scope();
  scope.setClient(client);
  client.init();
  return scope;
}

/**
 * Sends `error` to the organisation's Sentry project when it has one. Returns at once,
 * never throws, and does nothing without an organisation: an error that belongs to no
 * organisation has no key to be sent under.
 */
export function reportError(error: unknown, where: string, organizationId: string | undefined): void {
  const dsn = organizationId ? dsnByOrganization.get(organizationId) : undefined;
  if (!dsn) return;
  let pending = scopes.get(dsn);
  if (!pending) {
    pending = createScope(dsn);
    scopes.set(dsn, pending);
    // A Map keeps insertion order, so its first key is the oldest client.
    if (scopes.size > MAX_SENTRY_CLIENTS) dropClient(scopes.keys().next().value!);
  }
  // Only the type, message and stack leave: a thrown non-Error is reduced to its text.
  const problem = error instanceof Error ? error : new Error(String(error));
  pending
    .then((scope) => {
      const tagged = scope.clone();
      tagged.setTag("where", where);
      tagged.captureException(problem);
    })
    // The caller has already logged the error; a failed report must not add a second failure.
    .catch(() => {
      scopes.delete(dsn);
    });
}

/** Logs the error without bound query values, then reports it. */
export function logError(message: string, error: unknown, organizationId: string | undefined): void {
  console.error(message, describeError(error));
  reportError(error, message, organizationId);
}
