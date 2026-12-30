import { asc, eq } from "drizzle-orm";
import { accountDb } from "../db/index.js";
import { member } from "../db/schema.js";
import { describeError } from "../../shared/error-reporting-rules.js";

/**
 * The organisation a new session starts in.
 *
 * Better Auth sets `activeOrganizationId` to null on every sign-in and leaves
 * the choice to the application, and the application never made it: only
 * creating an organisation and accepting an invitation ever set the field. So a
 * member who signed in with a password or a magic link got a valid session with
 * no active organisation, and `requireOrg` answered 403 to every org-scoped
 * route beneath a header that rendered fine. See initial-organization.test.ts.
 *
 * Ordered by `createdAt` so a user in several organisations lands in the same
 * one on every sign-in rather than wherever the planner happened to look first.
 * Switching organisation afterwards is the organization plugin's own
 * `setActiveOrganization`; this only picks the starting point.
 */
export async function resolveInitialOrganizationId(userId: string): Promise<string | null> {
  try {
    const [row] = await accountDb
      .select({ organizationId: member.organizationId })
      .from(member)
      .where(eq(member.userId, userId))
      .orderBy(asc(member.createdAt))
      .limit(1);

    return row?.organizationId ?? null;
  } catch (error) {
    // Deliberately not rethrown: this runs inside session creation, and a
    // failed membership lookup must not turn a correct sign-in into an error.
    // The session is created without an active organisation, exactly as every
    // session was before this hook existed.
    console.error("Could not resolve the initial active organization:", describeError(error));
    return null;
  }
}
