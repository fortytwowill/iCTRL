const DEFAULT_TIME_ZONE = "UTC";

/**
 * The zone the assistant's timestamps are written in: the viewer's, falling
 * back to UTC when the client sent nothing usable.
 *
 * The snapshot is read by a model asked questions like "what moved today", and
 * a UTC day is the previous day for anyone west of Greenwich — the same split
 * the log date filter had before `created_at` became `timestamptz`.
 */
export function resolveSnapshotTimeZone(timeZone?: string | null): string {
  if (!timeZone) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone });
    return timeZone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** `YYYY-MM-DD HH:mm` in `zone`, which must already have been resolved. */
export function snapshotTimestamp(zone: string): (date: Date) => string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (date) => formatter.format(date).replace(",", "");
}
