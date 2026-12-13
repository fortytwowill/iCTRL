import { addDays, format, isValid, parseISO, startOfDay } from 'date-fns';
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

/**
 * How many years either side of the known log dates the period picker may
 * navigate to, and accept typed dates in.
 *
 * The picker used to derive its year list from the data bounds alone, so a
 * single day of logs offered exactly one year and no earlier year could be
 * reached from the jump at all.
 */
export const LOG_PERIOD_YEAR_PADDING = 5;

export interface LogYearRange {
  minYear: number;
  maxYear: number;
}

/**
 * The inclusive year range the period picker offers, padded either side of the
 * years it was given. `fallbackYear` is used when no year is known at all.
 */
export function getLogPeriodYearRange(
  years: readonly number[],
  fallbackYear: number
): LogYearRange {
  const known = years.length ? years : [fallbackYear];
  return {
    minYear: Math.min(...known) - LOG_PERIOD_YEAR_PADDING,
    maxYear: Math.max(...known) + LOG_PERIOD_YEAR_PADDING,
  };
}

/**
 * Whether a YYYY-MM-DD day is a real date inside an inclusive year range.
 *
 * Compares the year alone, since a range always spans whole years. No
 * instant is converted to a local day here, so the answer cannot shift by a
 * timezone.
 */
export function isLogDayWithinYears(day: string, range: LogYearRange): boolean {
  if (!parseLogDate(day)) return false;
  const year = Number(day.slice(0, 4));
  return year >= range.minYear && year <= range.maxYear;
}

const LOG_DATE_FORMAT = 'yyyy-MM-dd';
const LOG_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a strict YYYY-MM-DD string into a local Date at midnight.
 * Returns undefined for malformed strings, invalid calendar dates (e.g. Feb 30),
 * or normalised overflow that does not round-trip to the original input.
 * Never uses `new Date('YYYY-MM-DD')`, which treats the value as UTC.
 */
export function parseLogDate(value: string): Date | undefined {
  if (!LOG_DATE_REGEX.test(value)) return undefined;
  const parsed = parseISO(value);
  if (!isValid(parsed)) return undefined;
  // Round-trip through format to reject normalised overflow such as 2026-02-30 → 2026-03-02.
  if (format(parsed, LOG_DATE_FORMAT) !== value) return undefined;
  return startOfDay(parsed);
}

/**
 * Human label for a range of calendar days. A single day reads once, not as
 * "Dec 12, 2026 – Dec 12, 2026"; the picker allows same-day periods, so the
 * repeated form showed up on every one of them.
 */
export function formatLogDayRange(startDate: string, endDate: string): string {
  const start = format(parseISO(startDate), 'MMM d, yyyy');
  if (startDate === endDate) return start;
  return `${start} – ${format(parseISO(endDate), 'MMM d, yyyy')}`;
}

/**
 * Convert an inclusive local-day period into the instants a `timestamptz`
 * query compares: `gte(startInclusive)` and `lt(endExclusive)`.
 *
 * endExclusive is local midnight AFTER the end date, so the end day is
 * included whole — `lte` against the end day's own 00:00 excluded every
 * record of that day, and a period of today..today returned nothing.
 * Same-day ranges are valid. Throws on missing, malformed or reversed dates.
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