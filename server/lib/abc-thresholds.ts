import { z } from "zod";
import { readSettingObject } from "./org-settings.js";
import { DEFAULT_ABC_THRESHOLDS, type AbcThresholds } from "./stock-rules.js";

export const ABC_THRESHOLDS_KEY = "abcThresholds";

/**
 * Bounds and ordering for the ABC thresholds.
 *
 * Each value is the percentage of optimal inventory at which an item of that
 * class is flagged low (`isLowStock` in src/types/inventory.ts), so a
 * percentage outside 1..100 is not a policy at all: 0 never flags anything, and
 * 500 flags every item holding less than five times its optimal stock. The
 * numbers were only coerced, with no bound applied, so
 * `POST /api/settings/abc-thresholds` with `A=500, B=-20, C=0` answered 200.
 *
 * The ordering rule follows from how the numbers are used rather than from the
 * letters: a *higher* percentage flags an item sooner. A-class lines are the few
 * high-value ones, watched most closely and run on the smallest cushion, which
 * is why the shipped defaults rise 10/15/20 from A to C. `A=90, B=50, C=5`
 * inverts that — every A-class item then reads as low below 90% of optimal — so
 * A may not sit above B, nor B above C. Three equal percentages are a
 * deliberate single policy and stay allowed.
 */
export const MIN_THRESHOLD_PERCENT = 1;
export const MAX_THRESHOLD_PERCENT = 100;

export const thresholdPercent = z.coerce
  .number({ invalid_type_error: `must be a percentage between ${MIN_THRESHOLD_PERCENT} and ${MAX_THRESHOLD_PERCENT}` })
  .min(MIN_THRESHOLD_PERCENT, `must be at least ${MIN_THRESHOLD_PERCENT}%`)
  .max(MAX_THRESHOLD_PERCENT, `must not exceed ${MAX_THRESHOLD_PERCENT}%`);

export const abcThresholdsSchema = z
  .object({ A: thresholdPercent, B: thresholdPercent, C: thresholdPercent })
  .superRefine((thresholds, ctx) => {
    if (thresholds.A > thresholds.B) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Threshold A (${thresholds.A}%) must not be higher than B (${thresholds.B}%): an A-class item runs on the tightest cushion.`,
      });
    }
    if (thresholds.B > thresholds.C) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Threshold B (${thresholds.B}%) must not be higher than C (${thresholds.C}%): a C-class item carries the widest cushion.`,
      });
    }
  });

/**
 * A stored row may predate the rule above — the endpoint used to accept
 * `A=500, B=-20, C=0` — so a trio that breaks it is read back as the shipped
 * default rather than handed to `isLowStock`. Wholesale, not field by field:
 * the ordering rule is a property of the three together.
 */
export function readableThresholds(stored: unknown): AbcThresholds {
  const parsed = abcThresholdsSchema.safeParse(stored);
  return parsed.success ? parsed.data : DEFAULT_ABC_THRESHOLDS;
}

export async function readAbcThresholds(organizationId: string): Promise<AbcThresholds> {
  return readableThresholds(await readSettingObject(organizationId, ABC_THRESHOLDS_KEY));
}
