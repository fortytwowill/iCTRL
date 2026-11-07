import { describe, expect, it } from "vitest";
import {
  DEFAULT_ABC_THRESHOLDS,
  getLowStockThreshold,
  isLowStock,
  type ABCThresholds,
  type Item,
} from "@/types/inventory";

/**
 * `thresholds[item.abc_curve] || 10` treated a configured 0 as a missing
 * value and substituted 10, so an organisation that set a class to 0 — never
 * report this class as low — had it reported low at 10% of optimal instead.
 *
 * 10 was also a fourth number: neither of the two threshold sets this codebase
 * used ({A:30,B:20,C:10} in the pages, {A:10,B:15,C:20} on the server) has a
 * 10 for every class, and DEFAULT_ABC_THRESHOLDS is the one that survived.
 */

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    item_code: "ABC-0001",
    vendor_code: null,
    vendor_id: null,
    category: "Hardware",
    description: "A fastener",
    amount: 1,
    initial_quantity: 100,
    restock_level: 10,
    abc_curve: "A",
    optimal_inventory: 100,
    unit_value: 5,
    reorder_point: null,
    location_id: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("low-stock thresholds", () => {
  it("honours a configured threshold of 0 instead of falling back to 10", () => {
    const thresholds: ABCThresholds = { ...DEFAULT_ABC_THRESHOLDS, A: 0 };
    const item = makeItem({ amount: 1, optimal_inventory: 100 });

    // The old fallback made the level 10, so 1 of 100 was "low" although the
    // class was configured never to report low stock.
    expect(getLowStockThreshold(item, thresholds)).toBe(0);
    expect(isLowStock(item, thresholds)).toBe(false);
  });

  it("still reports an empty shelf as low when the threshold is 0", () => {
    const thresholds: ABCThresholds = { ...DEFAULT_ABC_THRESHOLDS, A: 0 };

    expect(isLowStock(makeItem({ amount: 0 }), thresholds)).toBe(true);
  });

  it("falls back to that class's own default when a threshold is missing", () => {
    // A settings row written before a class existed, or one hand-edited: the
    // value is absent rather than 0, which is the case the fallback is for.
    const partial = { B: 15, C: 20 } as unknown as ABCThresholds;

    expect(getLowStockThreshold(makeItem({ abc_curve: "A" }), partial)).toBe(
      DEFAULT_ABC_THRESHOLDS.A,
    );
  });

  it("reads an ordinary configured threshold unchanged", () => {
    const item = makeItem({ amount: 10, optimal_inventory: 100 });

    expect(getLowStockThreshold(item, DEFAULT_ABC_THRESHOLDS)).toBe(10);
    expect(isLowStock(item, DEFAULT_ABC_THRESHOLDS)).toBe(true);
    expect(isLowStock(makeItem({ amount: 11 }), DEFAULT_ABC_THRESHOLDS)).toBe(false);
  });
});
