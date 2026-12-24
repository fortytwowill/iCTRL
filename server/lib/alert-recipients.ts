import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import type { EmailConfig } from "./email.js";
import { stringList } from "./recipients.js";

/**
 * The saved alert addresses that get email. With its own provider key an organisation
 * chooses them freely. Without one the mail leaves in the deployment's name, so only
 * the organisation's members get it; removing a member stops their alerts too.
 */
export async function alertEmailRecipients(organizationId: string, email: EmailConfig | null): Promise<string[]> {
  const saved = email?.enabled === true ? stringList(email.alertRecipients) : [];
  if (saved.length === 0 || email?.resendApiKey?.trim()) return saved;

  const address = sql<string>`lower(${user.email})`;
  const rows = await db
    .select({ email: address })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(member.organizationId, organizationId),
        inArray(
          address,
          saved.map((entry) => entry.toLowerCase()),
        ),
      ),
    );
  const members = new Set(rows.map((row) => row.email));
  return saved.filter((entry) => members.has(entry.toLowerCase()));
}
