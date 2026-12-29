import { z } from "zod";

/** Coerced, because rows saved by an earlier form hold numbers as strings. */
const dimension = z.coerce.number().positive();
const offset = z.coerce.number().nonnegative();

/** Sheet-label geometry. A sheet, label or grid of zero cannot be printed; a margin or gap can. */
export const labelFormatSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.enum(["in", "mm"]),
  sheet: z.object({ width: dimension, height: dimension }),
  label: z.object({ width: dimension, height: dimension }),
  grid: z.object({ columns: dimension, rows: dimension }),
  margins: z.object({ top: offset, bottom: offset, left: offset, right: offset }),
  gap: z.object({ horizontal: offset, vertical: offset }),
});

export type LabelFormat = z.output<typeof labelFormatSchema>;
