import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type InviteRole = "read_only" | "user" | "admin";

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

function jsonResponse(
  payload: Record<string, unknown>,
  req: Request,
  status = 200,
) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function errorResponse(req: Request, status: number, code: string, error: string) {
  console.log("send-invitation outcome", code, "status", status);
  return jsonResponse({ success: false, code, error }, req, status);
}

function isValidRole(value: string): value is InviteRole {
  return value === "read_only" || value === "user" || value === "admin";
}

/**
 * Decode a JWT and extract the payload without verification.
 * The Edge Runtime has already verified the JWT before the request reaches us.
 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = parts[1];
    const decoded = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(decoded);
  } catch (e) {
    console.error("Failed to decode JWT:", e);
    return null;
  }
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
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      return errorResponse(req, 500, "internal_error", "Missing Supabase environment variables");
    }

    const authHeader = req.headers.get("Authorization");
    
    console.log("send-invitation request headers:", {
      hasAuthHeader: !!authHeader,
      authHeaderPrefix: authHeader ? authHeader.substring(0, 20) + "..." : null,
    });
    
    if (!authHeader) {
      return errorResponse(req, 401, "unauthorized", "Missing authorization header");
    }

    // Extract the token from "Bearer <token>"
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) {
      return errorResponse(req, 401, "unauthorized", "Invalid authorization header format");
    }

    // Decode the JWT to get the user ID
    // The Edge Runtime has already validated the JWT signature
    const jwtPayload = decodeJwtPayload(token);
    if (!jwtPayload) {
      return errorResponse(req, 401, "unauthorized", "Invalid JWT format");
    }

    const userId = jwtPayload.sub as string;
    const userRole = jwtPayload.role as string;
    
    if (!userId) {
      console.error("JWT missing sub claim:", jwtPayload);
      return errorResponse(req, 401, "unauthorized", "JWT missing subject");
    }

    if (userRole !== "authenticated") {
      console.error("JWT role not authenticated:", userRole);
      return errorResponse(req, 401, "unauthorized", "User is not authenticated");
    }

    console.log("send-invitation auth_user_id", userId, "role", userRole);

    // Admin client for all DB operations
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Verify the user exists using admin API (more reliable than getUser())
    const { data: { user }, error: userError } = await supabaseAdmin.auth.admin.getUserById(userId);
    
    if (userError || !user) {
      console.error("Failed to get user by ID:", userError);
      return errorResponse(req, 401, "unauthorized", "User not found");
    }

    const body = await req.json().catch(() => null) as { email?: string; role?: string } | null;
    const email = body?.email?.trim().toLowerCase();
    const role = body?.role?.trim();

    if (!email || !role || !isValidRole(role)) {
      return errorResponse(req, 400, "invalid_request", "Email and role are required");
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("organization_id, role")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return errorResponse(req, 404, "invalid_request", "Profile not found");
    }

    if (profile.role !== "master_admin") {
      return errorResponse(req, 403, "forbidden", "Only master admins can send invitations");
    }

    const { data: org, error: orgError } = await supabaseAdmin
      .from("organizations")
      .select("id, name")
      .eq("id", profile.organization_id)
      .single();

    if (orgError || !org) {
      return errorResponse(req, 404, "invalid_request", "Organization not found");
    }

    const invitationToken = crypto.randomUUID();
    const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
    const redirectUrl = `${siteUrl}/accept-invitation?token=${invitationToken}`;

    const { data: insertedInvitation, error: insertError } = await supabaseAdmin
      .from("organization_invitations")
      .insert({
        organization_id: profile.organization_id,
        invited_by: user.id,
        email,
        token: invitationToken,
        role,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();

    if (insertError || !insertedInvitation) {
      const isDuplicatePendingInvite = insertError?.code === "23505";
      if (isDuplicatePendingInvite) {
        const { data: existingInvite } = await supabaseAdmin
          .from("organization_invitations")
          .select("id")
          .eq("organization_id", profile.organization_id)
          .eq("email", email)
          .eq("status", "pending")
          .maybeSingle();

        console.log("send-invitation outcome", "already_pending", "status", 200);
        return jsonResponse({
          success: true,
          code: "already_pending",
          message: "Invitation already pending for this email",
          invitationId: existingInvite?.id,
        }, req);
      }
      return errorResponse(req, 500, "internal_error", "Failed to create invitation record");
    }

    const { error: inviteError } = await supabaseAdmin.auth.admin.inviteUserByEmail(
      email,
      {
        redirectTo: redirectUrl,
        data: {
          organization_id: profile.organization_id,
          organization_name: org.name,
          invited_role: role,
          invitation_token: invitationToken,
        },
      },
    );

    if (inviteError) {
      const isAlreadyRegistered =
        inviteError.message.includes("already been registered") ||
        inviteError.message.includes("already exists");

      if (isAlreadyRegistered) {
        // Delete the invitation only when the user is truly already registered
        // (they would need a different flow to join the org).
        await supabaseAdmin
          .from("organization_invitations")
          .delete()
          .eq("id", insertedInvitation.id);

        return errorResponse(
          req,
          409,
          "already_exists",
          "A user with this email already exists. Please use a different email address.",
        );
      }

      // For transient errors (SMTP, rate limit, etc.) keep the invitation
      // record so it still appears in the pending list and can be re-sent.
      console.log("send-invitation email_send_failed:", inviteError.message);
      return jsonResponse({
        success: true,
        code: "email_failed",
        message: `Invitation saved but email delivery failed: ${inviteError.message}. The invitation is visible in Pending Invitations.`,
        invitationId: insertedInvitation.id,
      }, req);
    }

    return jsonResponse({
      success: true,
      code: "sent",
      message: `Invitation sent to ${email}`,
      invitationId: insertedInvitation.id,
    }, req);
  } catch (error) {
    console.error("send-invitation error:", error);
    return errorResponse(req, 500, "internal_error", (error as Error).message);
  }
});
