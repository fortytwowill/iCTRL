import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type InviteRole = "read_only" | "user" | "admin" | "master_admin";

const configuredOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const allowedOrigins = configuredOrigin
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

function resolveAllowedOrigin(req: Request) {
  if (allowedOrigins.includes("*")) return "*";
  const origin = (req.headers.get("origin") ?? "").trim().replace(/\/+$/, "");
  if (!origin) return "";
  return allowedOrigins.includes(origin) ? origin : "";
}

function corsHeaders(req: Request) {
  const allowOrigin = resolveAllowedOrigin(req);
  return {
    ...(allowOrigin ? { "Access-Control-Allow-Origin": allowOrigin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(payload: Record<string, unknown>, req: Request, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function errorResponse(
  req: Request,
  status: number,
  code: string,
  error: string,
  stage?: "lookup" | "validation" | "profile" | "invitation_update"
) {
  return jsonResponse({ success: false, code, error, ...(stage ? { stage } : {}) }, req, status);
}

function isValidRole(role: string): role is InviteRole {
  return role === "read_only" || role === "user" || role === "admin" || role === "master_admin";
}

function maskToken(token: string | null | undefined) {
  if (!token) return null;
  if (token.length <= 8) return token;
  return `${token.slice(0, 4)}...${token.slice(-4)}`;
}

function logEvent(event: string, payload: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...payload }));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (req.method !== "POST") {
    return errorResponse(req, 405, "invalid_request", "Method not allowed");
  }

  let failureStage: "lookup" | "validation" | "profile" | "invitation_update" | undefined;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return errorResponse(req, 500, "internal_error", "Missing Supabase environment variables", "lookup");
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return errorResponse(req, 401, "unauthorized", "Missing authorization header", "validation");
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData.user;

    if (userError || !user || !user.email) {
      return errorResponse(req, 401, "unauthorized", "Unauthorized - please log in again", "validation");
    }

    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      fullName?: string;
      preview?: boolean;
    };
    const token = body.token?.trim() || user.user_metadata?.invitation_token;
    const fullName = body.fullName?.trim() || null;
    const previewOnly = body.preview === true;

    logEvent("accept_invitation_request", {
      previewOnly,
      userId: user.id,
      email: user.email,
      token: maskToken(token),
    });

    if (!token) {
      return errorResponse(req, 400, "invalid_request", "Invitation token is required", "validation");
    }

    failureStage = "lookup";
    const { data: invitation, error: invitationError } = await supabaseAdmin
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at, organizations(name)")
      .eq("token", token)
      .single();

    if (invitationError || !invitation) {
      logEvent("accept_invitation_not_found", {
        userId: user.id,
        email: user.email,
        token: maskToken(token),
      });
      return errorResponse(req, 404, "not_found", "Invitation not found", "lookup");
    }

    logEvent("accept_invitation_invitation_loaded", {
      invitationId: invitation.id,
      userId: user.id,
      invitationStatus: invitation.status,
      previewOnly,
    });

    failureStage = "validation";
    const invitationEmail = invitation.email.toLowerCase();
    if (invitationEmail !== user.email.toLowerCase()) {
      logEvent("accept_invitation_email_mismatch", {
        invitationId: invitation.id,
        userId: user.id,
        accountEmail: user.email,
        invitationEmail: invitation.email,
      });
      return errorResponse(req, 403, "forbidden", "This invitation does not match your account email", "validation");
    }

    if (invitation.status === "expired") {
      return errorResponse(req, 410, "expired", "This invitation has expired", "validation");
    }

    if (invitation.status === "pending" && new Date(invitation.expires_at) < new Date()) {
      return errorResponse(req, 410, "expired", "This invitation has expired", "validation");
    }

    const invitationRole = isValidRole(invitation.role) ? invitation.role : "read_only";
    const organizationName =
      (invitation.organizations as { name?: string } | null)?.name ?? "Unknown Organization";

    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, organization_id, role, full_name")
      .eq("id", user.id)
      .maybeSingle();

    const profileProvisioned = Boolean(
      existingProfile &&
        existingProfile.organization_id === invitation.organization_id &&
        existingProfile.role === invitationRole
    );

    if (previewOnly) {
      logEvent("accept_invitation_preview", {
        invitationId: invitation.id,
        userId: user.id,
        invitationStatus: invitation.status,
        profileProvisioned,
      });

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
          },
          account: {
            hasFullName: Boolean(existingProfile?.full_name?.trim()),
            profileProvisioned,
          },
          alreadyAccepted: invitation.status === "accepted",
          finalized: invitation.status === "accepted" && Boolean(existingProfile?.full_name?.trim()),
        },
        req
      );
    }

    const resolvedFullName = fullName ?? existingProfile?.full_name?.trim() ?? null;
    if (!resolvedFullName) {
      return errorResponse(req, 400, "invalid_request", "Full name is required to complete invitation", "validation");
    }

    let reconciled = false;
    failureStage = "profile";

    if (!existingProfile) {
      const { error: insertProfileError } = await supabaseAdmin
        .from("profiles")
        .insert({
          id: user.id,
          organization_id: invitation.organization_id,
          role: invitationRole,
          full_name: resolvedFullName,
        });

      if (insertProfileError) {
        return errorResponse(req, 500, "internal_error", "Failed to create profile", "profile");
      }
      reconciled = true;
      logEvent("accept_invitation_profile_created", {
        invitationId: invitation.id,
        userId: user.id,
      });
    } else {
      const needsProfileUpdate =
        existingProfile.organization_id !== invitation.organization_id ||
        existingProfile.role !== invitationRole ||
        existingProfile.full_name?.trim() !== resolvedFullName;

      if (needsProfileUpdate) {
        const { error: updateProfileError } = await supabaseAdmin
          .from("profiles")
          .update({
            organization_id: invitation.organization_id,
            role: invitationRole,
            full_name: resolvedFullName,
          })
          .eq("id", user.id);

        if (updateProfileError) {
          return errorResponse(req, 500, "internal_error", "Failed to update profile", "profile");
        }
        reconciled = true;
        logEvent("accept_invitation_profile_updated", {
          invitationId: invitation.id,
          userId: user.id,
        });
      } else {
        logEvent("accept_invitation_profile_unchanged", {
          invitationId: invitation.id,
          userId: user.id,
        });
      }
    }

    failureStage = "invitation_update";
    if (invitation.status !== "accepted") {
      const { error: updateInvitationError } = await supabaseAdmin
        .from("organization_invitations")
        .update({
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", invitation.id);

      if (updateInvitationError) {
        return errorResponse(req, 500, "internal_error", "Failed to mark invitation as accepted", "invitation_update");
      }
      reconciled = true;
      logEvent("accept_invitation_marked_accepted", {
        invitationId: invitation.id,
        userId: user.id,
      });
    } else {
      logEvent("accept_invitation_already_accepted", {
        invitationId: invitation.id,
        userId: user.id,
      });
    }

    logEvent("accept_invitation_success", {
      invitationId: invitation.id,
      userId: user.id,
      alreadyAccepted: invitation.status === "accepted",
      reconciled,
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
        },
        account: {
          hasFullName: Boolean(resolvedFullName),
          profileProvisioned: true,
        },
        reconciled,
        alreadyAccepted: invitation.status === "accepted",
        finalized: true,
      },
      req
    );
  } catch (error) {
    console.error("accept-invitation error:", error);
    logEvent("accept_invitation_error", {
      stage: failureStage ?? "lookup",
      error: (error as Error).message,
    });
    return errorResponse(req, 500, "internal_error", (error as Error).message, failureStage ?? "lookup");
  }
});
