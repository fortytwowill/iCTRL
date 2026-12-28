import { addDays, format, isValid, parseISO, startOfDay, type Locale } from "date-fns";
import i18n from "@/i18n";

export interface LogPeriod {
  /** Inclusive local calendar day in YYYY-MM-DD format. */
  startDate: string;
  /** Inclusive local calendar day in YYYY-MM-DD format. */
  endDate: string;
}

export type LogDateBounds = {
  /** Raw ISO created_at of the earliest matching record. */
  earliest: string;
  /** Raw ISO created_at of the latest matching record. */
  latest: string;
} | null;

const LOG_PERIOD_YEAR_PADDING = 5;

interface LogYearRange {
  minYear: number;
  maxYear: number;
}

export function getLogPeriodYearRange(years: readonly number[], fallbackYear: number): LogYearRange {
  const known = years.length ? years : [fallbackYear];
  // A YYYY-MM-DD day has a four-digit year.
  return {
    minYear: Math.max(1000, Math.min(...known) - LOG_PERIOD_YEAR_PADDING),
    maxYear: Math.min(9999, Math.max(...known) + LOG_PERIOD_YEAR_PADDING),
  };
}

export function isLogDayWithinYears(day: string, range: LogYearRange): boolean {
  if (!parseLogDate(day)) return false;
  const year = Number(day.slice(0, 4));
  return year >= range.minYear && year <= range.maxYear;
}

const LOG_DATE_FORMAT = "yyyy-MM-dd";
const LOG_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Never uses `new Date('YYYY-MM-DD')`, which treats the value as UTC. */
export function parseLogDate(value: string): Date | undefined {
  if (!LOG_DATE_REGEX.test(value)) return undefined;
  const parsed = parseISO(value);
  if (!isValid(parsed)) return undefined;
  // Round-trip through format to reject normalised overflow such as 2026-02-30 → 2026-03-02.
  if (format(parsed, LOG_DATE_FORMAT) !== value) return undefined;
  return startOfDay(parsed);
}

/** Takes calendar days or instants; each is shown as its local day. */
export function formatLogDayRange(startDate: string, endDate: string, locale?: Locale): string {
  const [start, end] = [startDate, endDate].map((value) => format(parseISO(value), "PP", { locale }));
  return start === end ? start : `${start} – ${end}`;
}

/**
 * Convert an inclusive local-day period into the instants a `timestamptz`
 * query compares: `gte(startInclusive)` and `lt(endExclusive)`.
 *
 * endExclusive is local midnight AFTER the end date, so the end day is
 * included whole. Throws on malformed or reversed dates.
 * Uses calendar-day addition to handle 23/25-hour DST days correctly.
 */
export function getLogPeriodBounds(period: LogPeriod): {
  startInclusive: string;
  endExclusive: string;
} {
  const start = parseLogDate(period.startDate);
  const end = parseLogDate(period.endDate);
  if (!start || !end) {
    throw new Error(i18n.t("logs.selectValidDates"));
  }
  if (end < start) {
    throw new Error(i18n.t("logs.endBeforeStart"));
  }
  const startInclusive = start.toISOString();
  const endExclusive = addDays(startOfDay(end), 1).toISOString();
  return { startInclusive, endExclusive };
}
