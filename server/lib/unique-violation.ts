/**
 * True when `error` is Postgres unique_violation (SQLSTATE 23505) on the index
 * named `constraint`.
 *
 * drizzle-orm 0.45 wraps every driver error in DrizzleQueryError and keeps the
 * postgres-js error on `cause` (node_modules/drizzle-orm/pg-core/session.js);
 * the unwrapped shape is accepted too, so a driver error thrown outside
 * drizzle's session still matches.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const cause = (error as { cause?: unknown } | null | undefined)?.cause ?? error;
  const pg = cause as { code?: unknown; constraint_name?: unknown } | null | undefined;
  return pg?.code === "23505" && pg?.constraint_name === constraint;
}
