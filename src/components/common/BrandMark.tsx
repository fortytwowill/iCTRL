/**
 * The iCTRL mark as inline SVG: a spreadsheet with one cell selected, on the navy tile it shares
 * with Waycheck, SafeOps and WrenchIO.
 *
 * Source of truth: this file. The shapes are drawn on a 512 x 512 grid. The sheet is a rounded
 * rectangle, 352 x 276 about the tile centre. Its top 84 is the header row. Below it, two rows
 * of three cells are cut out of it, each cell 80 x 68 and 28 from the next. The selected cell is
 * the last one. While that cell is filled the sheet has no hole under it, so no dark hairline
 * shows where orange meets white.
 *
 * The picture files are renders of this component, not separate drawings: public/favicon.svg,
 * public/favicon.png, public/apple-touch-icon.png, the README logo and the social preview
 * banner under .github/assets/. After any shape or colour change here, run
 * `bun scripts/generate-brand-assets.mjs` and bump the `?v=` on the icon links in index.html.
 */
export const BRAND_NAVY = "#011034";
export const BRAND_ORANGE = "#FE9703";
const WHITE = "#FFFFFF";

// The sheet and its five plain cells: the header row is the part with no holes.
const SHEET =
  "M128 118H384A48 48 0 0 1 432 166V346A48 48 0 0 1 384 394H128A48 48 0 0 1 80 346V166A48 48 0 0 1 128 118Z" +
  "M108 202H188V270H108ZM216 202H296V270H216ZM324 202H404V270H324Z" +
  "M108 298H188V366H128A20 20 0 0 1 108 346ZM216 298H296V366H216Z";
const CELL = "M324 298H404V346A20 20 0 0 1 384 366H324Z";
// A pair of square brackets inside the selected cell, 13 from its edge: the cell with nothing in it.
const BRACKETS = "M352 311H337V353H352M376 311H391V353H376";

function Mark({ size, selected }: { size: number; selected: boolean }) {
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
      <path d={selected ? SHEET : SHEET + CELL} fill={WHITE} fillRule="evenodd" />
      {selected ? (
        <path d={CELL} fill={BRAND_ORANGE} />
      ) : (
        <path
          d={BRACKETS}
          fill="none"
          stroke={BRAND_ORANGE}
          strokeWidth={10}
          strokeLinecap="round"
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
  return <Mark size={size} selected />;
}

type BrandStateMarkProps = {
  /** "loading" shows the full mark; "empty" leaves a pair of brackets where the selected cell was. */
  state: "loading" | "empty";
  size?: number;
};

/** The iCTRL mark for its two static states: a wait, and a list or page with nothing in it. */
export function BrandStateMark({ state, size = 72 }: BrandStateMarkProps) {
  return <Mark size={size} selected={state === "loading"} />;
}
