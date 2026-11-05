import express, { Router } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { invitation, member, organization, user as userTable } from '../db/schema.js';
import { requireAuth, type AuthRequest } from '../lib/auth-middleware.js';
import { isAssignableOrgRole } from '../lib/org-roles.js';
import { auth } from '../src/auth/index.js';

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
 * They were written against libsql's `db.execute({ sql, args })` with `?`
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

// GET /api/auth/me — the caller, their active organisation, and their membership
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const orgId = req.organizationId;

    const [profile] = await db
      .select({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        image: userTable.image,
        role: userTable.role,
        label_format: userTable.labelFormat,
      })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);

    // A user who has not joined or created an organisation yet is a normal
    // state, not an error: the client routes them to accept an invitation.
    const [currentOrg] = orgId
      ? await db
          .select({ id: organization.id, name: organization.name })
          .from(organization)
          .where(eq(organization.id, orgId))
          .limit(1)
      : [];

    const [currentMember] = orgId
      ? await db
          .select({
            id: member.id,
            organization_id: member.organizationId,
            user_id: member.userId,
            role: member.role,
          })
          .from(member)
          .where(and(eq(member.userId, userId), eq(member.organizationId, orgId)))
          .limit(1)
      : [];

    res.json({
      user: profile
        ? {
            id: profile.id,
            name: profile.name,
            email: profile.email,
            image: profile.image,
            labelFormat: parseJson(profile.label_format),
            isPlatformAdmin: profile.role === 'platform_admin',
          }
        : null,
      organization: currentOrg ?? null,
      membership: currentMember ?? null,
    });
  } catch (error) {
    console.error('GET /auth/me error:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// PATCH /api/auth/profile — display name, avatar, and label geometry
router.patch('/profile', express.json(), requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { name, image, labelFormat } = req.body ?? {};

    const updates: Partial<typeof userTable.$inferInsert> = {};
    if (typeof name === 'string') updates.name = name.trim();
    if (typeof image === 'string' || image === null) updates.image = image;
    // Stored as text, so it round-trips through JSON on the way in and out.
    if (labelFormat !== undefined) {
      updates.labelFormat = labelFormat === null ? null : JSON.stringify(labelFormat);
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No supported fields to update' });
    }

    const [updated] = await db
      .update(userTable)
      .set(updates)
      .where(eq(userTable.id, userId))
      .returning({
        id: userTable.id,
        name: userTable.name,
        email: userTable.email,
        image: userTable.image,
        label_format: userTable.labelFormat,
      });

    if (!updated) return res.status(404).json({ error: 'User not found' });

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
    console.error('PATCH /auth/profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// POST /api/auth/invitations/accept
router.post('/invitations/accept', express.json(), requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const { invitationId } = req.body ?? {};

    if (!invitationId || typeof invitationId !== 'string') {
      return res.status(400).json({ error: 'Invitation ID is required' });
    }

    const [invite] = await db
      .select()
      .from(invitation)
      .where(and(eq(invitation.id, invitationId), eq(invitation.status, 'pending')))
      .limit(1);

    if (!invite) {
      return res.status(404).json({ error: 'Invitation not found or already processed' });
    }

    // An invitation is addressed to exactly one email. Without this check any
    // authenticated caller holding a pending invitation id could join the
    // invited organization at the invited role.
    const inviteEmail = (invite.email ?? '').trim().toLowerCase();
    const callerEmail = (req.user!.email ?? '').trim().toLowerCase();
    if (!inviteEmail || inviteEmail !== callerEmail) {
      return res
        .status(403)
        .json({ error: 'This invitation was issued to a different account' });
    }

    if (invite.expiresAt && new Date(invite.expiresAt) < new Date()) {
      return res.status(410).json({ error: 'This invitation has expired' });
    }

    // The invited role is written straight to `member.role` below, so it has to
    // be a role an administrator could actually have handed out.
    //
    // `POST /api/invitations` already checks that, but it is not the only writer
    // of an `invitation` row: better-auth's organization plugin is mounted
    // wholesale in server/index.ts, and its own `invite-member` accepts that
    // plugin's vocabulary (`owner`, `admin`, `member`), refusing only the
    // configured `creatorRole`. An `owner` invitation issued there and redeemed
    // here would land the caller in ORG_ADMIN_ROLES, which is an escalation past
    // anything this product offers. A missing role stays the ordinary default.
    const invitedRole = invite.role ?? 'user';
    if (!isAssignableOrgRole(invitedRole)) {
      // Left pending on purpose: consuming it would discard the evidence and
      // burn a link an administrator may still want to inspect or cancel.
      console.error(
        'Refused invitation %s: role %j is not assignable',
        invitationId,
        invite.role,
      );
      return res
        .status(403)
        .json({ error: 'This invitation is not valid for this organization' });
    }

    // Joining and marking the invitation used must not come apart: a membership
    // without a consumed invitation lets the same link be redeemed again.
    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: member.id })
        .from(member)
        .where(
          and(eq(member.userId, userId), eq(member.organizationId, invite.organizationId)),
        )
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
        .set({ status: 'accepted' })
        .where(eq(invitation.id, invitationId));
    });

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
      console.error('Could not set the active organization after accepting:', error);
    }

    res.json({ success: true, message: 'Invitation accepted', organizationId: invite.organizationId });
  } catch (error) {
    console.error('POST /auth/invitations/accept error:', error);
    res.status(500).json({ error: 'Failed to accept invitation' });
  }
});

export default router;
