import type { ErrorEvent as SentryErrorEvent } from "@sentry/browser";
import { scrubText } from "@/lib/errorReportingRules";

/**
 * Sends this browser's uncaught errors to the active organisation's Sentry project.
 * Without a DSN nothing is loaded and nothing is sent. The client is built with no
 * integrations, so no page address, breadcrumb, cookie or user detail is attached to an
 * event: only the error's type, message and stack leave, after scrubText.
 */
let capture: ((error: Error) => void) | null = null;
let activeDsn = "";
let listening = false;

function scrubEvent(event: SentryErrorEvent): SentryErrorEvent {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.message) event.message = scrubText(event.message);
  return event;
}

/**
 * Registered by the first DSN that starts, by the module that owns `capture`: an error
 * thrown before any DSN is known has nowhere to go, so nothing is lost by waiting. React 19
 * hands an error no boundary caught to `window.reportError`, which fires the same `error`
 * event as any other uncaught exception.
 */
function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("error", (event) => {
    if (event.error instanceof Error) capture?.(event.error);
  });
  window.addEventListener("unhandledrejection", (event) => {
    if (event.reason instanceof Error) capture?.(event.reason);
  });
}

/**
 * For an error a boundary caught. React keeps those away from `window`, so `listen` never sees
 * them; ErrorBoundary hands them over here.
 */
export function reportCaughtError(error: unknown): void {
  if (error instanceof Error) capture?.(error);
}

/** `dsn` is the organisation's DSN, or "" when it has none or nobody is signed in. */
export async function setErrorReportingDsn(dsn: string): Promise<void> {
  if (dsn === activeDsn) return;
  activeDsn = dsn;
  capture = null;
  if (!dsn) return;
  try {
    // Lazy load on purpose: a browser session with no DSN must not download Sentry
    // at all — loading the known module is runtime-selected by the stored DSN.
    const { BrowserClient, Scope, defaultStackParser, makeFetchTransport } = await import("@sentry/browser");
    // The organisation changed, or signed out, while the chunk was loading.
    if (dsn !== activeDsn) return;
    const client = new BrowserClient({
      dsn,
      environment: import.meta.env.MODE,
      transport: makeFetchTransport,
      stackParser: defaultStackParser,
      integrations: [],
      sendClientReports: false,
      dataCollection: { userInfo: false },
      beforeSend: scrubEvent,
    });
    const scope = new Scope();
    scope.setClient(client);
    client.init();
    capture = (error) => {
      scope.captureException(error);
    };
    listen();
  } catch (error) {
    // The app works without the reporter; the next DSN change tries again.
    activeDsn = "";
    console.warn("Error reporting could not start", error);
  }
}
