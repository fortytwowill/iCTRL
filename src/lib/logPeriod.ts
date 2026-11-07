import { addDays, format, isValid, parseISO, startOfDay } from 'date-fns';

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
 * Compares the year alone, since a range always spans whole years, so no
 * instant is converted to a local day here and the naive-timestamp defect
 * recorded in MIGRATION_PLAN.md cannot shift the answer.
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
 * Convert an inclusive local-day period into ISO timestamps suitable for
 * PostgREST filtering. endExclusive is local midnight AFTER the end date,
 * so queries should use gte(startInclusive) and lt(endExclusive).
 * Same-day ranges are valid. Throws on missing/malformed/reversed dates.
 * Uses calendar-day addition to handle 23/25-hour DST days correctly.
 */
/**
 * The exclusive end of an inclusive local-day period, as a calendar day.
 *
 * This exists instead of `getLogPeriodBounds` for the log queries because
 * `transaction_logs.created_at` is `timestamp without time zone` and is
 * written by `defaultNow()`, so it holds the DATABASE server's local wall
 * clock with no offset — and the API then serialises it with a trailing `Z`.
 * Comparing a true UTC instant against those values is therefore wrong by the
 * server's offset. Day strings compared as-is are not: both sides are the same
 * naive wall clock.
 *
 * Returning the day AFTER the end day, with the server comparing exclusively,
 * is what makes an inclusive end inclusive. `lte` against the end day's own
 * 00:00 excluded every record of that day, so a period of today..today
 * returned nothing.
 *
 * The underlying column type is the real defect; see
 * MIGRATION_PLAN.md. Once those columns are `timestamptz`, this should become
 * `getLogPeriodBounds` and the naive comparison can go.
 */
export function getLogPeriodDayBounds(period: LogPeriod): {
  startDay: string;
  endDayExclusive: string;
} {
  const start = parseLogDate(period.startDate);
  const end = parseLogDate(period.endDate);
  if (!start || !end) {
    throw new Error('Select a valid start and end date.');
  }
  if (end < start) {
    throw new Error('End date must be on or after start date.');
  }
  return {
    startDay: period.startDate,
    endDayExclusive: format(addDays(startOfDay(end), 1), LOG_DATE_FORMAT),
  };
}

export function getLogPeriodBounds(period: LogPeriod): {
  startInclusive: string;
  endExclusive: string;
} {
  const start = parseLogDate(period.startDate);
  const end = parseLogDate(period.endDate);
  if (!start || !end) {
    throw new Error('Select a valid start and end date.');
  }
  if (end < start) {
    throw new Error('End date must be on or after start date.');
  }
  const startInclusive = start.toISOString();
  const endExclusive = addDays(startOfDay(end), 1).toISOString();
  return { startInclusive, endExclusive };
}