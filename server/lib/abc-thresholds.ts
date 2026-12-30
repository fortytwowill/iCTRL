import { z } from "zod";
import {
  DEFAULT_ABC_THRESHOLDS,
  MAX_THRESHOLD_PERCENT,
  MIN_THRESHOLD_PERCENT,
  thresholdsProblem,
  type AbcThresholds,
} from "../../shared/stock.js";
import { readSettingObject } from "./org-settings.js";

export const ABC_THRESHOLDS_KEY = "abcThresholds";

const thresholdPercent = z.coerce
  .number({ error: `must be a percentage between ${MIN_THRESHOLD_PERCENT} and ${MAX_THRESHOLD_PERCENT}` })
  .min(MIN_THRESHOLD_PERCENT, `must be at least ${MIN_THRESHOLD_PERCENT}%`)
  .max(MAX_THRESHOLD_PERCENT, `must not exceed ${MAX_THRESHOLD_PERCENT}%`);

const WHY_ORDERED = {
  A: "an A-class item runs on the tightest cushion",
  B: "a C-class item carries the widest cushion",
};

export const abcThresholdsSchema = z
  .object({ A: thresholdPercent, B: thresholdPercent, C: thresholdPercent })
  .superRefine((thresholds, ctx) => {
    const problem = thresholdsProblem(thresholds);
    if (problem?.code !== "order") return;
    const { lower, upper } = problem;
    ctx.addIssue({
      code: "custom",
      message: `Threshold ${lower} (${thresholds[lower]}%) must not be higher than ${upper} (${thresholds[upper]}%): ${WHY_ORDERED[lower]}.`,
    });
  });

/**
 * A stored row may predate the rule above, so a trio that breaks it is read as the shipped
 * default. Wholesale, because the order is a property of the three together.
 */
export async function readAbcThresholds(organizationId: string): Promise<AbcThresholds> {
  const parsed = abcThresholdsSchema.safeParse(await readSettingObject(organizationId, ABC_THRESHOLDS_KEY));
  return parsed.success ? parsed.data : DEFAULT_ABC_THRESHOLDS;
}
