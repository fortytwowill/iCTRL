/**
 * The migrate command: migrations, then row-level security, sealing of saved provider keys,
 * and the runtime login.
 * `--roles-only` creates the roles alone, for before a dump is restored into a new
 * cluster: a dump carries policies and grants but no roles.
 */
import "dotenv/config";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { openOwnerDb } from "./owner.js";
import { applyRls } from "./rls.js";
import { sealStoredSettings } from "./seal-settings.js";
import { GROUP_ROLES, ensureGroupRoles, provisionLogin } from "./roles.js";

export async function runMigrate({ rolesOnly = false } = {}): Promise<void> {
  const loginUrl = process.env.DATABASE_URL;
  if (!loginUrl) throw new Error("DATABASE_URL environment variable is required");
  const owner = openOwnerDb();
  try {
    if (rolesOnly) {
      await ensureGroupRoles(owner.client);
    } else {
      await migrate(owner.db, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
      await applyRls(owner.client);
      await sealStoredSettings(owner.db);
    }
    await provisionLogin(owner.client, loginUrl, GROUP_ROLES);
  } finally {
    await owner.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrate({ rolesOnly: process.argv.includes("--roles-only") });
  console.log("Database ready.");
}
