import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { settings } from "../db/schema.js";
import type { SettingKey } from "./setting-secrets.js";

export function asRecord(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return {};
  // Narrowed above to a non-null, non-array object; JSON.parse only yields string keys.
  return value as Record<string, unknown>;
}

export async function readSettingObject(
  organizationId: string,
  key: SettingKey,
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

export async function writeSetting(organizationId: string, key: SettingKey, value: unknown): Promise<void> {
  const encoded = JSON.stringify(value ?? null);
  await db
    .insert(settings)
    .values({ id: randomUUID(), organizationId, key, value: encoded })
    .onConflictDoUpdate({
      target: [settings.organizationId, settings.key],
      set: { value: encoded, updatedAt: new Date() },
    });
}
