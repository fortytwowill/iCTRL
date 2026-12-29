import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { member, user } from "../db/schema.js";
import { accountLanguage } from "../lib/account-language.js";
import type { AuthRequest } from "../lib/auth-middleware.js";
import { sendEmail } from "../lib/email.js";
import { logError } from "../lib/error-reporting.js";
import { RequestError } from "../lib/errors.js";
import {
  INVITATION_TTL_DAYS,
  cancelInvitation,
  findPendingInvitation,
  issueInvitation,
  listPendingInvitations,
} from "../lib/invitations.js";
import { messages } from "../lib/messages.js";
import { requireOrgAdmin } from "../lib/org-role-guards.js";
import { orgRouter } from "../lib/org-router.js";
import { takeInvitationSlot } from "../lib/rate-limit.js";
import { toRouteParam } from "../lib/request-values.js";
import { sendRouteError, sendTooMany } from "../lib/route-errors.js";
import { invitationLink } from "../lib/trusted-origins.js";
import { requireVerifiedEmail } from "../lib/verified-email.js";
import { isEmailAddress } from "../../shared/contact.js";
import { ASSIGNABLE_ORG_ROLES, isAssignableOrgRole } from "../../shared/org-roles.js";

const router = orgRouter();

/** Stored addresses can have any case. */
async function isMemberEmail(organizationId: string, email: string): Promise<boolean> {
  const [existing] = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, organizationId), sql`lower(${user.email}) = ${email}`))
    .limit(1);
  return Boolean(existing);
}

router.get("/", requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    res.json(await listPendingInvitations(req.organizationId!));
  } catch (error) {
    sendRouteError(res, error, "GET /api/invitations", "Failed to fetch invitations");
  }
});

router.post("/", requireVerifiedEmail, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.organizationId!;
    const role: unknown = req.body?.role;
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!isEmailAddress(email)) throw new RequestError("A valid email address is required");
    if (!isAssignableOrgRole(role)) {
      throw new RequestError(`Role must be one of: ${ASSIGNABLE_ORG_ROLES.join(", ")}`);
    }

    // An invitation carries a role, so for a member it would be a role change that skips the
    // rules in ./users.ts.
    if (await isMemberEmail(organizationId, email)) {
      res.status(409).json({
        code: "already_member",
        error:
          "That email address already belongs to this organization. Change their role under Organization Users instead.",
      });
      return;
    }

    const pending = await findPendingInvitation(organizationId, email);
    if (pending && pending.expires_at > new Date()) {
      res.json({ code: "already_pending", invitation: pending });
      return;
    }

    // Past here a mail goes out. Requests answered above send nothing and cost nothing.
    const slot = takeInvitationSlot(req.userId!, organizationId);
    if ("refusal" in slot) {
      sendTooMany(res, slot);
      return;
    }

    const issued = await issueInvitation({ organizationId, inviterId: req.userId!, email, role }, pending?.id);
    if (!issued) {
      const winner = await findPendingInvitation(organizationId, email);
      if (winner) res.json({ code: "already_pending", invitation: winner });
      else res.status(409).json({ error: "Invitation could not be issued; try again" });
      return;
    }

    // Outside the try below: a missing address is a configuration error, not a failed delivery.
    const url = invitationLink(issued.id);
    try {
      // The inviter's language: the invitee's would show whether they have an account.
      const text = messages[(await accountLanguage(req.user!.email)) ?? "en"];
      await sendEmail(
        {
          to: issued.email,
          subject: text.invitationSubject,
          text: text.invitationText(url, INVITATION_TTL_DAYS),
        },
        organizationId,
      );
    } catch (error) {
      // Kept: the invitation is listed and its link can be passed on by hand.
      logError("Invitation saved but email delivery failed:", error, organizationId);
      res.status(201).json({ code: "email_failed", invitation: issued });
      return;
    }

    res.status(201).json({ invitation: issued });
  } catch (error) {
    sendRouteError(res, error, "POST /api/invitations", "Failed to create invitation");
  }
});

router.delete("/:id", requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    if (!(await cancelInvitation(req.organizationId!, toRouteParam(req.params.id)))) {
      res.status(404).json({ error: "Invitation not found" });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    sendRouteError(res, error, "DELETE /api/invitations/:id", "Failed to cancel invitation");
  }
});

export default router;
