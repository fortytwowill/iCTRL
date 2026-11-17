type BrandMarkProps = {
  /** Rendered edge length in px. The source is 512px square, so any value up to that stays sharp. */
  size?: number;
};

/**
 * The iCTRL keycap mark, as shipped in public/logo.webp (lossless).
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
      src="/logo.webp"
      alt=""
      width={size}
      height={size}
      // Explicit width/height above reserve the box before the image decodes,
      // so the header does not shift when it arrives.
      style={{ borderRadius: 12, display: "block", flexShrink: 0 }}
    />
  );
}

type BrandStateMarkProps = {
  /** "loading" keeps the brand's amber cell visible; "empty" uses its outline. */
  state: "loading" | "empty";
  size?: number;
};

/** The iCTRL keycap mark, drawn inline for its two static states. */
export function BrandStateMark({ state, size = 72 }: BrandStateMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <rect width="64" height="64" rx="12" fill="#0E1116" />
      <rect x="8" y="8" width="48" height="48" rx="11" fill="#2B3A67" />
      <rect x="14" y="14" width="36" height="36" rx="7" fill="#F5F7FA" />
      <rect x="30" y="18" width="4" height="28" fill="#2B3A67" />
      <rect x="18" y="30" width="28" height="4" fill="#2B3A67" />
      {state === "loading" ? (
        <rect x="34" y="34" width="12" height="12" rx="3" fill="#E8A33D" />
      ) : (
        <rect
          x="34.75"
          y="34.75"
          width="10.5"
          height="10.5"
          rx="2.5"
          fill="none"
          stroke="#E8A33D"
          strokeWidth="1.5"
          strokeDasharray="3 2"
        />
      )}
    </svg>
  );
}
