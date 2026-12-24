import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { invitation, member, user } from "../db/schema.js";
import { requireAuth, requireOrg, type AuthRequest } from "../lib/auth-middleware.js";
import { accountLanguages } from "../lib/account-language.js";
import { sendEmail } from "../lib/email.js";
import { messages } from "../lib/messages.js";
import { takeInvitationSlot } from "../lib/rate-limit.js";
import { toRouteParam } from "../lib/request-values.js";
import { requireOrgAdmin } from "../lib/org-role-guards.js";
import { ASSIGNABLE_ORG_ROLES } from "../lib/org-roles.js";
import { sendRouteError } from "../lib/route-errors.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { logError } from "../lib/error-reporting.js";
import { resolveAppOrigin } from "../lib/trusted-origins.js";

const router = Router();

const INVITATION_TTL_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Explicit snake_case projection; the client reads these keys verbatim. */
const invitationColumns = {
  id: invitation.id,
  email: invitation.email,
  role: invitation.role,
  status: invitation.status,
  expires_at: invitation.expiresAt,
  created_at: invitation.createdAt,
};

/**
 * The one pending invitation for an address, live or expired.
 *
 * Matching is case-insensitive on the address because `invitation_org_pending_email_uidx`
 * is on `(organization_id, lower(email))`. An expired pending row still owns
 * that unique slot: the old check filtered by `expiresAt > now`, missed it,
 * and the insert then failed with a 500.
 */
async function findPendingInvitation(organizationId: string, normalizedEmail: string) {
  const [row] = await db
    .select(invitationColumns)
    .from(invitation)
    .where(
      and(
        eq(invitation.organizationId, organizationId),
        sql`lower(${invitation.email}) = ${normalizedEmail}`,
        eq(invitation.status, "pending"),
      ),
    )
    .limit(1);
  return row;
}

/**
 * The membership, if any, that this address already holds in the organisation.
 *
 * Addresses are compared case-insensitively at both ends. This route
 * lowercases what it was handed, but nothing in the schema forces the stored
 * address to have been written that way, and ./auth.ts already compares
 * invitation and account addresses with the same indifference to case.
 */
async function findOrgMemberByEmail(organizationId: string, normalizedEmail: string) {
  const [existing] = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(and(eq(member.organizationId, organizationId), sql`lower(${user.email}) = ${normalizedEmail}`))
    .limit(1);

  return existing;
}

/** Whether this address already has an account to sign in with. */
async function accountExists(normalizedEmail: string) {
  const [existing] = await db
    .select({ id: user.id })
    .from(user)
    .where(sql`lower(${user.email}) = ${normalizedEmail}`)
    .limit(1);

  return Boolean(existing);
}

/**
 * `mode` decides which form /accept-invitation opens on.
 *
 * Without it the page always opened its sign-in form, so an invited newcomer
 * typed the invited address and a chosen password into it and the API answered
 * "Invalid email or password" — correctly, there being no account yet, but it
 * read as a broken invitation. See src/components/auth/AcceptInvitation.tsx.
 */
function acceptUrl(invitationId: string, mode: "signin" | "signup") {
  const appUrl = process.env.APP_URL?.trim();
  const authUrl = process.env.BETTER_AUTH_URL?.trim();
  // A Host header is caller-controlled. Using it here sent a real invitation
  // link to an attacker's origin, so production must have a configured URL.
  // sendRouteError logs this and answers 500 rather than trusting the header.
  if (process.env.NODE_ENV === "production" && !appUrl && !authUrl) {
    throw new Error("Set APP_URL or BETTER_AUTH_URL to build invitation links");
  }
  const base = resolveAppOrigin({
    appUrl,
    serverUrl: authUrl || `http://localhost:${process.env.PORT || 3101}`,
    isProduction: process.env.NODE_ENV === "production",
  });
  return `${base}/accept-invitation?invitation=${encodeURIComponent(invitationId)}&mode=${mode}`;
}

// Pending invitations name who is being brought in and at what role. An
// ordinary member reading that list learns an address they could register
// themselves and an invitation id they could then redeem, so listing is an
// administrator action like issuing and cancelling.
router.get("/", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select(invitationColumns)
      .from(invitation)
      .where(and(eq(invitation.organizationId, req.organizationId!), eq(invitation.status, "pending")))
      .orderBy(desc(invitation.createdAt));

    res.json(rows);
  } catch (error) {
    sendRouteError(res, error, "GET /api/invitations", "Failed to fetch invitations");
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

    // Inviting somebody who was already a member used to answer 201 and send
    // mail: the only check here was for a pending invitation, never for
    // membership. The member list then hid the real member behind that bogus
    // invitation, so the organisation appeared to lose a person. An invitation
    // also carries a role, so redeeming one for an existing membership would
    // be a role change that never passes the authority rules in ./users.ts.
    if (await findOrgMemberByEmail(req.organizationId!, normalizedEmail)) {
      res.status(409).json({
        code: "already_member",
        error:
          "That email address already belongs to this organization. Change their role under Organization Users instead.",
      });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * MS_PER_DAY);
    const existing = await findPendingInvitation(req.organizationId!, normalizedEmail);

    if (existing && existing.expires_at && new Date(existing.expires_at) > now) {
      res.json({ code: "already_pending", invitation: existing });
      return;
    }

    // Past here a mail goes out. Requests answered above send nothing and cost nothing.
    const slot = takeInvitationSlot(req.userId!, req.organizationId!);
    if ("refusal" in slot) {
      res.set("Retry-After", String(slot.retryAfter)).status(429).json({ error: slot.refusal });
      return;
    }

    let created: typeof existing;
    if (existing) {
      // Reissue the expired pending row rather than inserting a second one:
      // the partial unique index allows only one pending invitation per
      // address in an organisation.
      [created] = await db
        .update(invitation)
        .set({ email: normalizedEmail, role, expiresAt, inviterId: req.userId!, createdAt: now })
        .where(
          and(
            eq(invitation.id, existing.id),
            eq(invitation.organizationId, req.organizationId!),
            eq(invitation.status, "pending"),
          ),
        )
        .returning(invitationColumns);
    } else {
      try {
        [created] = await db
          .insert(invitation)
          .values({
            id: crypto.randomUUID(),
            organizationId: req.organizationId!,
            email: normalizedEmail,
            role,
            status: "pending",
            expiresAt,
            inviterId: req.userId!,
          })
          .returning(invitationColumns);
      } catch (error) {
        // A concurrent request took the pending slot after the read above.
        if (isUniqueViolation(error, "invitation_org_pending_email_uidx")) {
          const winner = await findPendingInvitation(req.organizationId!, normalizedEmail);
          if (winner) {
            res.json({ code: "already_pending", invitation: winner });
            return;
          }
        }
        throw error;
      }
    }

    if (!created) {
      res.status(409).json({ error: "Invitation could not be issued; try again" });
      return;
    }

    const mode = (await accountExists(normalizedEmail)) ? "signin" : "signup";
    // Built outside the delivery try below: a missing production origin is a
    // configuration error (500), not a transport failure (201 email_failed).
    const url = acceptUrl(created.id, mode);

    try {
      // The invitee's saved language if they have an account, else the inviter's.
      const inviterEmail = req.user!.email;
      const languages = await accountLanguages([normalizedEmail, inviterEmail]);
      const text = messages[languages.get(normalizedEmail) ?? languages.get(inviterEmail.toLowerCase()) ?? "en"];
      await sendEmail(
        {
          to: created.email,
          subject: text.invitationSubject,
          text: text.invitationText(url, INVITATION_TTL_DAYS),
        },
        req.organizationId!,
      );
    } catch (error) {
      // The row is kept on purpose. The invitation is real once written: it
      // shows up under Pending Invitations and can still be accepted from a
      // link passed on by hand, so deleting it over a transport failure would
      // destroy valid access. The caller is told delivery failed instead.
      logError("Invitation saved but email delivery failed:", error, req.organizationId);
      res.status(201).json({ code: "email_failed", invitation: created });
      return;
    }

    res.status(201).json({ invitation: created });
  } catch (error) {
    sendRouteError(res, error, "POST /api/invitations", "Failed to create invitation");
  }
});

router.delete("/:id", requireAuth, requireOrg, requireOrgAdmin, async (req: AuthRequest, res) => {
  try {
    const deleted = await db
      .delete(invitation)
      .where(
        and(
          eq(invitation.id, toRouteParam(req.params.id)),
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
    sendRouteError(res, error, "DELETE /api/invitations/:id", "Failed to cancel invitation");
  }
});

export default router;
