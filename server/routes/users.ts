import type { Response } from "express";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { db, type Tx } from "../db/index.js";
import { aiConversationShares, formerMembers, member, user } from "../db/schema.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { RequestError } from "../lib/errors.js";
import { cancelInvitationsFrom, cancelInvitationsTo } from "../lib/invitations.js";
import { requireOrgAdmin } from "../lib/org-role-guards.js";
import { storedOrgRole } from "../lib/org-roles.js";
import { orgRouter } from "../lib/org-router.js";
import { toRouteParam } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";
import {
  ASSIGNABLE_ORG_ROLES,
  ORG_ADMIN_ROLES,
  isAssignableOrgRole,
  isOrgAdminRole,
  isOrgCreatorRole,
} from "../../shared/org-roles.js";

const router = orgRouter();

/** The client reads these names verbatim off the JSON. */
function selectOrgMembers() {
  return db
    .select({
      id: member.id,
      user_id: member.userId,
      full_name: user.name,
      email: user.email,
      role: member.role,
      created_at: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id));
}

const memberRow = (organizationId: string, memberId: string) =>
  and(eq(member.id, memberId), eq(member.organizationId, organizationId));

/**
 * The member an administrator is about to change, or undefined once it has refused. The
 * creator is out of reach whoever asks: that role cannot be assigned, so taking it away could
 * not be undone.
 */
async function changeableMember(req: AuthRequest, res: Response, refusal: { self: string; creator: string }) {
  // The client holds the membership id or the user id, depending on the list it came from.
  const id = toRouteParam(req.params.userId);
  const [target] = await db
    .select({ id: member.id, user_id: member.userId, role: member.role, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, req.organizationId!), or(eq(member.id, id), eq(member.userId, id))))
    .limit(1);

  if (!target) {
    res.status(404).json({ error: "Member not found in this organization" });
    return undefined;
  }
  if (target.user_id === req.userId) throw new RequestError(refusal.self);
  if (isOrgCreatorRole(target.role)) {
    res.status(403).json({ error: refusal.creator });
    return undefined;
  }
  return target;
}

/**
 * Refuses to take away the last administrator: nobody would be left to appoint another. The
 * other administrators' rows stay locked until the write commits, so two of them demoting
 * each other at the same moment cannot both pass.
 */
async function requireAnotherAdmin(tx: Tx, organizationId: string, memberId: string): Promise<void> {
  const others = await tx
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        inArray(storedOrgRole(member.role), ORG_ADMIN_ROLES),
        ne(member.id, memberId),
      ),
    )
    .for("update");
  if (others.length === 0) throw new RequestError("This organization must keep at least one administrator");
}

router.get("/", requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const members = await selectOrgMembers()
      .where(eq(member.organizationId, req.organizationId!))
      .orderBy(member.createdAt)
      .limit(1000);
    res.json(members);
  } catch (error) {
    sendRouteError(res, error, "GET /api/users", "Failed to fetch organization members");
  }
});

router.patch("/:userId/role", requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.organizationId!;
    const role: unknown = req.body?.role;
    if (!isAssignableOrgRole(role)) {
      throw new RequestError(`Role must be one of: ${ASSIGNABLE_ORG_ROLES.join(", ")}`);
    }

    const target = await changeableMember(req, res, {
      self: "You cannot change your own role",
      creator: "The organization creator's role cannot be changed",
    });
    if (!target) return;

    await db.transaction(async (tx) => {
      const staysAdmin = isOrgAdminRole(role);
      if (isOrgAdminRole(target.role) && !staysAdmin) await requireAnotherAdmin(tx, organizationId, target.id);

      await tx.update(member).set({ role }).where(memberRow(organizationId, target.id));
      if (!staysAdmin) await cancelInvitationsFrom(tx, organizationId, target.user_id);
    });

    const [updated] = await selectOrgMembers().where(memberRow(organizationId, target.id)).limit(1);
    res.json(updated);
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/users/:userId/role", "Failed to update member role");
  }
});

router.delete("/:userId", requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.organizationId!;
    const target = await changeableMember(req, res, {
      self: "You cannot remove yourself from the organization",
      creator: "The organization creator cannot be removed",
    });
    if (!target) return;

    await db.transaction(async (tx) => {
      if (isOrgAdminRole(target.role)) await requireAnotherAdmin(tx, organizationId, target.id);

      // Only the membership: the account may belong to other organisations.
      await tx.delete(aiConversationShares).where(
        and(
          eq(aiConversationShares.organizationId, organizationId),
          eq(aiConversationShares.sharedWithUserId, target.user_id),
        ),
      );
      await tx.delete(member).where(memberRow(organizationId, target.id));
      await tx
        .insert(formerMembers)
        .values({ organizationId, userId: target.user_id, name: target.name })
        .onConflictDoUpdate({
          target: [formerMembers.organizationId, formerMembers.userId],
          set: { name: target.name },
        });
      await cancelInvitationsFrom(tx, organizationId, target.user_id);
      await cancelInvitationsTo(tx, organizationId, target.email);
    });
    res.json({ success: true });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/users/:userId", "Failed to remove member");
  }
});

export default router;
