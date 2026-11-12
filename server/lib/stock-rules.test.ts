// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DEFAULT_ABC_THRESHOLDS,
  alertLines,
  smsBody,
  type StockChange,
  type StockLevels,
} from "./stock-rules.js";

const lv = (amount: number, optimalInventory = 100, abcCurve = "C"): StockLevels => ({
  amount,
  optimalInventory,
  abcCurve,
});

const change = (before: StockLevels | null, after: StockLevels | null, extra: Partial<StockChange> = {}): StockChange => ({
  itemCode: "X-1",
  description: "Widget",
  before,
  after,
  ...extra,
});

const kinds = (c: StockChange) => alertLines(c, DEFAULT_ABC_THRESHOLDS).map((l) => l.kind);

describe("alertLines", () => {
  it("ok -> low fires low_stock", () => {
    expect(kinds(change(lv(50), lv(20)))).toEqual(["low_stock"]);
  });

  it("out -> low fires only back_in_stock", () => {
    expect(kinds(change(lv(0), lv(5)))).toEqual(["back_in_stock"]);
  });

  it("low -> out fires out_of_stock", () => {
    expect(kinds(change(lv(5), lv(0)))).toEqual(["out_of_stock"]);
  });

  it("ok -> over fires overstock", () => {
    expect(kinds(change(lv(50), lv(150)))).toEqual(["overstock"]);
  });

  it("out -> over fires back_in_stock and overstock", () => {
    expect(kinds(change(lv(0), lv(150)))).toEqual(["overstock", "back_in_stock"]);
  });

  it("over -> ok fires nothing", () => {
    expect(kinds(change(lv(150), lv(50)))).toEqual([]);
  });

  it("creating an item at zero fires only item_added", () => {
    expect(kinds(change(null, lv(0)))).toEqual(["item_added"]);
  });

  it("deleting fires only item_removed", () => {
    expect(kinds(change(lv(0), null))).toEqual(["item_removed"]);
  });

  it("puts a checkout line before its threshold line", () => {
    const lines = alertLines(
      change(lv(5), lv(0), { movement: { kind: "checkout_recorded", quantity: 5 } }),
      DEFAULT_ABC_THRESHOLDS,
    );
    expect(lines.map((l) => l.line)).toEqual([
      "Checkout: 5 x X-1 Widget (0 left)",
      "Out of stock: X-1 Widget",
    ]);
  });

  it("shortens a long description to 80 characters", () => {
    const [l] = alertLines(change(null, lv(1), { description: "d".repeat(200) }), DEFAULT_ABC_THRESHOLDS);
    expect(l.line).toBe(`Item added: X-1 ${"d".repeat(77)}... (1 on hand)`);
  });
});

describe("smsBody", () => {
  it("returns a short body whole", () => {
    expect(smsBody(["a", "b"])).toBe("iCTRL alert\na\nb");
  });

  it("stays within 1600 characters and counts the dropped lines", () => {
    const lines = Array.from({ length: 40 }, (_, i) => `${i}`.padEnd(100, "x"));
    const body = smsBody(lines);
    expect(body.length).toBeLessThanOrEqual(1600);
    const kept = body.split("\n").length - 2; // header and marker
    expect(body.endsWith(`...and ${lines.length - kept} more`)).toBe(true);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(lines.length);
  });
});
