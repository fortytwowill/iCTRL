import { Card, Checkbox, Input, Menu, Modal, createTheme, rem, type CSSVariablesResolver } from "@mantine/core";
import i18n from "@/i18n";
import surfaces from "./components/ui/surfaces.module.css";
import motionClasses from "./components/ui/motion.module.css";

/**
 * Both faces are bundled with the app (fontsource). The mono family is not decoration: item
 * codes, SKUs and scanned barcodes need even character widths to compare by eye.
 */
const FONT_SANS = '"Outfit Variable", "Outfit", system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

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
  // Filled buttons use shade 8 (#1971c2): white text on it measures 5.02:1.
  primaryShade: 8,
  // Black or white text per fill, chosen by luminance; see cssVariablesResolver.
  autoContrast: true,
  luminanceThreshold: 0.2,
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
    Notification: { defaultProps: () => ({ closeButtonProps: closeButtonProps() }) },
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
    // Every Mantine field is built on Input, so one entry covers text, select, number and date fields.
    Input: Input.extend({ classNames: { input: surfaces.fieldEdge } }),
    Checkbox: Checkbox.extend({ classNames: { input: surfaces.checkEdge } }),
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

/**
 * Coloured words Mantine ships below 4.5:1. Each value holds 4.5:1 on white, on the
 * grey panels and on the colour's own light tint (badges, alerts, light buttons).
 */
const READABLE = {
  red: "#af2525",
  orange: "#ab390c",
  yellow: "#9f5200",
  green: "#237133",
  teal: "#077050",
  blue: "#165a9a",
};

/**
 * Measured contrast: #5c636a is 6.09:1 on white and 4.67:1 at worst on a tint;
 * dark grey text #b8b8b8 is 6.85:1 on #2e2e2e; dark placeholder #969696 is 4.59:1
 * on #2e2e2e; dark error #ff6b6b is 4.89:1 on #2e2e2e.
 */
export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    "--mantine-color-dimmed": "#5c636a",
    "--mantine-color-placeholder": "#5c636a",
    "--mantine-color-error": READABLE.red,
    ...Object.fromEntries(
      Object.entries(READABLE).flatMap(([name, hex]) => [
        [`--mantine-color-${name}-text`, hex],
        [`--mantine-color-${name}-light-color`, hex],
        [`--mantine-color-${name}-outline`, hex],
      ]),
    ),
  },
  dark: {
    "--mantine-color-dimmed": "var(--mantine-color-dark-1)",
    "--mantine-color-placeholder": "#969696",
    "--mantine-color-error": "var(--mantine-color-red-5)",
  },
});
