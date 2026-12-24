import "dotenv/config";
import { and, eq, inArray } from "drizzle-orm";
import { SECRET_SETTING_KEYS, sealedSettingValue } from "../lib/secret-box.js";
import { openOwnerDb } from "./owner.js";
import { settings } from "./schema.js";

/**
 * Seals the provider keys that were saved before SETTINGS_ENCRYPTION_KEY existed.
 * Prints counts only. Safe to run again, and while the application is running: a row
 * an administrator changes in between is left alone and picked up by the next run.
 * Runs as the database owner: it works across organisations.
 */
const { db } = openOwnerDb();
const rows = await db
  .select({ id: settings.id, organizationId: settings.organizationId, key: settings.key, value: settings.value })
  .from(settings)
  .where(inArray(settings.key, SECRET_SETTING_KEYS));

let sealed = 0;
let changedMeanwhile = 0;
for (const row of rows) {
  const value = sealedSettingValue(row.organizationId, row.key, row.value);
  if (value === null || row.value === null) continue;
  const updated = await db
    .update(settings)
    .set({ value })
    .where(and(eq(settings.id, row.id), eq(settings.value, row.value)))
    .returning({ id: settings.id });
  if (updated.length === 1) sealed++;
  else changedMeanwhile++;
}

console.log(`Sealed ${sealed} saved keys; ${rows.length - sealed - changedMeanwhile} settings needed nothing.`);
if (changedMeanwhile > 0) {
  console.error(`${changedMeanwhile} settings changed while this ran. Run it again.`);
  process.exit(1);
}
process.exit(0);
