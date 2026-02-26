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

function errorResponse(req: Request, status: number, code: string, error: string) {
  return jsonResponse({ success: false, code, error }, req, status);
}

function isValidRole(role: string): role is InviteRole {
  return role === "read_only" || role === "user" || role === "admin" || role === "master_admin";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (req.method !== "POST") {
    return errorResponse(req, 405, "invalid_request", "Method not allowed");
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return errorResponse(req, 500, "internal_error", "Missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return errorResponse(req, 401, "unauthorized", "Missing authorization header");
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData.user;

    if (userError || !user || !user.email) {
      return errorResponse(req, 401, "unauthorized", "Unauthorized - please log in again");
    }

    const body = await req.json().catch(() => ({})) as { token?: string; fullName?: string; preview?: boolean };
    const token = body.token?.trim() || user.user_metadata?.invitation_token;
    const fullName = body.fullName?.trim() || null;
    const previewOnly = body.preview === true;

    if (!token) {
      return errorResponse(req, 400, "invalid_request", "Invitation token is required");
    }

    const { data: invitation, error: invitationError } = await supabaseAdmin
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at, organizations(name)")
      .eq("token", token)
      .single();

    if (invitationError || !invitation) {
      return errorResponse(req, 404, "not_found", "Invitation not found");
    }

    const invitationEmail = invitation.email.toLowerCase();
    if (invitationEmail !== user.email.toLowerCase()) {
      return errorResponse(req, 403, "forbidden", "This invitation does not match your account email");
    }

    if (invitation.status === "expired") {
      return errorResponse(req, 410, "expired", "This invitation has expired");
    }

    if (invitation.status === "pending" && new Date(invitation.expires_at) < new Date()) {
      return errorResponse(req, 410, "expired", "This invitation has expired");
    }

    const invitationRole = isValidRole(invitation.role) ? invitation.role : "read_only";
    const organizationName = (invitation.organizations as { name?: string } | null)?.name ?? "Unknown Organization";

    if (previewOnly) {
      const { data: existingProfile } = await supabaseAdmin
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();

      return jsonResponse({
        success: true,
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitationRole,
          status: invitation.status,
          organizationName,
        },
        account: {
          hasFullName: Boolean(existingProfile?.full_name?.trim()),
        },
      }, req);
    }

    if (!fullName) {
      return errorResponse(req, 400, "invalid_request", "Full name is required to complete invitation");
    }

    const { data: authUserRow, error: authUserError } = await supabaseAdmin
      .schema("auth")
      .from("users")
      .select("email_confirmed_at")
      .eq("id", user.id)
      .maybeSingle();

    if (authUserError || !authUserRow) {
      return errorResponse(req, 500, "internal_error", "Failed to verify account confirmation status");
    }

    if (!authUserRow.email_confirmed_at) {
      return errorResponse(req, 409, "email_unconfirmed", "Please confirm your email before completing invitation");
    }

    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, organization_id, role")
      .eq("id", user.id)
      .maybeSingle();

    if (!existingProfile) {
      const { error: insertProfileError } = await supabaseAdmin
        .from("profiles")
        .insert({
          id: user.id,
          organization_id: invitation.organization_id,
          role: invitationRole,
          full_name: fullName.trim(),
        });

      if (insertProfileError) {
        return errorResponse(req, 500, "internal_error", "Failed to create profile");
      }
    } else {
      const { error: updateProfileError } = await supabaseAdmin
        .from("profiles")
        .update({
          organization_id: invitation.organization_id,
          role: invitationRole,
          full_name: fullName.trim(),
        })
        .eq("id", user.id);

      if (updateProfileError) {
        return errorResponse(req, 500, "internal_error", "Failed to update profile");
      }
    }

    if (invitation.status === "pending") {
      const { error: updateInvitationError } = await supabaseAdmin
        .from("organization_invitations")
        .update({
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", invitation.id);

      if (updateInvitationError) {
        return errorResponse(req, 500, "internal_error", "Failed to mark invitation as accepted");
      }
    }

    return jsonResponse({
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitationRole,
        status: "accepted",
        organizationName,
      },
    }, req);
  } catch (error) {
    console.error("accept-invitation error:", error);
    return errorResponse(req, 500, "internal_error", (error as Error).message);
  }
});
