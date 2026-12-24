import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import { asLanguage, type Language } from "./messages.js";

/** A failed lookup costs the translation, never the email or alert being sent. */
function unreadable(error: unknown): [] {
  console.error("Failed to read the saved language", error);
  return [];
}

/** The saved language of each address that has an account with one, keyed by lower-cased address. */
export async function accountLanguages(emails: string[]): Promise<Map<string, Language>> {
  const found = new Map<string, Language>();
  if (emails.length === 0) return found;
  const rows = await db
    .select({ email: user.email, language: user.language })
    .from(user)
    // Matched as invitations.ts does: a stored address is not guaranteed to be lower case.
    .where(
      inArray(
        sql`lower(${user.email})`,
        emails.map((e) => e.toLowerCase()),
      ),
    )
    .catch(unreadable);
  for (const row of rows) {
    const language = asLanguage(row.language);
    if (language) found.set(row.email.toLowerCase(), language);
  }
  return found;
}

export async function accountLanguage(email: string): Promise<Language | null> {
  return (await accountLanguages([email])).get(email.toLowerCase()) ?? null;
}

/** For addresses without an account: the language of the earliest master admin who has one saved. */
export async function organizationLanguage(organizationId: string): Promise<Language> {
  const [row]: { language: string | null }[] = await db
    .select({ language: user.language })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organizationId), eq(member.role, "master_admin"), isNotNull(user.language)))
    .orderBy(asc(member.createdAt))
    .limit(1)
    .catch(unreadable);
  return asLanguage(row?.language) ?? "en";
}
