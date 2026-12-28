import { DEFAULT_THEME } from "@mantine/core";
import { expect, it } from "vitest";
import { cssVariablesResolver, theme } from "@/theme";

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const shade = (name: string, index: number) => DEFAULT_THEME.colors[name][index];
/** "#5c636a" or "var(--mantine-color-dark-1)" as a hex colour. */
const hex = (value: string) => {
  const token = /--mantine-color-([a-z]+)-(\d)/.exec(value);
  return token ? shade(token[1], Number(token[2])) : value;
};
const { light, dark } = cssVariablesResolver(DEFAULT_THEME);

it("keeps light text at 4.5:1 on white, the grey panels and its own tint", () => {
  for (const [name, value] of Object.entries(light)) {
    const colour = /^--mantine-color-([a-z]+)-(?:text|light-color|outline)$/.exec(name)?.[1];
    const tints = colour ? [shade(colour, 1), shade(colour, 2)] : [];
    for (const surface of ["#ffffff", shade("gray", 0), shade("gray", 1), ...tints])
      expect(ratio(hex(value), surface), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
  }
});

it("keeps dark text at 4.5:1 on the field and card colour", () => {
  for (const [name, value] of Object.entries(dark))
    expect(ratio(hex(value), shade("dark", 6)), name).toBeGreaterThanOrEqual(4.5);
});

it("puts readable text on every filled colour", () => {
  for (const name of ["blue", "red", "green", "teal", "orange", "yellow", "grape", "gray"]) {
    const fill = shade(name, 8);
    const text = luminance(fill) > theme.luminanceThreshold! ? "#000000" : "#ffffff";
    expect(ratio(text, fill), name).toBeGreaterThanOrEqual(4.5);
  }
});
