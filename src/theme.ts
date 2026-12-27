import { Card, Menu, Modal, createTheme, rem } from "@mantine/core";
import i18n from "@/i18n";
import surfaces from "./components/ui/surfaces.module.css";
import motionClasses from "./components/ui/motion.module.css";

/**
 * Both faces are loaded in index.html. The mono family is not decoration: item
 * codes, SKUs and scanned barcodes need even character widths to compare by eye.
 */
const FONT_SANS = '"Outfit", system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

/** Use with <Text variant="gradient" gradient={BRAND_GRADIENT}>. */
export const BRAND_GRADIENT = {
  from: "hsl(208, 90%, 52%)",
  to: "hsl(28, 92%, 54%)",
  deg: 105,
};

/** Mantine ships no name for its icon-only close button. Read per render, so it follows the language. */
const closeButtonProps = () => ({ "aria-label": i18n.t("common.close") });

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
    Modal: {
      ...Modal.extend({
        // variant="sheet" pins a dialog to the bottom edge on phones; it is for
        // confirmations only, since a keyboard would cover a form.
        classNames: (_theme, props: { variant?: string }) =>
          props.variant === "sheet" ? { inner: surfaces.sheetInner, content: surfaces.sheetContent } : {},
      }),
      defaultProps: () => ({
        closeButtonProps: closeButtonProps(),
        transitionProps: { transition: "pop", duration: 220, timingFunction: "ease-out" },
      }),
    },
    Drawer: { defaultProps: () => ({ closeButtonProps: closeButtonProps() }) },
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
        // Clicking the chosen option again must not empty the field.
        allowDeselect: false,
      },
    },
  },
});
