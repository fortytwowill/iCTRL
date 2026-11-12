import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";

export function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  // Narrowed above to a non-null, non-array object; JSON.parse only yields string keys.
  return value as Record<string, unknown>;
}

/** The stored JSON object under `key`, or `{}` when the row is missing or unreadable. */
export async function readSettingObject(
  organizationId: string,
  key: string,
): Promise<Record<string, unknown>> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(and(eq(settings.organizationId, organizationId), eq(settings.key, key)))
    .limit(1);
  if (!row?.value) return {};
  try {
    return asRecord(JSON.parse(row.value));
  } catch {
    return {};
  }
}
