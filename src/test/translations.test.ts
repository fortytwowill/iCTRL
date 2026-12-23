import { describe, expect, it } from "vitest";
import i18n from "@/i18n";

type Tree = { [key: string]: string | Tree };
const flatten = (tree: Tree, prefix = ""): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(tree).map(([key, value]) =>
      typeof value === "string" ? { [prefix + key]: value } : flatten(value, `${prefix}${key}.`),
    ),
  );
const strings = (language: string) => flatten(i18n.getResourceBundle(language, "translation") as Tree);
const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();
const edges = (text: string) => [/^\s/.test(text), /\s$/.test(text)];
const each = (language: string, check: (text: string, key: string) => void) =>
  Object.entries(strings(language)).forEach(([key, text]) => check(text, key));

describe.each(["fr", "es"])("%s translations", (language) => {
  const en = strings("en");
  const translated = strings(language);

  it("has exactly the English keys", () => {
    expect(Object.keys(translated).sort()).toEqual(Object.keys(en).sort());
  });

  it("keeps each {{placeholder}} and the outer spaces of the English text", () => {
    for (const [key, text] of Object.entries(en)) {
      expect(placeholders(translated[key]), key).toEqual(placeholders(text));
      expect(edges(translated[key]), key).toEqual(edges(text));
    }
  });
});

describe("regional usage", () => {
  it("English uses Canadian spelling", () => {
    each("en", (text, key) => expect(text, key).not.toMatch(/organis|(?:milli|centi|kilo)meter|\bcolor|\bcenter/i));
  });

  it("French uses Canadian terms and no space before ? ! ;", () => {
    each("fr", (text, key) => expect(text, key).not.toMatch(/\s[?!;]|QR codes?|\bSMS\b|\bscan|\bbug\b|\btickets?\b/i));
  });

  it("Spanish is Latin American and opens questions and exclamations", () => {
    each("es", (text, key) => {
      expect(text, key).not.toMatch(/\b(ordenador|m[oó]vil|vosotros|vuestr[oa]|fichero)/i);
      if (text.includes("?")) expect(text, key).toContain("¿");
      if (text.includes("!")) expect(text, key).toContain("¡");
    });
  });
});
