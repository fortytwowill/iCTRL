export const LANGUAGES = ["en", "fr", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

/** "fr", "fr-CA" or a whole Accept-Language header; null when it is none of ours. */
export function asLanguage(value: unknown): Language | null {
  if (typeof value !== "string") return null;
  const primary = value.trim().slice(0, 2).toLowerCase();
  return LANGUAGES.find((l) => l === primary) ?? null;
}
