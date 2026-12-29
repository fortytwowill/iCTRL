import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { accountDb, db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import { describeError } from "../../shared/error-reporting-rules.js";
import { asLanguage, type Language } from "../../shared/languages.js";
import { isStoredCreatorRole } from "./org-roles.js";

/** A failed lookup costs the translation, never the email or alert being sent. */
function unreadable(error: unknown): [] {
  console.error("Failed to read the saved language", describeError(error));
  return [];
}

// Matched as invitations.ts does: a stored address is not guaranteed to be lower case.
const hasAddress = (emails: string[]) =>
  inArray(
    sql`lower(${user.email})`,
    emails.map((e) => e.toLowerCase()),
  );

/** For mail about the account itself. Mail an organisation sends uses `memberLanguages`. */
export async function accountLanguage(email: string): Promise<Language | null> {
  const [row]: { language: string | null }[] = await accountDb
    .select({ language: user.language })
    .from(user)
    .where(hasAddress([email]))
    .limit(1)
    .catch(unreadable);
  return asLanguage(row?.language);
}

/**
 * The saved language of each address that belongs to a member of the organisation, keyed
 * by lower-cased address. Members only: an organisation with its own mail provider can
 * read what it sends, and must not learn from it who else has an account.
 */
export async function memberLanguages(organizationId: string, emails: string[]): Promise<Map<string, Language>> {
  const found = new Map<string, Language>();
  if (emails.length === 0) return found;
  const rows: { email: string; language: string | null }[] = await db
    .select({ email: user.email, language: user.language })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), hasAddress(emails)))
    .catch(unreadable);
  for (const row of rows) {
    const language = asLanguage(row.language);
    if (language) found.set(row.email.toLowerCase(), language);
  }
  return found;
}

/** For addresses without an account: the language of the earliest master admin who has one saved. */
export async function organizationLanguage(organizationId: string): Promise<Language> {
  const [row]: { language: string | null }[] = await db
    .select({ language: user.language })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), isStoredCreatorRole(member.role), isNotNull(user.language)))
    .orderBy(asc(member.createdAt))
    .limit(1)
    .catch(unreadable);
  return asLanguage(row?.language) ?? "en";
}
