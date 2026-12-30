/**
 * drizzle-orm wraps every driver error in DrizzleQueryError and keeps the postgres-js error on
 * `cause`; an unwrapped one, thrown outside drizzle's session, is read too.
 */
function postgresError(error: unknown) {
  const cause = (error as { cause?: unknown } | null | undefined)?.cause ?? error;
  return cause as { code?: unknown; constraint_name?: unknown } | null | undefined;
}

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

export function violatedConstraint(error: unknown): string | undefined {
  const pg = postgresError(error);
  if (pg?.code !== UNIQUE_VIOLATION && pg?.code !== FOREIGN_KEY_VIOLATION) return undefined;
  return typeof pg.constraint_name === "string" ? pg.constraint_name : undefined;
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  return postgresError(error)?.code === UNIQUE_VIOLATION && violatedConstraint(error) === constraint;
}
