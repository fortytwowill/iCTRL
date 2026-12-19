import { describe, expect, it } from "vitest";
import {
  ALERT_KINDS as SERVER_ALERT_KINDS,
  DEFAULT_ABC_THRESHOLDS as SERVER_DEFAULTS,
  stockStatus,
} from "../../server/lib/stock-rules";
import {
  ALERT_KINDS,
  DEFAULT_ABC_THRESHOLDS,
  isLowStock,
  isOverstock,
  type ABCThresholds,
  type Item,
} from "@/types/inventory";

/**
 * The server decides alert transitions and the dashboard decides badges; both
 * must call the same item low/over/out, or an alert fires for a state the
 * dashboard never shows.
 */
describe("server stockStatus matches the dashboard", () => {
  it("shares defaults and alert kinds", () => {
    expect(SERVER_DEFAULTS).toEqual(DEFAULT_ABC_THRESHOLDS);
    expect([...SERVER_ALERT_KINDS]).toEqual([...ALERT_KINDS]);
  });

  const cases: [number, number, string][] = [
    [0, 10, "A"],
    [1, 10, "A"],
    [2, 10, "A"],
    [11, 10, "C"],
    [3, 0, "C"],
    [0, 0, "C"],
    [2, 10, "D"],
    [15, 100, "B"],
  ];
  const sets: ABCThresholds[] = [DEFAULT_ABC_THRESHOLDS, { A: 1, B: 50, C: 100 }];

  for (const thresholds of sets) {
    for (const [amount, optimal, curve] of cases) {
      it(`amount ${amount}, optimal ${optimal}, curve ${curve}, thresholds ${JSON.stringify(thresholds)}`, () => {
        const item = { amount, optimal_inventory: optimal, abc_curve: curve } as Item;
        const dashboard =
          amount === 0 ? "out" : isLowStock(item, thresholds) ? "low" : isOverstock(item) ? "over" : "ok";
        expect(stockStatus({ amount, optimalInventory: optimal, abcCurve: curve }, thresholds)).toBe(
          dashboard,
        );
      });
    }
  }
});
