/**
 * The iCTRL mark as inline SVG: a stock crate with a check on its front, on the navy tile it
 * shares with Waycheck and SafeOps.
 *
 * Source of truth: this file. The shapes are drawn on a 512 x 512 grid. The crate is an
 * isometric box: a hexagon of radius 168 about the tile centre plus its two lid edges, drawn as
 * a 30-wide line. The check is the outline of a 42-wide round-capped line through (193,310),
 * (241,358) and (329,270). It is kept as a shape, not a stroke, so the empty state can dash it.
 *
 * The picture files are renders of this component, not separate drawings: public/favicon.svg,
 * public/favicon.png, public/apple-touch-icon.png, the README logo and the social preview
 * banner under .github/assets/. After any shape or colour change here, run
 * `bun scripts/generate-brand-assets.mjs` and bump the `?v=` on the icon links in index.html.
 */
export const BRAND_NAVY = "#011034";
export const BRAND_ORANGE = "#FE9703";
const WHITE = "#FFFFFF";

const CRATE = "M256 88L401.5 172V340L256 424L110.5 340V172Z";
const LID = "M110.5 172L256 256L401.5 172";
const CHECK =
  "M207.8 295.2L241 328.3L314.2 255.2A21 21 0 0 1 343.8 284.8L255.8 372.8A21 21 0 0 1 226.2 372.8L178.2 324.8A21 21 0 0 1 207.8 295.2Z";

function Mark({ size, checked }: { size: number; checked: boolean }) {
  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      // Hidden from assistive technology on purpose: every call site sits beside the word
      // "iCTRL" or a message of its own, so naming the mark as well would say it twice.
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0 }}
    >
      <rect width="512" height="512" rx="115.5" fill={BRAND_NAVY} />
      <path d={CRATE} fill="none" stroke={WHITE} strokeWidth={30} strokeLinejoin="round" />
      <path
        d={LID}
        fill="none"
        stroke={WHITE}
        strokeWidth={30}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {checked ? (
        <path d={CHECK} fill={BRAND_ORANGE} />
      ) : (
        <path
          d={CHECK}
          fill="none"
          stroke={BRAND_ORANGE}
          strokeWidth={10}
          strokeDasharray="26 16"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

type BrandMarkProps = {
  /** Rendered edge length in px. The mark is vector, so any size stays sharp. */
  size?: number;
};

/** The full iCTRL mark. */
export function BrandMark({ size = 44 }: BrandMarkProps) {
  return <Mark size={size} checked />;
}

type BrandStateMarkProps = {
  /** "loading" shows the full mark; "empty" leaves the check as a dashed outline. */
  state: "loading" | "empty";
  size?: number;
};

/** The iCTRL mark for its two static states: a wait, and a list or page with nothing in it. */
export function BrandStateMark({ state, size = 72 }: BrandStateMarkProps) {
  return <Mark size={size} checked={state === "loading"} />;
}
