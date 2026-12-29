import { describe, expect, it } from "vitest";
import { DEFAULT_CUSTOM_FORMAT, PREDEFINED_FORMATS } from "@/lib/labels";

describe("label formats", () => {
  it.each([...PREDEFINED_FORMATS, DEFAULT_CUSTOM_FORMAT])("$name fits its own sheet", (format) => {
    const { sheet, label, grid, margins, gap } = format;
    const width =
      margins.left + margins.right + grid.columns * label.width + (grid.columns - 1) * gap.horizontal;
    const height = margins.top + margins.bottom + grid.rows * label.height + (grid.rows - 1) * gap.vertical;
    // Published label sizes are rounded, so allow a hair.
    expect(width).toBeLessThanOrEqual(sheet.width * 1.001);
    expect(height).toBeLessThanOrEqual(sheet.height * 1.001);
  });
});
