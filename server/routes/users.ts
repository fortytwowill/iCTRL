import { Router, type NextFunction, type Response } from "express";
import { and, eq, inArray, ne, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import {
  ASSIGNABLE_ORG_ROLES,
  ORG_ADMIN_ROLES,
  ORG_CREATOR_ROLE,
} from "../lib/org-roles.js";

const router = Router();

/**
 * The role lists now live in `server/lib/org-roles.ts` so that modules without
 * routes can use them; they are re-exported here because `invitations.ts` and
 * the route tests import them from this module.
 */
export {
  ASSIGNABLE_ORG_ROLES,
  ORG_ADMIN_ROLES,
  ORG_CREATOR_ROLE,
} from "../lib/org-roles.js";

/**
 * Whether the membership being acted on is the organisation creator's.
 *
 * Authority here is ordered, not flat: `ORG_ADMIN_ROLES` says who may manage
 * members, but it does not say that every manager may manage every member. The
 * creator sits above the roles an administrator was granted, and nothing in the
 * application can write `ORG_CREATOR_ROLE` back, so both routes below refuse
 * outright rather than comparing the caller's own role — an `admin` has no
 * standing to do this, and the creator's own attempts are already refused by
 * the self-change rules.
 */
function isOrgCreator(role: string) {
  return role === ORG_CREATOR_ROLE;
}

/**
 * Express 5 types route params as `string | string[]` to cover wildcards.
 * Every param used here is a single named segment.
 */
export function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

/** Explicit snake_case projection; the client reads these keys verbatim. */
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

/**
 * Reads the caller's own membership of the active organisation and requires its
 * role to be one of `allowed`. Mount after requireAuth and requireOrg.
 */
function requireOrgRoles(allowed: readonly string[], refusal: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const [caller] = await db
        .select({ role: member.role })
        .from(member)
        .where(
          and(eq(member.userId, req.userId!), eq(member.organizationId, req.organizationId!)),
        )
        .limit(1);

      if (!caller || !allowed.includes(caller.role)) {
        res.status(403).json({ error: refusal });
        return;
      }

      next();
    } catch (error) {
      console.error("Error checking organization role:", error);
      res.status(500).json({ error: "Failed to verify permissions" });
    }
  };
}

/**
 * Reads the caller's own membership of the active organisation and requires it
 * to be an administrative one. Mount after requireAuth and requireOrg.
 */
export const requireOrgAdmin = requireOrgRoles(ORG_ADMIN_ROLES, "Organization administrators only");

/** The organisation's creator only: configuration that spends money or reaches third parties. */
export const requireOrgMasterAdmin = requireOrgRoles(
  [ORG_CREATOR_ROLE],
  "Only the organization's master admin can change configuration",
);

/**
 * The client holds whichever identifier its list rendered, which may be the
 * membership row id or the user id, so the lookup accepts either. Both arms
 * stay scoped to the caller's organisation, so neither can reach another
 * tenant's membership.
 */
async function findOrgMember(organizationId: string, idOrUserId: string) {
  const [row] = await db
    .select({ id: member.id, user_id: member.userId, role: member.role })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        or(eq(member.id, idOrUserId), eq(member.userId, idOrUserId)),
      ),
    )
    .limit(1);

  return row;
}

/**
 * Counts the organisation's remaining administrators once the given membership
 * is discounted. An organisation with zero admins cannot be administered at
 * all — no one left can invite, promote or remove — so the last one is pinned.
 */
async function countOtherOrgAdmins(
  organizationId: string,
  excludeMemberId: string,
  tx: Pick<typeof db, "select"> = db,
) {
  const rows = await tx
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.organizationId, organizationId),
        inArray(member.role, ORG_ADMIN_ROLES),
        ne(member.id, excludeMemberId),
      ),
    )
    // Locking the other admin rows is what makes the count a decision rather
    // than a guess. Two admins demoting each other at the same moment each
    // counted the other, each saw one remaining, and both writes committed —
    // leaving an organisation with no administrator and no way back.
    .for("update");

  return rows.length;
}

/**
 * The member directory. Administrators only, like the two routes below that
 * consume the membership ids it hands out.
 *
 * It used to mount `requireAuth` and `requireOrg` alone, so any member could
 * enumerate every colleague's membership id, name, email address and role.
 * `UserManagement` is the only caller and is already behind `isMasterAdmin`,
 * so nothing in the UI loses a capability here.
 */
router.get("/", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const members = await selectOrgMembers()
      .where(eq(member.organizationId, req.organizationId!))
      // Bounded by the org's own headcount, capped so no client can pull an
      // unbounded table.
      .orderBy(member.createdAt)
      .limit(1000);

    res.json(members);
  } catch (error) {
    console.error("Error fetching organization members:", error);
    res.status(500).json({ error: "Failed to fetch organization members" });
  }
});

router.patch(
  "/:userId/role",
  requireAuth,
  requireOrg,
  requireOrgAdmin,
  async (req: AuthRequest, res) => {
    try {
      const { role } = req.body ?? {};

      if (typeof role !== "string" || !ASSIGNABLE_ORG_ROLES.includes(role)) {
        res.status(400).json({
          error: `Role must be one of: ${ASSIGNABLE_ORG_ROLES.join(", ")}`,
        });
        return;
      }

      const target = await findOrgMember(
        req.organizationId!,
        routeParam(req.params.userId),
      );

      if (!target) {
        res.status(404).json({ error: "Member not found in this organization" });
        return;
      }

      // Covers self-demotion and self-promotion in one rule: an admin changing
      // their own standing is either locking themselves out or escalating past
      // the role they were granted.
      if (target.user_id === req.userId) {
        res.status(400).json({ error: "You cannot change your own role" });
        return;
      }

      // Checked before the last-administrator rule, which cannot catch this:
      // demoting the creator leaves the demoting admin behind as an
      // administrator, so the count never reaches zero.
      if (isOrgCreator(target.role)) {
        res
          .status(403)
          .json({ error: "The organization creator's role cannot be changed" });
        return;
      }

      const isTargetAdmin = ORG_ADMIN_ROLES.includes(target.role);
      const isNewRoleAdmin = ORG_ADMIN_ROLES.includes(role);

      // The count and the write are one transaction: checking outside it lets
      // two concurrent demotions both pass a check that is already stale.
      const demotingAnAdmin = isTargetAdmin && !isNewRoleAdmin;
      const lastAdmin = await db.transaction(async (tx) => {
        if (demotingAnAdmin) {
          const remaining = await countOtherOrgAdmins(req.organizationId!, target.id, tx);
          if (remaining === 0) return true;
        }

        await tx
          .update(member)
          .set({ role })
          .where(
            and(eq(member.id, target.id), eq(member.organizationId, req.organizationId!)),
          );
        return false;
      });

      if (lastAdmin) {
        res
          .status(400)
          .json({ error: "This organization must keep at least one administrator" });
        return;
      }

      const [updated] = await selectOrgMembers()
        .where(
          and(eq(member.id, target.id), eq(member.organizationId, req.organizationId!)),
        )
        .limit(1);

      res.json(updated);
    } catch (error) {
      console.error("Error updating member role:", error);
      res.status(500).json({ error: "Failed to update member role" });
    }
  },
);

router.delete(
  "/:userId",
  requireAuth,
  requireOrg,
  requireOrgAdmin,
  async (req: AuthRequest, res) => {
    try {
      const target = await findOrgMember(
        req.organizationId!,
        routeParam(req.params.userId),
      );

      if (!target) {
        res.status(404).json({ error: "Member not found in this organization" });
        return;
      }

      if (target.user_id === req.userId) {
        res.status(400).json({ error: "You cannot remove yourself from the organization" });
        return;
      }

      // Removal is the same loss as demotion and is equally irreversible: a
      // re-invitation can only carry an ASSIGNABLE_ORG_ROLES role.
      if (isOrgCreator(target.role)) {
        res
          .status(403)
          .json({ error: "The organization creator cannot be removed" });
        return;
      }

      // Same reasoning as the role change: the last-admin count only means
      // something if it is taken under a lock in the transaction that writes.
      const removingAnAdmin = ORG_ADMIN_ROLES.includes(target.role);
      const lastAdmin = await db.transaction(async (tx) => {
        if (removingAnAdmin) {
          const remaining = await countOtherOrgAdmins(req.organizationId!, target.id, tx);
          if (remaining === 0) return true;
        }

        // Only the membership goes. The user record is shared: the same
        // account may be a member of other organisations, and deleting it
        // here would cascade their sessions and history away from those too.
        await tx
          .delete(member)
          .where(
            and(eq(member.id, target.id), eq(member.organizationId, req.organizationId!)),
          );
        return false;
      });

      if (lastAdmin) {
        res
          .status(400)
          .json({ error: "This organization must keep at least one administrator" });
        return;
      }

      res.json({ success: true });
    } catch (error) {
      console.error("Error removing organization member:", error);
      res.status(500).json({ error: "Failed to remove member" });
    }
  },
);

export default router;
