export const SENTRY_DSN_RULE =
  "DSN must look like https://<key>@<host>/<project id>, as shown under Client Keys in your Sentry project";

/**
 * The shape Sentry's own parser accepts, minus the legacy "key:secret" form: every
 * member's browser is sent this value, so it must not carry a secret. The shape allows any
 * http(s) host; the server separately refuses internal ones (server/lib/error-reporting.ts).
 */
// A path segment of "." or ".." is refused: it would rewrite the address reports are sent to.
const SENTRY_DSN_PATTERN = /^https?:\/\/\w+@[\w.-]+(?::\d+)?\/(?:(?!\.{1,2}\/)[\w.-]+\/)*\d+$/;

export function isUsableSentryDsn(value: string): boolean {
  return value.length <= 300 && SENTRY_DSN_PATTERN.test(value);
}

const MAX_SCRUBBED_LENGTH = 2_000;
/** The patterns below take time that grows with the square of a long run without spaces. */
const MAX_SCANNED_LENGTH = 10_000;

// ponytail: pattern-based, so it also hides IP addresses and timestamps (as "[number]") and
// long mixed-case identifiers (as "[token]"). Narrow a pattern if a report ever needs them.
export function scrubText(text: string): string {
  // Drizzle appends the bound values of a failed query: personal data or stored secrets.
  const whole = text.replace(/\nparams:[\s\S]*$/, "");
  // Cut before a word, never through it: no pattern would match half an address.
  const scanned = whole.length > MAX_SCANNED_LENGTH ? whole.slice(0, MAX_SCANNED_LENGTH).replace(/\S*$/, "") : whole;
  return (
    scanned
      .replace(/[\w.+-]+@[\w.-]+/g, "[email]")
      // Link tokens, API keys and ids. All-lowercase snake_case names (tables, constraints) stay.
      .replace(/[\w-]{24,}/g, (run) => (/^[a-z_]+$/.test(run) ? run : "[token]"))
      .replace(/\+?\d[\d ().-]{7,}\d/g, "[number]")
      // Redaction ran first, so the cut can only split a marker, never leave a partial
      // email, phone number or token that no pattern matched.
      .slice(0, MAX_SCRUBBED_LENGTH)
  );
}

/** Scrubs a Sentry event in place; the shape both Sentry clients hand to `beforeSend`. */
export function scrubEvent<E extends { message?: string; exception?: { values?: { value?: string }[] } }>(event: E): E {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.message) event.message = scrubText(event.message);
  return event;
}

/** An error as one safe log entry: `console.error` would print bound query values in full. */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return scrubText(String(error));
  // scrubText cuts everything after "params:", so the frames are taken from behind the message.
  const frames = (error.message && error.stack?.split(error.message)[1]) || "";
  const described = scrubText(`${error.name}: ${error.message}`) + frames;
  const { cause } = error as { cause?: string | { code?: unknown; message?: unknown } };
  if (!cause) return described;
  if (typeof cause === "string") return `${described}\ncause: ${scrubText(cause)}`;
  const code = typeof cause.code === "string" ? `${cause.code} ` : "";
  return `${described}\ncause: ${code}${scrubText(String(cause.message ?? "(no message)"))}`;
}
