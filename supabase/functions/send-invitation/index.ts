import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type InviteRole = "read_only" | "user" | "admin";

const configuredOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const allowedOrigins = configuredOrigin
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

function isLocalOrigin(origin: string) {
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

function resolveAllowedOrigin(req: Request) {
  if (allowedOrigins.includes("*")) return "*";
  const origin = (req.headers.get("origin") ?? "").trim().replace(/\/+$/, "");
  if (!origin) return "";
  if (allowedOrigins.includes(origin)) return origin;
  // Local development convenience: allow localhost origins even if not listed.
  if (isLocalOrigin(origin)) return origin;
  return "";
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

    // Admin client for privileged DB + auth operations
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseAnonKey) {
      return errorResponse(req, 500, "internal_error", "Missing SUPABASE_ANON_KEY");
    }
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    // Skip getUserById() - the Edge Runtime has already validated the JWT.
    // The profile check below will verify the user exists in the organization.

    const body = await req.json().catch(() => null) as { email?: string; role?: string } | null;
    const email = body?.email?.trim().toLowerCase();
    const role = body?.role?.trim();

    if (!email || !role || !isValidRole(role)) {
      return errorResponse(req, 400, "invalid_request", "Email and role are required");
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("organization_id, role")
      .eq("id", userId)
      .single();

    if (profileError || !profile) {
      console.error("Profile not found for user:", userId, "error:", profileError);
      return errorResponse(req, 404, "profile_not_found", "Profile not found. Please complete your account setup first.");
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

    const { data: inviteResult, error: inviteRpcError } = await userClient.rpc("invite_user", {
      p_email: email,
      p_organization_id: profile.organization_id,
      p_role: role,
    });

    if (inviteRpcError) {
      const msg = inviteRpcError.message || "Failed to create invitation";
      if (msg.toLowerCase().includes("plan user limit reached")) {
        return errorResponse(req, 409, "plan_limit_reached", msg);
      }
      return errorResponse(req, 400, "invalid_request", msg);
    }

    const invitationToken = inviteResult?.[0]?.token;
    const invitationId = inviteResult?.[0]?.invitation_id;
    if (!invitationToken || !invitationId) {
      return errorResponse(req, 500, "internal_error", "Failed to create invitation record");
    }

    const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
    const redirectUrl = `${siteUrl}/accept-invitation?token=${invitationToken}`;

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
          .eq("id", invitationId);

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
        invitationId,
      }, req);
    }

    return jsonResponse({
      success: true,
      code: "sent",
      message: `Invitation sent to ${email}`,
      invitationId,
    }, req);
  } catch (error) {
    console.error("send-invitation error:", error);
    return errorResponse(req, 500, "internal_error", (error as Error).message);
  }
});
