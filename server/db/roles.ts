/**
 * Database roles. Group roles cannot log in: they hold the table privileges and are what the
 * policies name. The runtime login holds none and may only switch to them.
 * Imports nothing from the application, so tests and command-line scripts can load it.
 */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import postgres from "postgres";

export const GROUP_ROLES = ["ictrl_org", "ictrl_account"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

/** What PostgreSQL stores for a password. Sending it keeps the cleartext out of the statement log. */
export function scramVerifier(password: string): string {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, "sha256");
  const hmac = (text: string) => createHmac("sha256", salted).update(text).digest();
  const storedKey = createHash("sha256").update(hmac("Client Key")).digest("base64");
  return `SCRAM-SHA-256$4096:${salt.toString("base64")}$${storedKey}:${hmac("Server Key").toString("base64")}`;
}

// Roles belong to the whole cluster, so another database may create one at the same moment.
const createRole = (name: string, attributes: string) => `DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${name}') THEN CREATE ROLE "${name}" ${attributes}; END IF;
EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`;

export async function ensureGroupRoles(owner: postgres.Sql | postgres.TransactionSql): Promise<void> {
  for (const role of GROUP_ROLES) await owner.unsafe(createRole(role, "NOLOGIN"));
}

export async function provisionLogin(
  owner: postgres.Sql,
  loginUrl: string,
  groups: readonly string[],
): Promise<void> {
  const url = new URL(loginUrl);
  const name = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new Error("DATABASE_URL needs a plain lower-case user name");
  if (!password) throw new Error("DATABASE_URL needs a password");

  const [current] = await owner<{ user: string; database: string; superuser: boolean }[]>`
    select current_user as user, current_database() as database,
      exists (select 1 from pg_roles where rolname = ${name} and rolsuper) as superuser`;
  if (name === current!.user || current!.superuser) {
    throw new Error(
      "DATABASE_URL names the owner or a superuser. Set MIGRATION_DATABASE_URL to the owner and DATABASE_URL to a separate login.",
    );
  }

  await owner.unsafe(createRole(name, "NOINHERIT"));
  await owner.unsafe(
    `ALTER ROLE "${name}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${scramVerifier(password)}'`,
  );
  await owner.unsafe(`GRANT ${groups.join(", ")} TO "${name}" WITH INHERIT FALSE, SET TRUE`);
  // Any deployment's login can use the cluster-wide group roles, and PostgreSQL lets every
  // login connect to every database by default, so only this one may connect to this database.
  await owner`revoke connect on database ${owner(current!.database)} from public`;
  await owner`grant connect on database ${owner(current!.database)} to ${owner(name)}`;

  const login = postgres(loginUrl, { max: 1 });
  try {
    const [seen] = await login<{ database: string }[]>`select current_database() as database`;
    if (seen!.database !== current!.database) {
      throw new Error("DATABASE_URL and MIGRATION_DATABASE_URL name different databases");
    }
  } finally {
    await login.end();
  }
}

export async function assertRuntimeRole(client: postgres.Sql): Promise<void> {
  const [role] = await client<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
    select rolsuper, rolbypassrls from pg_roles where rolname = current_user`;
  if (role!.rolsuper || role!.rolbypassrls) {
    throw new Error(
      "DATABASE_URL is a superuser or bypasses row-level security, so organisations would not be isolated. " +
        "Set MIGRATION_DATABASE_URL to the database owner, DATABASE_URL to a separate login, and run `bun run db:migrate`.",
    );
  }
}
