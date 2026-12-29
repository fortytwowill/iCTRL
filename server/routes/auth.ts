import { Router, type NextFunction, type Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { and, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { accountDb } from "../db/index.js";
import { member, organization, user as userTable } from "../db/schema.js";
import { membershipOf, requireAuth, type AuthRequest } from "../lib/auth-middleware.js";
import { logError } from "../lib/error-reporting.js";
import { RequestError } from "../lib/errors.js";
import { acceptInvitation, previewInvitation } from "../lib/invitations.js";
import { jsonBody } from "../lib/nul-byte-guard.js";
import { isStoredCreatorRole } from "../lib/org-roles.js";
import { takeOrganizationSlot } from "../lib/rate-limit.js";
import { parseBody, toRouteParam } from "../lib/request-values.js";
import { sendRouteError } from "../lib/route-errors.js";
import { isUniqueViolation } from "../lib/unique-violation.js";
import { requireVerifiedEmail } from "../lib/verified-email.js";
import { auth } from "../src/auth/index.js";
import { labelFormatSchema } from "../../shared/label-format.js";
import { LANGUAGES } from "../../shared/languages.js";
import {
  ORGANIZATION_NAME_MAX,
  ORGANIZATION_SLUG_MAX,
  ORGANIZATION_SLUG_PATTERN,
  TEXT_LIMITS,
} from "../../shared/limits.js";
import { ORG_CREATOR_ROLE } from "../../shared/org-roles.js";

/**
 * The application's own routes under /api/auth. A request that matches none falls through to
 * the Better Auth handler mounted after this router, which reads the raw body, so the JSON
 * parser sits on the single routes and never on the router.
 *
 * The /organization routes answer in Better Auth's shape (`code`, `message`), because its
 * browser client calls them.
 */
const router = Router();

/** Text columns can hold JSON that no longer parses; it reads as absent. */
function parseJson(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * Opens an organisation the caller has just joined or created. A failure is only logged: the
 * membership is real, and the client can select the organisation itself.
 */
async function openOrganization(req: AuthRequest, organizationId: string): Promise<void> {
  try {
    await auth.api.setActiveOrganization({
      headers: fromNodeHeaders(req.headers),
      body: { organizationId },
    });
  } catch (error) {
    logError("Could not set the active organization:", error, organizationId);
  }
}

/**
 * Better Auth clears the session's active organisation before it checks membership, so a
 * refused switch would leave the caller with none. A non-member is refused here; a member
 * falls through to Better Auth, which reads the parsed `req.body` when the stream is consumed.
 */
router.post("/organization/set-active", jsonBody(), requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { organizationId, organizationSlug }: Record<string, unknown> = req.body ?? {};
    let id: string | undefined;
    if (typeof organizationId === "string" && organizationId) {
      id = organizationId;
    } else if (typeof organizationSlug === "string") {
      const [row] = await accountDb
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.slug, organizationSlug))
        .limit(1);
      id = row?.id;
    } else {
      res.status(400).json({
        code: "INVALID_ORGANIZATION",
        message: "organizationId or organizationSlug is required",
      });
      return;
    }

    // A slug nobody uses gets the same answer as an organisation the caller is not in.
    if (!id || !(await membershipOf(req.userId!, id))) {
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

router.get("/me", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { organizationId } = req;

    const [[profile], [currentOrg], membership] = await Promise.all([
      accountDb
        .select({
          id: userTable.id,
          name: userTable.name,
          email: userTable.email,
          image: userTable.image,
          label_format: userTable.labelFormat,
          language: userTable.language,
        })
        .from(userTable)
        .where(eq(userTable.id, userId))
        .limit(1),
      organizationId
        ? accountDb
            .select({ id: organization.id, name: organization.name })
            .from(organization)
            .where(eq(organization.id, organizationId))
            .limit(1)
        : [],
      organizationId ? membershipOf(userId, organizationId) : undefined,
    ]);

    res.json({
      user: profile
        ? {
            id: profile.id,
            name: profile.name,
            email: profile.email,
            image: profile.image,
            labelFormat: parseJson(profile.label_format),
            language: profile.language,
          }
        : null,
      // A removed member's session keeps the organisation's id; they are not told its name.
      organization: (membership && currentOrg) ?? null,
      membership: membership
        ? { id: membership.id, organization_id: organizationId, user_id: userId, role: membership.role }
        : null,
    });
  } catch (error) {
    sendRouteError(res, error, "GET /api/auth/me", "Failed to fetch profile");
  }
});

const profileUpdateSchema = z.object({
  language: z.enum(LANGUAGES).optional(),
  name: z.string().trim().min(1, "Display name cannot be empty").max(TEXT_LIMITS.name).optional(),
  image: z.string().max(TEXT_LIMITS.description).nullable().optional(),
  labelFormat: labelFormatSchema.nullable().optional(),
});

router.patch("/profile", jsonBody(), requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { labelFormat, ...fields } = parseBody(profileUpdateSchema, req.body);
    const updates: Partial<typeof userTable.$inferInsert> = fields;
    if (labelFormat !== undefined) updates.labelFormat = labelFormat && JSON.stringify(labelFormat);
    if (Object.keys(updates).length === 0) throw new RequestError("No supported fields to update");

    const [updated] = await accountDb
      .update(userTable)
      .set(updates)
      .where(eq(userTable.id, req.userId!))
      .returning({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        image: userTable.image,
        label_format: userTable.labelFormat,
      });
    if (!updated) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const { label_format, ...user } = updated;
    res.json({ user: { ...user, labelFormat: parseJson(label_format) } });
  } catch (error) {
    sendRouteError(res, error, "PATCH /api/auth/profile", "Failed to update profile");
  }
});

router.get("/invitations/:id", requireAuth, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const preview = await previewInvitation(req.user!.email, toRouteParam(req.params.id));
    if ("error" in preview) {
      res.status(preview.status).json({ error: preview.error });
      return;
    }
    res.json(preview);
  } catch (error) {
    sendRouteError(res, error, "GET /api/auth/invitations/:id", "Failed to read invitation");
  }
});

router.post("/invitations/accept", jsonBody(), requireAuth, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const invitationId: unknown = req.body?.invitationId;
    if (!invitationId || typeof invitationId !== "string") throw new RequestError("Invitation ID is required");

    const accepted = await acceptInvitation(req.user!, invitationId);
    if ("error" in accepted) {
      res.status(accepted.status).json({ error: accepted.error });
      return;
    }

    const { organizationId } = accepted;
    await openOrganization(req, organizationId);
    res.json({ success: true, message: "Invitation accepted", organizationId });
  } catch (error) {
    sendRouteError(res, error, "POST /api/auth/invitations/accept", "Failed to accept invitation");
  }
});

const MAX_OWNED_ORGANIZATIONS = 20;
const ORGANIZATION_LOGO_MAX = 2048;
const ORGANIZATION_METADATA_MAX = 4096;

// Better Auth's own route is blocked in auth-surface-guard.ts: it answers a slug taken at the
// same moment with a 500, and has none of the limits below.
router.post("/organization/create", jsonBody(), requireAuth, requireVerifiedEmail, async (req: AuthRequest, res: Response) => {
  try {
    const body: Record<string, unknown> = req.body ?? {};
    const refuse = (status: number, code: string, message: string) => {
      res.status(status).json({ code, message });
    };

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const slug = typeof body.slug === "string" ? body.slug.trim() : "";
    if (!name || !slug) {
      return refuse(400, "INVALID_ORGANIZATION", "Organization name and slug are required");
    }
    if (!ORGANIZATION_SLUG_PATTERN.test(slug)) {
      return refuse(
        400,
        "INVALID_ORGANIZATION",
        `Organization slug may only contain lowercase letters, numbers and hyphens (1-${ORGANIZATION_SLUG_MAX} characters)`,
      );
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
      return refuse(
        400,
        "INVALID_ORGANIZATION",
        `Organization name, logo and metadata are limited to ${ORGANIZATION_NAME_MAX}, ${ORGANIZATION_LOGO_MAX} and ${ORGANIZATION_METADATA_MAX} characters`,
      );
    }

    const slot = takeOrganizationSlot(req.userId!);
    if ("refusal" in slot) {
      res.set("Retry-After", String(slot.retryAfter));
      return refuse(429, "TOO_MANY_REQUESTS", slot.refusal);
    }

    const created = await accountDb.transaction(async (tx) => {
      // Held until commit, so parallel requests cannot all read the same count.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${req.userId!}))`);
      // By ownership: being invited into other organisations does not use it up.
      const [{ owned }] = await tx
        .select({ owned: count() })
        .from(member)
        .where(and(eq(member.userId, req.userId!), isStoredCreatorRole(member.role)));
      if (owned >= MAX_OWNED_ORGANIZATIONS) return undefined;

      const [org] = await tx
        .insert(organization)
        .values({ id: crypto.randomUUID(), name, slug, logo, metadata, createdAt: new Date() })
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
    });
    if (!created) {
      return refuse(
        403,
        "ORGANIZATION_LIMIT_REACHED",
        `You have reached the maximum of ${MAX_OWNED_ORGANIZATIONS} organizations`,
      );
    }

    const { org, creator } = created;
    if (body.keepCurrentActiveOrganization !== true) await openOrganization(req, org.id);
    res.json({ ...org, metadata: parseJson(org.metadata), members: [creator] });
  } catch (error) {
    if (isUniqueViolation(error, "organization_slug_unique")) {
      res.status(400).json({ code: "ORGANIZATION_ALREADY_EXISTS", message: "Organization already exists" });
      return;
    }
    sendRouteError(res, error, "POST /api/auth/organization/create", "Failed to create organization");
  }
});

export default router;
