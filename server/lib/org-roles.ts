import { eq, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { ORG_CREATOR_ROLE } from "../../shared/org-roles.js";

/** `normaliseOrgRole`, in SQL. */
export function storedOrgRole(column: PgColumn): SQL<string> {
  return sql<string>`lower(regexp_replace(btrim(${column}), '[[:space:]-]+', '_', 'g'))`;
}

export function isStoredCreatorRole(column: PgColumn): SQL {
  return eq(storedOrgRole(column), ORG_CREATOR_ROLE);
}
