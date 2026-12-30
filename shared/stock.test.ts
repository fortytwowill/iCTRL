// @vitest-environment node
import { describe, expect, it } from "vitest";
import { DEFAULT_ABC_THRESHOLDS, stockStatus, thresholdsProblem } from "./stock.js";

describe("stockStatus", () => {
  it.each([
    [0, 0, "C", "out"],
    [1, 10, "A", "low"],
    [2, 10, "A", "ok"],
    [2, 10, "D", "low"],
    [15, 100, "B", "low"],
    [10, 10, "C", "ok"],
    [11, 10, "C", "over"],
    [3, 0, "C", "over"],
  ] as const)("calls %i of %i in class %s %s", (amount, optimalInventory, abcCurve, status) => {
    expect(stockStatus({ amount, optimalInventory, abcCurve }, DEFAULT_ABC_THRESHOLDS)).toBe(status);
  });

  it("uses the organisation's own thresholds", () => {
    expect(stockStatus({ amount: 50, optimalInventory: 100, abcCurve: "B" }, { A: 1, B: 50, C: 100 })).toBe("low");
  });
});

describe("thresholdsProblem", () => {
  it.each([
    [{ A: 10, B: 15, C: 20 }, null],
    [{ A: 20, B: 20, C: 20 }, null],
    [{ A: 0, B: 15, C: 20 }, { code: "range", curve: "A" }],
    [{ A: 10, B: 15, C: 101 }, { code: "range", curve: "C" }],
    [{ A: 10, B: Number.NaN, C: 20 }, { code: "range", curve: "B" }],
    [{ A: 16, B: 15, C: 20 }, { code: "order", lower: "A", upper: "B" }],
    [{ A: 10, B: 21, C: 20 }, { code: "order", lower: "B", upper: "C" }],
  ])("reads %j as %j", (thresholds, problem) => {
    expect(thresholdsProblem(thresholds)).toEqual(problem);
  });
});
