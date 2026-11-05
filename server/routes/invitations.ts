import { Router } from "express";
import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "../db/index.js";
import { invitation } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { sendEmail } from "../lib/email.js";
import { ASSIGNABLE_ORG_ROLES, requireOrgAdmin, routeParam } from "./users.js";

const router = Router();

const INVITATION_TTL_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Explicit snake_case projection; the client reads these keys verbatim. */
function selectInvitations() {
  return db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expires_at: invitation.expiresAt,
      created_at: invitation.createdAt,
    })
    .from(invitation);
}

function acceptUrl(req: AuthRequest, invitationId: string) {
  // No hardcoded host: the configured public URL wins, otherwise the origin
  // this request actually arrived on, which is correct behind the dev proxy
  // and behind a single-origin production deployment alike.
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  const base = configured || `${req.protocol}://${req.get("host") ?? "localhost"}`;
  return `${base}/accept-invitation?invitation=${encodeURIComponent(invitationId)}`;
}

// Pending invitations name who is being brought in and at what role. An
// ordinary member reading that list learns an address they could register
// themselves and an invitation id they could then redeem, so listing is an
// administrator action like issuing and cancelling.
router.get("/", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const rows = await selectInvitations()
      .where(
        and(
          eq(invitation.organizationId, req.organizationId!),
          eq(invitation.status, "pending"),
        ),
      )
      .orderBy(desc(invitation.createdAt));

    res.json(rows);
  } catch (error) {
    console.error("Error fetching invitations:", error);
    res.status(500).json({ error: "Failed to fetch invitations" });
  }
});

router.post("/", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const { email, role } = req.body ?? {};

    if (typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
      res.status(400).json({ error: "A valid email address is required" });
      return;
    }

    if (typeof role !== "string" || !ASSIGNABLE_ORG_ROLES.includes(role)) {
      res.status(400).json({
        error: `Role must be one of: ${ASSIGNABLE_ORG_ROLES.join(", ")}`,
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const [existing] = await selectInvitations()
      .where(
        and(
          eq(invitation.organizationId, req.organizationId!),
          eq(invitation.email, normalizedEmail),
          eq(invitation.status, "pending"),
          gt(invitation.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (existing) {
      res.json({ code: "already_pending", invitation: existing });
      return;
    }

    const [created] = await db
      .insert(invitation)
      .values({
        id: crypto.randomUUID(),
        organizationId: req.organizationId!,
        email: normalizedEmail,
        role,
        status: "pending",
        expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * MS_PER_DAY),
        inviterId: req.userId!,
      })
      .returning({
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expires_at: invitation.expiresAt,
        created_at: invitation.createdAt,
      });

    try {
      await sendEmail(
        {
          to: created.email,
          subject: "You have been invited to iCTRL",
          text: [
            "You have been invited to join an organization on iCTRL.",
            "",
            `Accept the invitation: ${acceptUrl(req, created.id)}`,
            "",
            `This invitation expires in ${INVITATION_TTL_DAYS} days.`,
          ].join("\n"),
        },
        req.organizationId!,
      );
    } catch (error) {
      // The row is kept on purpose. The invitation is real once written: it
      // shows up under Pending Invitations and can still be accepted from a
      // link passed on by hand, so deleting it over a transport failure would
      // destroy valid access. The caller is told delivery failed instead.
      console.error("Invitation saved but email delivery failed:", error);
      res.status(201).json({ code: "email_failed", invitation: created });
      return;
    }

    res.status(201).json({ invitation: created });
  } catch (error) {
    console.error("Error creating invitation:", error);
    res.status(500).json({ error: "Failed to create invitation" });
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const deleted = await db
      .delete(invitation)
      .where(
        and(
          eq(invitation.id, routeParam(req.params.id)),
          eq(invitation.organizationId, req.organizationId!),
        ),
      )
      .returning({ id: invitation.id });

    if (!deleted.length) {
      res.status(404).json({ error: "Invitation not found" });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error("Error cancelling invitation:", error);
    res.status(500).json({ error: "Failed to cancel invitation" });
  }
});

export default router;
