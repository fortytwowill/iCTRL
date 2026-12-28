import { and, desc, eq, lte, sql } from "drizzle-orm";
import { accountDb, db, type Tx } from "../db/index.js";
import { invitation, member, organization, user } from "../db/schema.js";
import { isAssignableOrgRole, isOrgAdminRole, type OrgRole } from "../../shared/org-roles.js";
import { isUniqueViolation } from "./unique-violation.js";

export const INVITATION_TTL_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The client reads these names verbatim off the JSON. */
const INVITATION_FIELDS = {
  id: invitation.id,
  email: invitation.email,
  role: invitation.role,
  status: invitation.status,
  expires_at: invitation.expiresAt,
  created_at: invitation.createdAt,
};

const isPending = () => eq(invitation.status, "pending");

const pendingById = (id: string) => and(eq(invitation.id, id), isPending());

export function listPendingInvitations(organizationId: string) {
  return db
    .select(INVITATION_FIELDS)
    .from(invitation)
    .where(and(eq(invitation.organizationId, organizationId), isPending()))
    .orderBy(desc(invitation.createdAt))
    .limit(1000);
}

/**
 * The one pending invitation for a lower-cased address, live or expired: an expired one
 * still holds the address's slot in `invitation_org_pending_email_uidx`.
 */
export async function findPendingInvitation(organizationId: string, email: string) {
  const [row] = await db
    .select(INVITATION_FIELDS)
    .from(invitation)
    .where(
      and(eq(invitation.organizationId, organizationId), sql`lower(${invitation.email}) = ${email}`, isPending()),
    )
    .limit(1);
  return row;
}

/**
 * Issues an invitation, renewing `expiredId` when the address has an expired one.
 * Undefined when another request issued one for the address first.
 */
export async function issueInvitation(
  { organizationId, ...invited }: { organizationId: string; inviterId: string; email: string; role: OrgRole },
  expiredId: string | undefined,
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * MS_PER_DAY);

  if (expiredId) {
    const [renewed] = await db
      .update(invitation)
      .set({ ...invited, expiresAt, createdAt: now })
      .where(
        and(
          pendingById(expiredId),
          eq(invitation.organizationId, organizationId),
          // Still expired: a concurrent request may have renewed it with another role.
          lte(invitation.expiresAt, now),
        ),
      )
      .returning(INVITATION_FIELDS);
    return renewed;
  }

  try {
    const [created] = await db
      .insert(invitation)
      .values({ id: crypto.randomUUID(), organizationId, ...invited, status: "pending", expiresAt })
      .returning(INVITATION_FIELDS);
    return created;
  } catch (error) {
    if (isUniqueViolation(error, "invitation_org_pending_email_uidx")) return undefined;
    throw error;
  }
}

export async function cancelInvitation(organizationId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(invitation)
    .where(and(pendingById(id), eq(invitation.organizationId, organizationId)))
    .returning({ id: invitation.id });
  return deleted.length > 0;
}

/** A member's own invitation is spent, so one still addressed to them would let them back in after removal. */
export async function cancelInvitationsTo(tx: Tx, organizationId: string, email: string): Promise<void> {
  await tx
    .delete(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        sql`lower(${invitation.email}) = ${email.toLowerCase()}`,
        isPending(),
      ),
    );
}

/** What someone invited lapses with the standing they invited from. */
export async function cancelInvitationsFrom(tx: Tx, organizationId: string, inviterId: string): Promise<void> {
  await tx
    .delete(invitation)
    .where(
      and(eq(invitation.organizationId, organizationId), eq(invitation.inviterId, inviterId), isPending()),
    );
}

type Refusal = { status: 403 | 404 | 410; error: string };

const GONE: Refusal = { status: 404, error: "Invitation not found or already processed" };
const STALE: Refusal = {
  status: 403,
  error: "This invitation is no longer valid; ask an administrator for a new one",
};

/**
 * The pending invitation this caller may act on, or why not. Showing and accepting share
 * it, so a page never offers an invitation that cannot be accepted, nor names an
 * organisation to somebody who was not invited.
 */
async function invitationFor(callerEmail: string, invitationId: string) {
  const [invite] = await accountDb.select().from(invitation).where(pendingById(invitationId)).limit(1);
  if (!invite) return GONE;

  // The id is not a bearer token: an invitation is addressed to exactly one person.
  if (invite.email.trim().toLowerCase() !== callerEmail.trim().toLowerCase()) {
    return { status: 403, error: "This invitation was issued to a different account" } satisfies Refusal;
  }
  if (invite.expiresAt < new Date()) {
    return { status: 410, error: "This invitation has expired" } satisfies Refusal;
  }

  // The role goes straight to `member.role`, and this application is not the only possible
  // writer of the row: Better Auth's own endpoint would accept `owner`. Left pending, so an
  // administrator can still inspect or cancel it.
  const role = invite.role ?? "user";
  if (!isAssignableOrgRole(role)) {
    console.error("Refused invitation %s: role %j is not assignable", invitationId, invite.role);
    return { status: 403, error: "This invitation is not valid for this organization" } satisfies Refusal;
  }
  return { invite, role };
}

export async function previewInvitation(callerEmail: string, invitationId: string) {
  const found = await invitationFor(callerEmail, invitationId);
  if ("error" in found) return found;

  const { inviterId, organizationId } = found.invite;
  const [from] = await accountDb
    .select({
      organizationName: organization.name,
      inviterName: user.name,
      inviterEmail: user.email,
      inviterRole: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.userId, inviterId), eq(member.organizationId, organizationId)))
    .limit(1);
  if (!from || !isOrgAdminRole(from.inviterRole)) return STALE;

  const { organizationName, inviterName, inviterEmail } = from;
  return { organizationName, inviterName, inviterEmail, role: found.role };
}

export async function acceptInvitation(caller: { id: string; email: string }, invitationId: string) {
  const found = await invitationFor(caller.email, invitationId);
  if ("error" in found) return found;
  const { inviterId, organizationId, role: offeredRole } = found.invite;

  return accountDb.transaction(async (tx) => {
    // An invitation is only as good as its issuer's standing now. The member row is locked
    // before the invitation, the order server/routes/users.ts writes them in, so the two
    // cannot deadlock.
    const [inviter] = await tx
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.userId, inviterId), eq(member.organizationId, organizationId)))
      .for("update")
      .limit(1);

    // A concurrent accept waits here, then finds nothing pending. An expired invitation can
    // have been renewed since it was checked above, for another role or by somebody else.
    const [locked] = await tx
      .select({ role: invitation.role, inviterId: invitation.inviterId, expiresAt: invitation.expiresAt })
      .from(invitation)
      .where(pendingById(invitationId))
      .for("update")
      .limit(1);
    if (
      !locked ||
      locked.role !== offeredRole ||
      locked.inviterId !== inviterId ||
      locked.expiresAt < new Date()
    ) {
      return GONE;
    }

    if (!inviter || !isOrgAdminRole(inviter.role)) {
      // Deleted, so the address can be invited again.
      await tx.delete(invitation).where(eq(invitation.id, invitationId));
      return STALE;
    }

    const [existing] = await tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.userId, caller.id), eq(member.organizationId, organizationId)))
      .limit(1);
    if (!existing) {
      await tx.insert(member).values({
        id: crypto.randomUUID(),
        organizationId,
        userId: caller.id,
        role: found.role,
        createdAt: new Date(),
      });
    }
    await tx.update(invitation).set({ status: "accepted" }).where(eq(invitation.id, invitationId));
    return { organizationId };
  });
}
