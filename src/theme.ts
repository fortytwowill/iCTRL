import { Card, Drawer, Menu, Modal, createTheme, rem } from "@mantine/core";
import surfaces from "./components/ui/surfaces.module.css";
import motionClasses from "./components/ui/motion.module.css";

/**
 * Typography: the previous values named Inter and Fira Code, but nothing ever
 * loaded either face, so every surface fell back to the system sans. Outfit
 * and JetBrains Mono are now actually fetched in index.html. The mono family
 * is not decoration here — item codes, SKUs and scanned barcodes are core
 * domain objects and need even character widths to compare by eye.
 */
const FONT_SANS = '"Outfit", system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/**
 * The brand gradient that the dead `gradient-text` class used to carry. Its
 * two stops are the old --primary and --accent values from the deleted
 * src/index.css, kept exactly so headings look as they did before the Mantine
 * migration. Use with <Text variant="gradient" gradient={BRAND_GRADIENT}>.
 */
export const BRAND_GRADIENT = {
  from: "hsl(208, 90%, 52%)",
  to: "hsl(28, 92%, 54%)",
  deg: 105,
};

export const theme = createTheme({
  primaryColor: "blue",
  respectReducedMotion: true,
  activeClassName: motionClasses.press,
  // 8 / 12 / 16 / 24 / 32: Mantine's xs is 10 and lg is 20, which sit off the grid.
  spacing: { xs: rem(8), lg: rem(24) },
  fontFamily: FONT_SANS,
  fontFamilyMonospace: FONT_MONO,
  headings: {
    fontFamily: FONT_SANS,
    fontWeight: "600",
  },
  components: {
    Button: {
      defaultProps: {
        radius: "md",
      },
    },
    // An icon-only close button has no text, and Mantine ships no default
    // aria-label; set it once here instead of on every one of the app's modals.
    Modal: Modal.extend({
      defaultProps: {
        closeButtonProps: { "aria-label": "Close" },
        // Scale and fade, fast at the start and soft at the stop.
        transitionProps: { transition: "pop", duration: 220, timingFunction: "ease-out" },
      },
      // variant="sheet" pins a dialog to the bottom edge on phones; it is for
      // confirmations only, since a keyboard would cover a form.
      classNames: (_theme, props: { variant?: string }) =>
        props.variant === "sheet" ? { inner: surfaces.sheetInner, content: surfaces.sheetContent } : {},
    }),
    // The landing drawer is the only Drawer; it keeps its close button so the
    // open drawer has a named, focusable way out besides Escape.
    Drawer: Drawer.extend({
      defaultProps: { closeButtonProps: { "aria-label": "Close" } },
    }),
    // Every menu hangs off the right edge of its trigger, so the dropdown grows
    // out of that corner: position and transition are one decision.
    Menu: Menu.extend({
      defaultProps: {
        position: "bottom-end",
        transitionProps: { transition: "pop-top-right", duration: 150, timingFunction: "ease-out" },
      },
    }),
    Card: Card.extend({
      defaultProps: {
        radius: "md",
        withBorder: true,
      },
      // variant="glass" is the replacement for the dead `glass-card` class.
      // Keeping it here means the treatment has one definition, themes with
      // the rest of the app, and can be retired in one edit.
      classNames: (_theme, props: { variant?: string }) =>
        props.variant === "glass" ? { root: surfaces.glass } : {},
    }),
    TextInput: {
      defaultProps: {
        radius: "md",
      },
    },
    Select: {
      defaultProps: {
        radius: "md",
      },
    },
  },
});
