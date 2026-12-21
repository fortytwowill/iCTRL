import { describe, expect, it } from "vitest";
import { render } from "./render";
import { BRAND_ORANGE, BrandMark, BrandStateMark } from "@/components/common/BrandMark";

/**
 * The mark has one moving part: its check. It is solid on the full mark and
 * while a page loads, and a dashed outline where a list or a page has nothing
 * in it. These pin which state shows which, because the two are easy to swap
 * and nothing else in the suite looks at the drawing.
 */
describe("brand mark", () => {
  it("fills the check on the full mark and on the loading state", () => {
    for (const mark of [<BrandMark key="full" />, <BrandStateMark key="loading" state="loading" />]) {
      const { container, unmount } = render(mark);
      expect(container.querySelector(`path[fill="${BRAND_ORANGE}"]`)).not.toBeNull();
      expect(container.querySelector("path[stroke-dasharray]")).toBeNull();
      unmount();
    }
  });

  it("leaves the check as a dashed outline on the empty state", () => {
    const { container } = render(<BrandStateMark state="empty" />);
    expect(container.querySelector(`path[fill="${BRAND_ORANGE}"]`)).toBeNull();
    expect(container.querySelector(`path[stroke="${BRAND_ORANGE}"][stroke-dasharray]`)).not.toBeNull();
  });
});
