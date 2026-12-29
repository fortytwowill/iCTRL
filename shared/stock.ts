export type StockStatus = "out" | "low" | "over" | "ok";

/**
 * Per ABC class, the percentage of optimal inventory at or below which an item is low.
 * A-class items are the few high-value ones, run on the tightest cushion.
 */
export interface AbcThresholds {
  A: number;
  B: number;
  C: number;
}

export const DEFAULT_ABC_THRESHOLDS: AbcThresholds = { A: 10, B: 15, C: 20 };

export interface StockLevels {
  amount: number;
  optimalInventory: number;
  abcCurve: string;
}

/**
 * The amount at or below which the item is low, not rounded. An unknown class counts as C;
 * a missing threshold falls back to that class's default, but a stored 0 is kept.
 */
export function lowStockLevel(
  { optimalInventory, abcCurve }: Omit<StockLevels, "amount">,
  thresholds: AbcThresholds,
): number {
  let percent = DEFAULT_ABC_THRESHOLDS.C;
  if (abcCurve === "A" || abcCurve === "B" || abcCurve === "C") {
    const configured = thresholds[abcCurve];
    percent = Number.isFinite(configured) ? configured : DEFAULT_ABC_THRESHOLDS[abcCurve];
  }
  return (optimalInventory * percent) / 100;
}

/** Exactly one status per item: nothing on hand is "out", never "low". */
export function stockStatus(levels: StockLevels, thresholds: AbcThresholds): StockStatus {
  if (levels.amount === 0) return "out";
  if (levels.amount <= lowStockLevel(levels, thresholds)) return "low";
  if (levels.amount > levels.optimalInventory) return "over";
  return "ok";
}

/** 0 would never flag an item and more than 100 would flag well-stocked ones. */
export const MIN_THRESHOLD_PERCENT = 1;
export const MAX_THRESHOLD_PERCENT = 100;

export type ThresholdsProblem =
  | { code: "range"; curve: keyof AbcThresholds }
  | { code: "order"; lower: "A" | "B"; upper: "B" | "C" };

/**
 * The rule the three thresholds break, or null. They must not fall from A to C, because a
 * higher percentage flags an item sooner. Three equal ones are a deliberate single policy.
 */
export function thresholdsProblem(thresholds: AbcThresholds): ThresholdsProblem | null {
  for (const curve of ["A", "B", "C"] as const) {
    const value = thresholds[curve];
    if (!Number.isFinite(value) || value < MIN_THRESHOLD_PERCENT || value > MAX_THRESHOLD_PERCENT) {
      return { code: "range", curve };
    }
  }
  if (thresholds.A > thresholds.B) return { code: "order", lower: "A", upper: "B" };
  if (thresholds.B > thresholds.C) return { code: "order", lower: "B", upper: "C" };
  return null;
}
