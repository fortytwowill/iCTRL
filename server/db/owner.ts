import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

/**
 * The database owner, which row-level security does not limit. For migrations and for
 * scripts that work across organisations; the server never opens it.
 */
export function openOwnerDb(url = process.env.MIGRATION_DATABASE_URL) {
  if (!url) throw new Error("MIGRATION_DATABASE_URL is required: the database owner's connection string");
  const client = postgres(url, { max: 1, onnotice: () => {} });
  return { client, db: drizzle(client, { schema }), close: () => client.end() };
}
