/**
 * Parsers for values that arrive as untyped JSON, query strings or route params.
 * Each returns null (or an empty list) for input it cannot use, so a handler
 * can answer 400 instead of passing garbage to the database.
 */

/** Every quantity column is int4, so anything larger is a caller mistake. */
const INT4_MAX = 2147483647;

export function toInt(value: unknown, { min }: { min: number }): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min) return null;
  // Rejected here rather than at insert time: past int4 the driver raises
  // "integer out of range", which would answer a bad request with a 500.
  if (parsed > INT4_MAX) return null;
  return parsed;
}

export function toDate(value: unknown): Date | null {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function toTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** Express 5 types every route param as string | string[]; ours are single. */
export function toRouteParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/** A repeated query param arrives as string[]; a single one as string. */
export function toStringList(value: unknown): string[] {
  if (typeof value === "string") return value.trim() === "" ? [] : [value];
  if (Array.isArray(value)) return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
  return [];
}
