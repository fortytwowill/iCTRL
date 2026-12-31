/**
 * Row-level security as code, applied after every migration run.
 *
 * A table without a rule keeps row-level security on with no policy and no grant, so
 * nobody but the owner can read it. FORCE is not used: the owner must stay exempt, or data
 * migrations and owner scripts would silently change no rows.
 */
import type postgres from "postgres";
import { GROUP_ROLES, ensureGroupRoles, type GroupRole } from "./roles.js";

interface Policy {
  name: string;
  role: GroupRole;
  command: "ALL" | "SELECT";
  using: string;
  /** Columns the policy reads, as `column` of its own table or `table.column`. */
  columns: string[];
}

const orgIsolation: Policy = {
  name: "org_isolation",
  role: "ictrl_org",
  command: "ALL",
  using: "organization_id = app.org_id()",
  columns: ["organization_id"],
};

/** The ledger's change history: written by the trigger alone, so nobody can rewrite it. */
const orgHistoryRead: Policy = {
  name: "org_history_read",
  role: "ictrl_org",
  command: "SELECT",
  using: "organization_id = app.org_id()",
  columns: ["organization_id"],
};

/** Identity tables: sign-in, joining and switching organisations work across them. */
const accountAccess: Policy = {
  name: "account_access",
  role: "ictrl_account",
  command: "ALL",
  using: "true",
  columns: [],
};

/** The people of the active organisation: its members and whoever wrote its log. */
const orgPeople: Policy = {
  name: "org_people",
  role: "ictrl_org",
  command: "SELECT",
  // The inner reads are filtered to the active organisation by their own policies.
  using:
    'EXISTS (SELECT 1 FROM member m WHERE m.user_id = "user".id) OR EXISTS (SELECT 1 FROM transaction_logs l WHERE l.user_id = "user".id)',
  columns: ["id", "member.user_id", "transaction_logs.user_id"],
};

export const RULES: Record<string, Policy[]> = {
  vendors: [orgIsolation],
  categories: [orgIsolation],
  locations: [orgIsolation],
  projects: [orgIsolation],
  items: [orgIsolation],
  transaction_logs: [orgIsolation],
  transaction_log_history: [orgHistoryRead],
  settings: [orgIsolation],
  member: [orgIsolation, accountAccess],
  former_members: [orgIsolation],
  invitation: [orgIsolation, accountAccess],
  user: [orgPeople, accountAccess],
  session: [accountAccess],
  account: [accountAccess],
  verification: [accountAccess],
  organization: [accountAccess],
  bug_reports: [accountAccess],
  ai_conversations: [orgIsolation],
  ai_messages: [orgIsolation],
  ai_conversation_shares: [orgIsolation],
  ai_usage_monthly: [orgIsolation],
};

export function rlsStatements(): string[] {
  return Object.entries(RULES).flatMap(([table, policies]) =>
    policies.flatMap(({ name, role, command, using }) => [
      `CREATE POLICY ${name} ON public."${table}" FOR ${command} TO ${role} USING (${using})` +
        (command === "ALL" ? ` WITH CHECK (${using})` : ""),
      `GRANT ${command === "ALL" ? "SELECT, INSERT, UPDATE, DELETE" : command} ON public."${table}" TO ${role}`,
    ]),
  );
}

/** Safe to run any number of times. */
export async function applyRls(owner: postgres.Sql): Promise<void> {
  const roles = GROUP_ROLES.join(", ");
  await owner.begin(async (tx) => {
    await ensureGroupRoles(tx);
    for (const statement of [
      "CREATE SCHEMA IF NOT EXISTS app",
      `CREATE OR REPLACE FUNCTION app.org_id() RETURNS text LANGUAGE sql STABLE PARALLEL SAFE
         AS $$ SELECT nullif(current_setting('app.org_id', true), '') $$`,
      "REVOKE CREATE ON SCHEMA public FROM PUBLIC",
      // A SECURITY DEFINER function runs as the owner. With the default PUBLIC execute, any role
      // could attach the history trigger to its own temp table and forge another organisation's rows.
      "REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC",
      `GRANT USAGE ON SCHEMA app TO ${roles}`,
      `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${roles}`,
      `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${roles}`,
    ]) {
      await tx.unsafe(statement);
    }

    const tables = (
      await tx<{ tablename: string }[]>`select tablename from pg_tables where schemaname = 'public'`
    ).map((row) => row.tablename);
    const missing = Object.keys(RULES).filter((table) => !tables.includes(table));
    if (missing.length) throw new Error(`Policy rules name missing tables: ${missing.join(", ")}`);

    for (const table of tables) await tx`alter table public.${tx(table)} enable row level security`;
    const policies = await tx<{ tablename: string; policyname: string }[]>`
      select tablename, policyname from pg_policies where schemaname = 'public'`;
    for (const { tablename, policyname } of policies) {
      await tx`drop policy ${tx(policyname)} on public.${tx(tablename)}`;
    }

    for (const statement of rlsStatements()) await tx.unsafe(statement);
    await tx.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roles}`);

    const unlisted = tables.filter((table) => !(table in RULES));
    if (unlisted.length) console.warn(`No row-level security rule, so no access: ${unlisted.join(", ")}`);
  });
}
