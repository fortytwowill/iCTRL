import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type InviteRole = "read_only" | "user" | "admin";

const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";

function buildCorsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || allowedOrigin || "*",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function jsonResponse(
  payload: Record<string, unknown>,
  corsHeaders: Record<string, string>,
  status = 200,
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isValidRole(role: string): role is InviteRole {
  return role === "read_only" || role === "user" || role === "admin";
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, cors, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(
        { success: false, code: "unauthorized", error: "Missing authorization header" },
        cors,
        401,
      );
    }

    const jwtMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const accessToken = jwtMatch ? jwtMatch[1].trim() : authHeader;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Authenticate user
    const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
    const user = userData.user;

    if (userError || !user || !user.email) {
      return jsonResponse(
        { success: false, code: "unauthorized", error: "Unauthorized - please log in again" },
        cors,
        401,
      );
    }

    // 2. Parse request body
    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      fullName?: string;
      preview?: boolean;
    };
    const token = body.token?.trim() || user.user_metadata?.invitation_token;
    const fullName = body.fullName?.trim() || null;
    const previewOnly = body.preview === true;

    if (!token) {
      return jsonResponse(
        { success: false, code: "invalid_request", error: "Invitation token is required" },
        cors,
        400,
      );
    }

    // 3. Look up invitation
    const { data: invitation, error: invitationError } = await adminClient
      .from("organization_invitations")
      .select(
        "id, organization_id, email, role, status, expires_at, invited_by, organizations(name)",
      )
      .eq("token", token)
      .single();

    if (invitationError || !invitation) {
      return jsonResponse(
        { success: false, code: "not_found", error: "Invitation not found" },
        cors,
        404,
      );
    }

    // 4. Validate email match
    if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
      return jsonResponse(
        {
          success: false,
          code: "forbidden",
          error: "This invitation does not match your account email",
        },
        cors,
        403,
      );
    }

    // 5. Check expiration
    if (
      invitation.status === "expired" ||
      (invitation.status === "pending" &&
        new Date(invitation.expires_at) < new Date())
    ) {
      return jsonResponse(
        { success: false, code: "expired", error: "This invitation has expired" },
        cors,
        410,
      );
    }

    const invitationRole: InviteRole = isValidRole(invitation.role)
      ? invitation.role
      : "read_only";
    const organizationName =
      (invitation.organizations as { name?: string } | null)?.name ??
      "Unknown Organization";

    // Resolve inviter name
    let invitedByName = "Organization Admin";
    if (invitation.invited_by) {
      const { data: inviterProfile } = await adminClient
        .from("profiles")
        .select("full_name")
        .eq("id", invitation.invited_by)
        .maybeSingle();
      if (inviterProfile?.full_name?.trim()) {
        invitedByName = inviterProfile.full_name.trim();
      }
    }

    // 6. Preview mode — return invitation details without accepting
    if (previewOnly) {
      return jsonResponse(
        {
          success: true,
          invitation: {
            id: invitation.id,
            email: invitation.email,
            role: invitationRole,
            status: invitation.status,
            organizationName,
            organizationId: invitation.organization_id,
            invitedByName,
          },
        },
        cors,
      );
    }

    // 7. Accept flow — fullName is required
    const resolvedFullName = fullName || null;
    if (!resolvedFullName) {
      return jsonResponse(
        {
          success: false,
          code: "invalid_request",
          error: "Full name is required to complete invitation",
        },
        cors,
        400,
      );
    }

    // 8. Confirm user email if not yet confirmed
    if (!user.email_confirmed_at) {
      const { error: confirmError } =
        await adminClient.auth.admin.updateUserById(user.id, {
          email_confirm: true,
        });
      if (confirmError) {
        console.error("Failed to confirm user email:", confirmError);
        return jsonResponse(
          { success: false, code: "internal_error", error: "Failed to confirm user email" },
          cors,
          500,
        );
      }
    }

    // 9. Create or update profile
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id, organization_id, role, full_name")
      .eq("id", user.id)
      .maybeSingle();

    if (!existingProfile) {
      const { error: insertError } = await adminClient
        .from("profiles")
        .insert({
          id: user.id,
          organization_id: invitation.organization_id,
          role: invitationRole,
          full_name: resolvedFullName,
        });

      if (insertError) {
        console.error("Failed to create profile:", insertError);
        return jsonResponse(
          { success: false, code: "internal_error", error: "Failed to create profile" },
          cors,
          500,
        );
      }
    } else {
      const { error: updateError } = await adminClient
        .from("profiles")
        .update({
          organization_id: invitation.organization_id,
          role: invitationRole,
          full_name: resolvedFullName,
        })
        .eq("id", user.id);

      if (updateError) {
        console.error("Failed to update profile:", updateError);
        return jsonResponse(
          { success: false, code: "internal_error", error: "Failed to update profile" },
          cors,
          500,
        );
      }
    }

    // 10. Mark all pending invitations for this email+org as accepted
    const { error: updateInvError } = await adminClient
      .from("organization_invitations")
      .update({ status: "accepted", updated_at: new Date().toISOString() })
      .eq("organization_id", invitation.organization_id)
      .eq("status", "pending")
      .ilike("email", invitation.email);

    if (updateInvError) {
      console.error("Failed to mark invitation as accepted:", updateInvError);
      return jsonResponse(
        { success: false, code: "internal_error", error: "Failed to mark invitation as accepted" },
        cors,
        500,
      );
    }

    // 11. Clear invitation metadata from auth user
    const metadata = user.user_metadata ?? {};
    const cleanedMetadata = { ...metadata };
    delete cleanedMetadata.invited_org_id;
    delete cleanedMetadata.invited_org_name;
    delete cleanedMetadata.invited_role;
    delete cleanedMetadata.invitation_token;
    delete cleanedMetadata.invited_by_user_id;
    delete cleanedMetadata.invited_by_name;
    cleanedMetadata.full_name = resolvedFullName;

    await adminClient.auth.admin.updateUserById(user.id, {
      user_metadata: cleanedMetadata,
    });

    await captureServerEvent({
      event: "invitation_accepted",
      distinctId: user.id,
      actorUserId: user.id,
      organizationId: invitation.organization_id,
      functionName: "accept-invitation",
      dedupeKey: `accept-invitation:${invitation.id}:invitation_accepted`,
      properties: {
        invitationId: invitation.id,
        role: invitationRole,
      },
    });

    return jsonResponse(
      {
        success: true,
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitationRole,
          status: "accepted",
          organizationName,
          organizationId: invitation.organization_id,
          invitedByName,
        },
      },
      cors,
    );
  } catch (error) {
    console.error("accept-invitation error:", error);
    return jsonResponse(
      { success: false, code: "internal_error", error: (error as Error).message },
      buildCorsHeaders(req.headers.get("origin")),
      500,
    );
  }
});
