// @vitest-environment node
import { describe, expect, it } from "vitest";
import { RequestError } from "./route-errors.js";
import { toDate, toInt, toRouteParam, toTrimmedString } from "./request-values.js";

describe("toInt", () => {
  it("rejects arrays, booleans and blank strings instead of coercing them", () => {
    expect(toInt(["5"], { min: 0 })).toBeNull();
    expect(toInt(true, { min: 0 })).toBeNull();
    expect(toInt("   ", { min: 0 })).toBeNull();
    // Query params arrive as strings and must still work.
    expect(toInt("5", { min: 0 })).toBe(5);
  });
});

describe("toDate", () => {
  it("refuses years a date input cannot represent", () => {
    expect(toDate(new Date(Date.UTC(999, 0, 1)))).toBeNull();
    expect(toDate(new Date(Date.UTC(10000, 0, 1)))).toBeNull();
    expect(toDate(new Date(Date.UTC(2026, 0, 1)))).toEqual(new Date(Date.UTC(2026, 0, 1)));
  });
});

describe("text helpers", () => {
  it("refuses a NUL byte rather than passing it to the database", () => {
    expect(() => toTrimmedString("a\u0000b")).toThrow(RequestError);
    expect(() => toTrimmedString("a\u0000b")).toThrow("Invalid characters");
    expect(() => toRouteParam("a\u0000b")).toThrow("Invalid characters");
    expect(() => toRouteParam(["a\u0000b"])).toThrow("Invalid characters");
  });
});
