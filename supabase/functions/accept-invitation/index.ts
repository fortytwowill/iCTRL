import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type InviteRole = "read_only" | "user" | "admin" | "master_admin";

const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(payload: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errorResponse(status: number, code: string, error: string) {
  return jsonResponse({ success: false, code, error }, status);
}

function isValidRole(role: string): role is InviteRole {
  return role === "read_only" || role === "user" || role === "admin" || role === "master_admin";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return errorResponse(405, "invalid_request", "Method not allowed");
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return errorResponse(500, "internal_error", "Missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return errorResponse(401, "unauthorized", "Missing authorization header");
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const user = userData.user;

    if (userError || !user || !user.email) {
      return errorResponse(401, "unauthorized", "Unauthorized - please log in again");
    }

    const body = await req.json().catch(() => ({})) as { token?: string; fullName?: string };
    const token = body.token?.trim() || user.user_metadata?.invitation_token;
    const fullName = body.fullName?.trim() || null;

    if (!token) {
      return errorResponse(400, "invalid_request", "Invitation token is required");
    }

    const { data: invitation, error: invitationError } = await supabaseAdmin
      .from("organization_invitations")
      .select("id, organization_id, email, role, status, expires_at, organizations(name)")
      .eq("token", token)
      .single();

    if (invitationError || !invitation) {
      return errorResponse(404, "not_found", "Invitation not found");
    }

    const invitationEmail = invitation.email.toLowerCase();
    if (invitationEmail !== user.email.toLowerCase()) {
      return errorResponse(403, "forbidden", "This invitation does not match your account email");
    }

    if (invitation.status === "expired") {
      return errorResponse(410, "expired", "This invitation has expired");
    }

    if (invitation.status === "pending" && new Date(invitation.expires_at) < new Date()) {
      return errorResponse(410, "expired", "This invitation has expired");
    }

    const invitationRole = isValidRole(invitation.role) ? invitation.role : "read_only";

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
          full_name: fullName,
        });

      if (insertProfileError) {
        return errorResponse(500, "internal_error", "Failed to create profile");
      }
    } else {
      const { error: updateProfileError } = await supabaseAdmin
        .from("profiles")
        .update({
          organization_id: invitation.organization_id,
          role: invitationRole,
          ...(fullName ? { full_name: fullName } : {}),
        })
        .eq("id", user.id);

      if (updateProfileError) {
        return errorResponse(500, "internal_error", "Failed to update profile");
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
        return errorResponse(500, "internal_error", "Failed to mark invitation as accepted");
      }
    }

    const organizationName = (invitation.organizations as { name?: string } | null)?.name ?? "Unknown Organization";

    return jsonResponse({
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitationRole,
        organizationName,
      },
    });
  } catch (error) {
    console.error("accept-invitation error:", error);
    return errorResponse(500, "internal_error", (error as Error).message);
  }
});
