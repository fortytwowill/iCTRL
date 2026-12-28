import { describe, expect, it } from "vitest";
import {
  formatLogDayRange,
  getLogPeriodBounds,
  getLogPeriodYearRange,
  isLogDayWithinYears,
  parseLogDate,
} from "../lib/logPeriod";

describe("parseLogDate", () => {
  it("parses a valid YYYY-MM-DD string into local midnight", () => {
    const date = parseLogDate("2026-03-15");
    expect(date).toBeDefined();
    expect(date?.getHours()).toBe(0);
    expect(date?.getMinutes()).toBe(0);
    expect(date?.getSeconds()).toBe(0);
  });

  it("returns undefined for malformed strings", () => {
    expect(parseLogDate("not-a-date")).toBeUndefined();
    expect(parseLogDate("2026/03/15")).toBeUndefined();
    expect(parseLogDate("26-03-15")).toBeUndefined();
  });

  it("returns undefined for invalid calendar dates (overflow)", () => {
    expect(parseLogDate("2026-02-30")).toBeUndefined();
    expect(parseLogDate("2026-04-31")).toBeUndefined();
  });

  it("handles leap year correctly", () => {
    const date = parseLogDate("2024-02-29");
    expect(date).toBeDefined();
    expect(parseLogDate("2025-02-29")).toBeUndefined();
  });
});

describe("getLogPeriodBounds", () => {
  it("throws on missing or malformed dates", () => {
    expect(() => getLogPeriodBounds({ startDate: "", endDate: "2026-01-01" })).toThrow(
      "Select a valid start and end date.",
    );
    expect(() => getLogPeriodBounds({ startDate: "bad", endDate: "2026-01-01" })).toThrow(
      "Select a valid start and end date.",
    );
  });

  it("throws on reversed dates", () => {
    expect(() => getLogPeriodBounds({ startDate: "2026-01-05", endDate: "2026-01-01" })).toThrow(
      "End date must be on or after start date.",
    );
  });

  // `created_at` is timestamptz, so the bounds must be instants of local midnight: a
  // UTC-midnight bound drops or adds rows for any viewer whose day starts elsewhere.
  it.each([
    ["one day", "2026-06-15", "2026-06-15", new Date(2026, 5, 15), new Date(2026, 5, 16)],
    ["a year boundary", "2025-12-28", "2026-01-03", new Date(2025, 11, 28), new Date(2026, 0, 4)],
  ])("covers %s from local midnight to the midnight after the end day", (_name, startDate, endDate, from, to) => {
    expect(getLogPeriodBounds({ startDate, endDate })).toEqual({
      startInclusive: from.toISOString(),
      endExclusive: to.toISOString(),
    });
  });
});
describe("getLogPeriodYearRange", () => {
  it("pads a single known year on both sides", () => {
    expect(getLogPeriodYearRange([2026], 2026)).toEqual({ minYear: 2021, maxYear: 2031 });
  });

  it("spans the extremes of several known years", () => {
    expect(getLogPeriodYearRange([2024, 2026, 2025], 2026)).toEqual({ minYear: 2019, maxYear: 2031 });
  });

  it.each([
    [9998, 9993, 9999],
    [1002, 1000, 1007],
  ])("stays within the four-digit years around %i", (year, minYear, maxYear) => {
    expect(getLogPeriodYearRange([year], 2026)).toEqual({ minYear, maxYear });
  });

  it("falls back when no year is known", () => {
    expect(getLogPeriodYearRange([], 2030)).toEqual({ minYear: 2025, maxYear: 2035 });
  });
});

describe("isLogDayWithinYears", () => {
  const range = { minYear: 2021, maxYear: 2031 };

  it("accepts the first and last day of the range", () => {
    expect(isLogDayWithinYears("2021-01-01", range)).toBe(true);
    expect(isLogDayWithinYears("2031-12-31", range)).toBe(true);
  });

  it("rejects days outside the range", () => {
    expect(isLogDayWithinYears("0001-01-01", range)).toBe(false);
    expect(isLogDayWithinYears("2020-12-31", range)).toBe(false);
    expect(isLogDayWithinYears("2032-01-01", range)).toBe(false);
  });

  it("rejects malformed and impossible days", () => {
    expect(isLogDayWithinYears("", range)).toBe(false);
    expect(isLogDayWithinYears("2026-02-30", range)).toBe(false);
  });
});

describe("formatLogDayRange", () => {
  it("names a single day once", () => {
    expect(formatLogDayRange("2026-12-12", "2026-12-12")).toBe("Dec 12, 2026");
  });

  it("joins two different days with an en dash", () => {
    expect(formatLogDayRange("2026-03-15", "2026-03-20")).toBe("Mar 15, 2026 – Mar 20, 2026");
  });

  it("treats consecutive days either side of a month boundary as a range", () => {
    expect(formatLogDayRange("2026-01-31", "2026-02-01")).toBe("Jan 31, 2026 – Feb 1, 2026");
  });
});
