import "dotenv/config";
import { fileURLToPath } from "node:url";
import { and, eq, inArray, sql } from "drizzle-orm";
import { SecretUnreadableError } from "../lib/secret-box.js";
import {
  SECRET_SETTING_KEYS,
  assertSettingReadable,
  sealedSettingValue,
  type SecretSettingKey,
} from "../lib/setting-secrets.js";
import { openOwnerDb } from "./owner.js";
import { settings } from "./schema.js";

/**
 * Seals the provider keys that were saved before SETTINGS_ENCRYPTION_KEY existed.
 * Safe to run again, and while the application is running: a row an administrator
 * changes in between is left alone and picked up by the next run. Seals nothing
 * without a key, or with a key that cannot read what is already sealed.
 * Takes the owner's handle: it works across organisations.
 */
export async function sealStoredSettings(db: ReturnType<typeof openOwnerDb>["db"]) {
  const counts = { sealed: 0, untouched: 0, changedMeanwhile: 0 };
  if (!process.env.SETTINGS_ENCRYPTION_KEY?.trim()) {
    console.warn("SETTINGS_ENCRYPTION_KEY is not set: saved provider keys were not sealed.");
    return counts;
  }
  const rows = await db
    .select({
      id: settings.id,
      organizationId: settings.organizationId,
      // Only these keys: the condition below asks for no others.
      key: sql<SecretSettingKey>`${settings.key}`,
      value: settings.value,
    })
    .from(settings)
    .where(inArray(settings.key, SECRET_SETTING_KEYS));

  try {
    for (const row of rows) assertSettingReadable(row.organizationId, row.key, row.value);
  } catch (error) {
    if (!(error instanceof SecretUnreadableError)) throw error;
    console.warn(
      "SETTINGS_ENCRYPTION_KEY cannot read a key that is already sealed: nothing was sealed. Restore the earlier key.",
    );
    return counts;
  }

  for (const row of rows) {
    const value = sealedSettingValue(row.organizationId, row.key, row.value);
    if (value === null || row.value === null) {
      counts.untouched++;
      continue;
    }
    const updated = await db
      .update(settings)
      .set({ value })
      .where(and(eq(settings.id, row.id), eq(settings.value, row.value)))
      .returning({ id: settings.id });
    if (updated.length === 1) counts.sealed++;
    else counts.changedMeanwhile++;
  }
  console.log(`Sealed ${counts.sealed} saved keys; ${counts.untouched} settings needed nothing.`);
  if (counts.changedMeanwhile > 0) {
    console.warn(`${counts.changedMeanwhile} settings changed while this ran. Run it again.`);
  }
  return counts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const owner = openOwnerDb();
  try {
    if ((await sealStoredSettings(owner.db)).changedMeanwhile > 0) process.exitCode = 1;
  } finally {
    await owner.close();
  }
}
