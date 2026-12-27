import postgres from "postgres";
import { assertRuntimeRole as assertRuntimeRoleOf } from "./roles.js";
import * as schema from "./schema.js";
import { currentOrg } from "./scope.js";
import { scopedDb } from "./scoped.js";

// No credential fallback: a default connection string in source control is a
// committed secret, and silently connecting to it hides misconfiguration.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL environment variable is required");
}

const client = postgres(connectionString);

/** The rows of the request's organisation. Outside one, every statement is refused. */
export const db = scopedDb(client, schema, () => {
  const org = currentOrg();
  return org ? { role: "ictrl_org", ...org } : undefined;
});

/** The identity tables, across organisations: sign-in, membership, invitations, bug reports. */
export const accountDb = scopedDb(client, schema, () => ({ role: "ictrl_account" }));

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const assertRuntimeRole = () => assertRuntimeRoleOf(client);

export const closeDb = () => client.end();
