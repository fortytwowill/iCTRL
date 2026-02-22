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
    const apiKey = req.headers.get("apikey");
    
    console.log("send-invitation request headers:", {
      hasAuthHeader: !!authHeader,
      authHeaderPrefix: authHeader ? authHeader.substring(0, 20) + "..." : null,
      hasApiKey: !!apiKey,
    });
    
    if (!authHeader) {
      return errorResponse(req, 401, "unauthorized", "Missing authorization header");
    }

    // Use the same auth pattern as accept-invitation: anon client with the
    // caller's Authorization header. This is the recommended Supabase edge
    // function pattern and avoids "Invalid JWT" errors from admin.getUser().
    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await supabaseUser.auth.getUser();
    const user = userData.user;

    if (userError) {
      console.error("send-invitation getUser error:", {
        message: userError.message,
        name: userError.name,
        status: (userError as any).status,
      });
      
      // Check for specific error types
      if (userError.message?.includes("Invalid JWT") || userError.message?.includes("jwt")) {
        return errorResponse(req, 401, "invalid_jwt", "Session token is invalid. Please sign out and sign in again.");
      }
      
      return errorResponse(req, 401, "unauthorized", userError.message || "Unauthorized - please log in again");
    }
    
    if (!user) {
      console.log("send-invitation: user not found in userData");
      return errorResponse(req, 401, "unauthorized", "User not found - please log in again");
    }
    
    console.log("send-invitation auth_user_id", user.id);

    // Admin client for privileged DB operations and inviteUserByEmail
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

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

    const token = crypto.randomUUID();
    const siteUrl = Deno.env.get("SITE_URL") ?? "http://localhost:5173";
    const redirectUrl = `${siteUrl}/accept-invitation?token=${token}`;

    const { data: insertedInvitation, error: insertError } = await supabaseAdmin
      .from("organization_invitations")
      .insert({
        organization_id: profile.organization_id,
        invited_by: user.id,
        email,
        token,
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
          invitation_token: token,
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
