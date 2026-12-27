import { lowStockLevel, stockStatus, type AbcThresholds, type StockStatus } from "@shared/stock";
import type { Item } from "@/types/inventory";

type StockedItem = Pick<Item, "amount" | "optimal_inventory" | "abc_curve">;

const levelsOf = (item: StockedItem) => ({
  amount: item.amount,
  optimalInventory: item.optimal_inventory,
  abcCurve: item.abc_curve,
});

export function itemStockStatus(item: StockedItem, thresholds: AbcThresholds): StockStatus {
  return stockStatus(levelsOf(item), thresholds);
}

/** For the text "Low Stock (≤n)" only: rounded up, so it must not decide the status. */
export function lowStockLabelLevel(item: StockedItem, thresholds: AbcThresholds): number {
  return Math.ceil(lowStockLevel(levelsOf(item), thresholds));
}
