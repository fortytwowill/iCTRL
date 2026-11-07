type BrandMarkProps = {
  /** Rendered edge length in px. The source is 512px square, so any value up to that stays sharp. */
  size?: number;
};

/**
 * The iCTRL keycap mark, as shipped in public/logo.png.
 *
 * The pages that carry this used to render a generic lucide `Package` glyph
 * inside a blue box, which is why the product's own icon appeared nowhere in
 * the application. The artwork already contains its own dark background and
 * padding, so it needs no wrapper — only a corner radius to match the square
 * it is drawn on.
 *
 * `alt` is deliberately empty: every call site sits beside the word "iCTRL",
 * so announcing the mark as well would repeat the brand name to a screen
 * reader.
 */
export function BrandMark({ size = 44 }: BrandMarkProps) {
  return (
    <img
      src="/logo.png"
      alt=""
      width={size}
      height={size}
      // Explicit width/height above reserve the box before the image decodes,
      // so the header does not shift when it arrives.
      style={{ borderRadius: 12, display: "block", flexShrink: 0 }}
    />
  );
}
