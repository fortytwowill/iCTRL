/**
 * Parsers for values that arrive as untyped JSON, query strings or route params.
 * Each returns null (or an empty list) for input it cannot use, so a handler
 * can answer 400 instead of passing garbage to the database.
 */
import { RequestError } from "./route-errors.js";

/** Every quantity column is int4, so anything larger is a caller mistake. */
export const INT4_MAX = 2147483647;

export function toInt(value: unknown, { min }: { min: number }): number | null {
  if (value === null || value === undefined || value === "") return null;
  // Number() coerces arrays and booleans into numbers, so a JSON array like
  // ["5"] would otherwise be accepted as a quantity.
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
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
  if (Number.isNaN(parsed.getTime())) return null;
  // Dates before year 1000 and past year 9999 stringify with leading zeros or
  // a sign, which the client cannot parse back into a date input.
  const year = parsed.getUTCFullYear();
  return year < 1000 || year > 9999 ? null : parsed;
}

export function toTrimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.includes("\u0000")) throw new RequestError("Invalid characters");
  return trimmed;
}

/** The longest text a row may hold, in characters. Nothing on screen comes close. */
export const TEXT_LIMITS = { code: 100, name: 200, description: 2000 } as const;

/** Refuses a body whose `fields` hold more text than allowed; absent and non-text values are the handler's business. */
export function requireTextWithin(body: unknown, fields: Record<string, keyof typeof TEXT_LIMITS>): void {
  if (typeof body !== "object" || body === null) return;
  for (const [field, kind] of Object.entries(fields)) {
    const value: unknown = Reflect.get(body, field);
    const max = TEXT_LIMITS[kind];
    if (typeof value === "string" && value.length > max) {
      throw new RequestError(`${field} must be at most ${max} characters`);
    }
  }
}

/** Express 5 types every route param as string | string[]; ours are single. */
export function toRouteParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
  if (raw.includes("\u0000")) throw new RequestError("Invalid characters");
  return raw;
}

/** A repeated query param arrives as string[]; a single one as string. */
export function toStringList(value: unknown): string[] {
  if (typeof value === "string") return value.trim() === "" ? [] : [value];
  if (Array.isArray(value))
    return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
  return [];
}
