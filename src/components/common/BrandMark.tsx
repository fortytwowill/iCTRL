import { useState, type CSSProperties } from "react";
import motionClasses from "@/components/ui/motion.module.css";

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

/** One lap of the travelling cell. Must match the 1600ms in motion.module.css. */
const CYCLE_MS = 1600;

/** The four 12x12 cells of the mark's grid, clockwise from top-left. */
const CELLS = [
  { x: 18, y: 18 },
  { x: 34, y: 18 },
  { x: 34, y: 34 },
  { x: 18, y: 34 },
];

type AnimatedBrandMarkProps = {
  /**
   * "loading": the amber cell travels clockwise round the grid.
   * "empty": no cell is filled; the brand's own cell is a pulsing dashed outline.
   */
  state: "loading" | "empty";
  size?: number;
};

/**
 * The same keycap mark as BrandMark, drawn inline so its cells can move. The
 * geometry and colours are copied from public/favicon.svg, the mark's vector
 * twin: change both together.
 */
export function AnimatedBrandMark({ state, size = 72 }: AnimatedBrandMarkProps) {
  // A negative offset into the lap, read from the wall clock once per mount.
  // Loading screens replace each other on a cold visit (Suspense fallback, then
  // the session wait); with this every instance shows the same frame instead
  // of restarting the lap.
  const [phase] = useState(() => -(Date.now() % CYCLE_MS));

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      style={{ display: "block", flexShrink: 0, "--brand-phase": `${phase}ms` } as CSSProperties}
    >
      <rect width="64" height="64" rx="12" fill="#0E1116" />
      <rect x="8" y="8" width="48" height="48" rx="11" fill="#2B3A67" />
      <rect x="14" y="14" width="36" height="36" rx="7" fill="#F5F7FA" />
      <rect x="30" y="18" width="4" height="28" fill="#2B3A67" />
      <rect x="18" y="30" width="28" height="4" fill="#2B3A67" />
      {state === "loading" ? (
        <g className={motionClasses.brandCells}>
          {CELLS.map((cell) => (
            <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width="12" height="12" rx="3" fill="#E8A33D" />
          ))}
        </g>
      ) : (
        <rect
          className={motionClasses.statusPulse}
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
