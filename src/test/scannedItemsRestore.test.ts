import { describe, expect, it } from "vitest";
import { restoreScannedItem, type Item, type ScannedCheckoutItem } from "@/types/inventory";

const entry = (code: string): ScannedCheckoutItem => ({ item: { item_code: code } as Item, quantity: 1 });

/**
 * Undo has to put the row back in its old place, and it must not resurrect a
 * code the operator scanned again after removing it.
 */
describe("restoreScannedItem", () => {
  it("puts the entry back at its old index", () => {
    const restored = restoreScannedItem([entry("A"), entry("C")], entry("B"), 1);
    expect(restored.map((item) => item.item.item_code)).toEqual(["A", "B", "C"]);
  });

  it("leaves the list alone when the code is back in it", () => {
    const list = [entry("A"), entry("B")];
    expect(restoreScannedItem(list, entry("B"), 0)).toBe(list);
  });

  it("appends when the old index is past the end", () => {
    const restored = restoreScannedItem([entry("A")], entry("C"), 5);
    expect(restored.map((item) => item.item.item_code)).toEqual(["A", "C"]);
  });
});
