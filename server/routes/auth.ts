import express, { Router, type NextFunction, type Request, type Response } from "express";
import { and, count, eq, sql } from "drizzle-orm";
import { accountDb } from "../db/index.js";
import { invitation, member, organization, user as userTable } from "../db/schema.js";
import { requireAuth, type AuthRequest } from "../lib/auth-middleware.js";
import { LANGUAGES } from "../lib/messages.js";
import { requireVerifiedEmail } from "../lib/verified-email.js";
import { toRouteParam } from "../lib/request-values.js";
import { ORG_CREATOR_ROLE, isAssignableOrgRole, isOrgAdminRole } from "../lib/org-roles.js";
import { auth } from "../src/auth/index.js";
import { logError } from "../lib/error-reporting.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { z } from "zod";

const router = Router();

/**
 * These three routes sit alongside the Better Auth handler rather than inside
 * it: they answer questions about the *application's* view of the caller (which
 * organisation, which role, which label stock), which Better Auth does not model.
 *
 * The JSON parser is attached per route rather than to the whole router: an
 * unmatched request falls through to the Better Auth handler mounted after
 * this one, and that handler needs the body stream untouched.
 *
 * They were written against libsql's `accountDb.execute({ sql, args })` with `?`
 * placeholders. The database is postgres-js, where that call does not exist and
 * `?` is not a parameter marker, so every one of them threw. Rewritten on the
 * drizzle query builder, which also parameterises rather than interpolating.
 */

/** JSON stored in a text column is only as good as its parse; never throw on it. */
function parseJson(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * The password rules this product states on the Profile Settings page.
 *
 * They were enforced only in the browser: `meetsPasswordRequirements` in
 * src/pages/ProfileSettings.tsx was the only implementation. Better Auth's own
 * endpoints are mounted wholesale in server/index.ts and apply nothing but
 * their own minimum length, so `POST /api/auth/change-password` with
 * `{"newPassword":"alllowercase1"}` answered 200 and stored a password the
 * product's own stated rules reject.
 */
export { MIN_PASSWORD_LENGTH, passwordPolicyBreach } from "../lib/password-policy.js";
import { passwordPolicyBreach } from "../lib/password-policy.js";
import { sendRouteError } from "../lib/route-errors.js";
import { takeOrganizationSlot } from "../lib/rate-limit.js";

/**
 * Applies the policy to the Better Auth endpoints that set a password from a
 * submitted value.
 *
 * It lives here because this router is mounted ahead of `toNodeHandler(auth)`
 * (see the ordering note in server/index.ts). Parsing the body on this surface
 * is safe even though Better Auth reads the raw stream: better-call's node
 * adapter re-serialises `req.body` when the stream has already been consumed —
 * `getRequest` in better-call/dist/adapters/node/request.mjs — so the request
 * still reaches Better Auth whole. auth.password-policy.test.ts asserts exactly
 * that, through the same `getRequest`.
 *
 * It fails closed: a body this guard cannot read is refused rather than passed
 * on, because a password it cannot see is a password it cannot check. Every
 * client in this repository sends JSON, which is what `express.json()` parses.
 *
 * The answer mimics Better Auth's own error shape (`message`, `code`) because
 * the caller is Better Auth's client, which reads `message`.
 */
function enforcePasswordPolicy(req: Request, res: Response, next: NextFunction) {
  const body = req.body as Record<string, unknown> | undefined;
  const breach = passwordPolicyBreach(body?.newPassword);

  if (breach) {
    res.status(400).json({ message: breach, code: "PASSWORD_POLICY_NOT_MET" });
    return;
  }

  next();
}

/**
 * A password change must end every other session. Better Auth only does that
 * when the request body carries `revokeOtherSessions: true`; the SPA never sent
 * it, so a stolen session cookie survived the victim rotating their password.
 * Forced here, whatever the client sent, so no caller can opt out. Mutating
 * `req.body` is enough: the hand-off to Better Auth re-serialises it (see
 * enforcePasswordPolicy).
 */
function revokeOtherSessions(req: Request, _res: Response, next: NextFunction) {
  (req.body as Record<string, unknown>).revokeOtherSessions = true;
  next();
}

/**
 * The two HTTP endpoints that take a new password under `newPassword`. Better
 * Auth answers both; this router only vets the value and hands the request on.
 *
 * `/sign-up/email`, `/admin/create-user` and `/admin/set-user-password` do not
 * pass through this router at all: they are covered by the `hooks.before` on
 * the Better Auth instance in server/src/auth/index.ts, which also catches
 * in-process `auth.api` callers. The two guards use the same
 * `passwordPolicyBreach` rule.
 */
router.post("/change-password", express.json(), enforcePasswordPolicy, revokeOtherSessions);
router.post("/reset-password", express.json(), enforcePasswordPolicy);

/**
 * Better Auth's set-active plugin clears `activeOrganizationId` in the session
 * *before* checking membership, so a rejected switch left the caller with no
 * active organisation at all — every org-scoped route then answered 403.
 *
 * This route runs ahead of the plugin's handler and answers a non-member
 * without ever calling it. A member falls through to Better Auth unchanged,
 * including the session update and cookie. `organizationSlug` is resolved here
 * because the plugin accepts it as an alternative to the id.
 */
router.post("/organization/set-active", express.json(), requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    let organizationId = typeof body.organizationId === "string" ? body.organizationId : null;

    const bySlug = !organizationId && typeof body.organizationSlug === "string";
    if (bySlug) {
      const [row] = await accountDb
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.slug, String(body.organizationSlug)))
        .limit(1);
      organizationId = row?.id ?? null;
    }

    if (!organizationId && !bySlug) {
      res.status(400).json({
        code: "INVALID_ORGANIZATION",
        message: "organizationId or organizationSlug is required",
      });
      return;
    }

    // A slug nobody uses gets the same answer as an organisation the caller is not in.
    const [membership] = organizationId
      ? await accountDb
          .select({ id: member.id })
          .from(member)
          .where(and(eq(member.userId, req.userId!), eq(member.organizationId, organizationId)))
          .limit(1)
      : [];

    if (!membership) {
      res.status(403).json({
        code: "USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION",
        message: "You are not a member of this organization",
      });
      return;
    }

    next();
  } catch (error) {
    sendRouteError(res, error, "POST /api/auth/organization/set-active", "Failed to validate organization");
  }
});

/**
 * The shape `PATCH /profile` accepts.
 *
 * Every field used to be taken on trust. `{"name":""}` answered 200 and stored
 * a blank display name, although the Save button in
 * src/pages/ProfileSettings.tsx refuses to send one; and `labelFormat` went to
 * `JSON.stringify` unchecked, so the twelve text inputs in
 * src/components/profile/LabelFormatSettings.tsx stored their raw strings. A
 * saved format arrived as
 * `{"sheet":{"width":"10","height":11},"grid":{"columns":"14","rows":"15"}}`,
 * and `{"sheet":{"width":"-5"},"grid":{"columns":"0"}}` was persisted as
 * readily, although `LabelFormatConfig` declares numbers.
 *
 * The geometry rules are the ones the reader already applies —
 * `labelFormatSchema` in src/contexts/AuthContext.tsx — so the two ends agree:
 * coerce, because rows stored before this check still hold strings; positive
 * for a sheet, a label and a grid, none of which can be printed at zero;
 * non-negative for margins and gaps, where zero is ordinary.
 */
const dimension = z.coerce.number().positive();
const offset = z.coerce.number().nonnegative();

const labelFormatSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.enum(["in", "mm"]),
  sheet: z.object({ width: dimension, height: dimension }),
  label: z.object({ width: dimension, height: dimension }),
  grid: z.object({ columns: dimension, rows: dimension }),
  margins: z.object({ top: offset, bottom: offset, left: offset, right: offset }),
  gap: z.object({ horizontal: offset, vertical: offset }),
});

const profileUpdateSchema = z.object({
  language: z.enum(LANGUAGES).optional(),
  name: z.string().trim().min(1, "Display name cannot be empty").optional(),
  image: z.string().nullable().optional(),
  labelFormat: labelFormatSchema.nullable().optional(),
});

/** `sheet.width: ...` — the field first, so the client can say where to look. */
function firstIssueMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const path = issue.path.join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}

// GET /api/auth/me — the caller, their active organisation, and their membership
router.get("/me", requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const orgId = req.organizationId;

    // Three reads keyed by values already in hand, so they run together
    // instead of stacking three round-trips on this endpoint, which the
    // app shell calls on every load.
    const [profileRows, orgRows, memberRows] = await Promise.all([
      accountDb
        .select({
          id: userTable.id,
          name: userTable.name,
          email: userTable.email,
          image: userTable.image,
          role: userTable.role,
          label_format: userTable.labelFormat,
          language: userTable.language,
        })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1),
      // A user who has not joined or created an organisation yet is a normal
      // state, not an error: the client routes them to accept an invitation.
      orgId
        ? accountDb
            .select({ id: organization.id, name: organization.name })
            .from(organization)
            .where(eq(organization.id, orgId))
            .limit(1)
        : Promise.resolve([]),
      orgId
        ? accountDb
            .select({
              id: member.id,
              organization_id: member.organizationId,
              user_id: member.userId,
              role: member.role,
            })
            .from(member)
            .where(and(eq(member.userId, userId), eq(member.organizationId, orgId)))
            .limit(1)
        : Promise.resolve([]),
    ]);
    const [profile] = profileRows;
    const [currentOrg] = orgRows;
    const [currentMember] = memberRows;

    // A session keeps its activeOrganizationId after the membership row is
    // deleted, so a removed member was still told the name of the organisation
    // they had been removed from: the shell rendered its header while every
    // page beneath it answered 403. The membership is what makes the active
    // organisation real — requireOrg now checks exactly that
    // (server/lib/auth-middleware.ts) — so without one there is no
    // organisation to report.
    const activeOrg = currentMember ? (currentOrg ?? null) : null;

    res.json({
      user: profile
        ? {
            id: profile.id,
            name: profile.name,
            email: profile.email,
            image: profile.image,
            labelFormat: parseJson(profile.label_format),
            language: profile.language,
            isPlatformAdmin: profile.role === "platform_admin",
          }
        : null,
      organization: activeOrg,
      membership: currentMember ?? null,
    });
  } catch (error) {
    sendRouteError(res, error, "GET /api/auth/me", "Failed to fetch profile");
  }
});

// PATCH /api/auth/profile — display name, avatar, and label geometry
router.patch("/profile", express.json(), requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;

    const parsed = profileUpdateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: firstIssueMessage(parsed.error) });
    }
    const { name, image, labelFormat, language } = parsed.data;

    const updates: Partial<typeof userTable.$inferInsert> = {};
    if (name !== undefined) updates.name = name;
    if (image !== undefined) updates.image = image;
    if (language !== undefined) updates.language = language;
    // Stored as text, so it round-trips through JSON on the way in and out.
    // Stringified from the *parsed* value: that is what turns the form's "10"
    // into 10 before it reaches the column.
    if (labelFormat !== undefined) {
      updates.labelFormat = labelFormat === null ? null : JSON.stringify(labelFormat);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "No supported fields to update" });
    }

    const [updated] = await accountDb.update(userTable).set(updates).where(eq(userTable.id, userId)).returning({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      image: userTable.image,
      label_format: userTable.labelFormat,
    });

    if (!updated) return res.status(404).json({ error: "User not found" });

    res.json({
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        image: updated.image,
        labelFormat: parseJson(updated.label_format),
      },
    });
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/auth/profile", "Failed to update profile");
  }
});

/**
 * A pending invitation this caller may act on, or the refusal to answer with. Showing
 * and accepting share it, so a page never offers an invitation that cannot be accepted,
 * nor names an organisation to somebody who was not invited.
 */
async function invitationFor(
  callerEmail: string,
  invitationId: string,
): Promise<{ invite: typeof invitation.$inferSelect; role: string } | { status: number; error: string }> {
  const [invite] = await accountDb
    .select()
    .from(invitation)
    .where(and(eq(invitation.id, invitationId), eq(invitation.status, "pending")))
    .limit(1);

  if (!invite) {
    return { status: 404, error: "Invitation not found or already processed" };
  }

  // An invitation is addressed to exactly one email. Without this check any
  // authenticated caller holding a pending invitation id could join the
  // invited organization at the invited role.
  const inviteEmail = (invite.email ?? "").trim().toLowerCase();
  if (!inviteEmail || inviteEmail !== callerEmail.trim().toLowerCase()) {
    return { status: 403, error: "This invitation was issued to a different account" };
  }

  if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
    return { status: 410, error: "This invitation has expired" };
  }

  // The invited role is written straight to `member.role`, so it has to be a
  // role an administrator could actually have handed out.
  //
  // `POST /api/invitations` already checks that, but it is not the only writer
  // of an `invitation` row: better-auth's organization plugin is mounted
  // wholesale in server/index.ts, and its own `invite-member` accepts that
  // plugin's vocabulary (`owner`, `admin`, `member`), refusing only the
  // configured `creatorRole`. An `owner` invitation issued there and redeemed
  // here would land the caller in ORG_ADMIN_ROLES, which is an escalation past
  // anything this product offers. A missing role stays the ordinary default.
  const role = invite.role ?? "user";
  if (!isAssignableOrgRole(role)) {
    // Left pending on purpose: consuming it would discard the evidence and
    // burn a link an administrator may still want to inspect or cancel.
    console.error("Refused invitation %s: role %j is not assignable", invitationId, invite.role);
    return { status: 403, error: "This invitation is not valid for this organization" };
  }

  return { invite, role };
}

const STALE_INVITATION = "This invitation is no longer valid; ask an administrator for a new one";

// GET /api/auth/invitations/:id — what the invited person decides on; changes nothing
router.get("/invitations/:id", requireAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
  try {
    const found = await invitationFor(req.user!.email, toRouteParam(req.params.id));
    if ("error" in found) return res.status(found.status).json({ error: found.error });

    const { inviterId, organizationId } = found.invite;
    const [from] = await accountDb
      .select({
        organizationName: organization.name,
        inviterName: userTable.name,
        inviterEmail: userTable.email,
        inviterRole: member.role,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .innerJoin(userTable, eq(userTable.id, member.userId))
      .where(and(eq(member.userId, inviterId), eq(member.organizationId, organizationId)))
      .limit(1);
    if (!from || !isOrgAdminRole(from.inviterRole)) return res.status(403).json({ error: STALE_INVITATION });

    res.json({
      organizationName: from.organizationName,
      inviterName: from.inviterName,
      inviterEmail: from.inviterEmail,
      role: found.role,
    });
  } catch (error) {
    sendRouteError(res, error, "GET /api/auth/invitations/:id", "Failed to read invitation");
  }
});

// POST /api/auth/invitations/accept
router.post("/invitations/accept", express.json(), requireAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { invitationId } = req.body ?? {};

    if (!invitationId || typeof invitationId !== "string") {
      return res.status(400).json({ error: "Invitation ID is required" });
    }

    const found = await invitationFor(req.user!.email, invitationId);
    if ("error" in found) return res.status(found.status).json({ error: found.error });
    const { invite, role: invitedRole } = found;

    // Joining and marking the invitation used must not come apart: a membership
    // without a consumed invitation lets the same link be redeemed again.
    // The row lock serialises concurrent accepts of the same invitation: the
    // second request waits, then finds no pending row and gets the same 404 as
    // a sequential retry instead of a unique-constraint 500.
    const outcome = await accountDb.transaction(async (tx) => {
      // An invitation is only as good as its issuer's standing now: an admin who was
      // since removed or demoted must not keep letting people, or themselves, in.
      // The member row is locked before the invitation, the order ./users.ts writes
      // them in, so the two cannot deadlock.
      const [inviter] = await tx
        .select({ role: member.role })
        .from(member)
        .where(and(eq(member.userId, invite.inviterId), eq(member.organizationId, invite.organizationId)))
        .for("update")
        .limit(1);

      const [locked] = await tx
        .select({ id: invitation.id })
        .from(invitation)
        .where(and(eq(invitation.id, invitationId), eq(invitation.status, "pending")))
        .for("update")
        .limit(1);

      if (!locked) return "gone";

      if (!inviter || !isOrgAdminRole(inviter.role)) {
        // Deleted, so the address can be invited again.
        await tx.delete(invitation).where(eq(invitation.id, invitationId));
        return "stale";
      }

      const [existing] = await tx
        .select({ id: member.id })
        .from(member)
        .where(and(eq(member.userId, userId), eq(member.organizationId, invite.organizationId)))
        .limit(1);

      if (!existing) {
        await tx.insert(member).values({
          id: crypto.randomUUID(),
          organizationId: invite.organizationId,
          userId,
          role: invitedRole,
          createdAt: new Date(),
        });
      }

      await tx
        .update(invitation)
        .set({ status: "accepted" })
        .where(and(eq(invitation.id, invitationId), eq(invitation.status, "pending")));
      return "accepted";
    });

    if (outcome === "gone") {
      return res.status(404).json({ error: "Invitation not found or already processed" });
    }
    if (outcome === "stale") {
      return res.status(403).json({ error: STALE_INVITATION });
    }

    // Joining is not enough: the session still has no active organisation, so
    // every org-scoped route answers 403 and the app looks broken to someone
    // who has just accepted a perfectly good invitation.
    try {
      await auth.api.setActiveOrganization({
        headers: new Headers(req.headers as Record<string, string>),
        body: { organizationId: invite.organizationId },
      });
    } catch (error) {
      // The membership is real either way; the client can still select the
      // organisation itself, so this must not fail the acceptance.
      logError("Could not set the active organization after accepting:", error, invite.organizationId);
    }

    res.json({ success: true, message: "Invitation accepted", organizationId: invite.organizationId });
  } catch (error) {
    sendRouteError(res, error, "POST /api/auth/invitations/accept", "Failed to accept invitation");
  }
});

// Lowercase letters, digits and inner hyphens, 1-64 characters.
const ORGANIZATION_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const MAX_OWNED_ORGANIZATIONS = 20;
const ORGANIZATION_NAME_MAX = 100;
const ORGANIZATION_LOGO_MAX = 2048;
const ORGANIZATION_METADATA_MAX = 4096;

// POST /api/auth/organization/create
//
// Owns the endpoint so a concurrent duplicate slug answers 400 instead of
// letting the organization_slug_unique violation escape Better Auth as a 500.
// Better Auth's own route is blocked in auth-surface-guard.ts.
router.post("/organization/create", express.json(), requireAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const slug = typeof body.slug === "string" ? body.slug.trim() : "";
    if (!name || !slug) {
      return res.status(400).json({
        code: "INVALID_ORGANIZATION",
        message: "Organization name and slug are required",
      });
    }
    if (!ORGANIZATION_SLUG_PATTERN.test(slug)) {
      return res.status(400).json({
        code: "INVALID_ORGANIZATION",
        message:
          "Organization slug may only contain lowercase letters, numbers and hyphens (1-64 characters)",
      });
    }

    const logo = typeof body.logo === "string" ? body.logo : null;
    const metadata =
      body.metadata === undefined
        ? null
        : typeof body.metadata === "string"
          ? body.metadata
          : JSON.stringify(body.metadata);

    if (
      name.length > ORGANIZATION_NAME_MAX ||
      (logo?.length ?? 0) > ORGANIZATION_LOGO_MAX ||
      (metadata?.length ?? 0) > ORGANIZATION_METADATA_MAX
    ) {
      return res.status(400).json({
        code: "INVALID_ORGANIZATION",
        message: `Organization name, logo and metadata are limited to ${ORGANIZATION_NAME_MAX}, ${ORGANIZATION_LOGO_MAX} and ${ORGANIZATION_METADATA_MAX} characters`,
      });
    }

    const slot = takeOrganizationSlot(req.userId!);
    if ("refusal" in slot) {
      res.set("Retry-After", String(slot.retryAfter));
      return res.status(429).json({ code: "TOO_MANY_REQUESTS", message: slot.refusal });
    }

    const created = await accountDb
      .transaction(async (tx) => {
        // Held until commit, so parallel requests cannot all read the same count.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${req.userId!}))`);
        // By ownership: being invited into other organisations does not use it up.
        const [{ owned }] = await tx
          .select({ owned: count() })
          .from(member)
          .where(and(eq(member.userId, req.userId!), eq(member.role, ORG_CREATOR_ROLE)));
        if (owned >= MAX_OWNED_ORGANIZATIONS) return "full" as const;

        const [org] = await tx
          .insert(organization)
          .values({
            id: crypto.randomUUID(),
            name,
            slug,
            logo,
            metadata,
            createdAt: new Date(),
          })
          .returning({
            id: organization.id,
            name: organization.name,
            slug: organization.slug,
            logo: organization.logo,
            createdAt: organization.createdAt,
            metadata: organization.metadata,
          });

        const [creator] = await tx
          .insert(member)
          .values({
            id: crypto.randomUUID(),
            organizationId: org.id,
            userId: req.userId!,
            role: ORG_CREATOR_ROLE,
            createdAt: new Date(),
          })
          .returning({
            id: member.id,
            organizationId: member.organizationId,
            userId: member.userId,
            role: member.role,
            createdAt: member.createdAt,
          });

        return { org, creator };
      })
      .catch((error) => {
        if (isUniqueViolation(error, "organization_slug_unique")) return null;
        throw error;
      });

    if (created === "full") {
      return res.status(403).json({
        code: "ORGANIZATION_LIMIT_REACHED",
        message: `You have reached the maximum of ${MAX_OWNED_ORGANIZATIONS} organizations`,
      });
    }

    if (!created) {
      return res.status(400).json({
        code: "ORGANIZATION_ALREADY_EXISTS",
        message: "Organization already exists",
      });
    }

    if (body.keepCurrentActiveOrganization !== true) {
      try {
        await auth.api.setActiveOrganization({
          headers: new Headers(req.headers as Record<string, string>),
          body: { organizationId: created.org.id },
        });
      } catch (error) {
        logError("Could not set the active organization after creating it:", error, created.org.id);
      }
    }

    res.json({
      ...created.org,
      metadata: parseJson(created.org.metadata),
      members: [created.creator],
    });
  } catch (error) {
    sendRouteError(res, error, "POST /api/auth/organization/create", "Failed to create organization");
  }
});

export default router;
