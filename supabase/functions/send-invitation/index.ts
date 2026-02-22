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

function normalizeTokenValue(token: string) {
  return token.trim().replace(/^['"]+|['"]+$/g, "");
}

function isJwtShape(token: string) {
  const parts = token.split(".");
  return parts.length === 3 && parts.every((part) => part.length > 0);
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
    const fallbackAuth = req.headers.get("x-supabase-auth");
    const fallbackAuthToken = req.headers.get("x-supabase-auth-token");

    console.log("auth_header_present", !!authHeader);
    if (!authHeader && !fallbackAuth && !fallbackAuthToken) {
      console.log("auth_failed_reason", "missing_authorization_header");
      return errorResponse(req, 401, "unauthorized", "Missing authorization header");
    }

    let accessToken = "";
    let authSource = "";
    let bearerFormatValid = false;

    if (authHeader) {
      const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      if (bearerMatch?.[1]) {
        accessToken = normalizeTokenValue(bearerMatch[1]);
        authSource = "authorization";
        bearerFormatValid = true;
      }
    }

    if (!accessToken && fallbackAuth) {
      accessToken = normalizeTokenValue(fallbackAuth.replace(/^Bearer\s+/i, ""));
      authSource = "x-supabase-auth";
      bearerFormatValid = true;
    }

    if (!accessToken && fallbackAuthToken) {
      accessToken = normalizeTokenValue(fallbackAuthToken);
      authSource = "x-supabase-auth-token";
      bearerFormatValid = true;
    }

    console.log("auth_source", authSource || "none");
    console.log("bearer_format_valid", bearerFormatValid);
    if (!accessToken || !bearerFormatValid) {
      console.log("auth_failed_reason", "invalid_bearer_format_or_empty_token");
      return errorResponse(req, 401, "invalid_token_format", "Invalid authorization token format");
    }

    const tokenShapeValid = isJwtShape(accessToken);
    console.log("token_shape_valid", tokenShapeValid);
    if (!tokenShapeValid) {
      console.log("auth_failed_reason", "invalid_jwt_shape");
      return errorResponse(req, 401, "invalid_token_format", "Invalid authorization token format");
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: userData, error: userError } = await supabaseAdmin.auth.getUser(accessToken);
    const user = userData.user;

    if (userError || !user) {
      console.log("auth_failed_reason", userError?.message ?? "user_not_found");
      return errorResponse(req, 401, "unauthorized", "Unauthorized - please log in again");
    }
    console.log("auth_user_id", user.id);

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
      await supabaseAdmin
        .from("organization_invitations")
        .delete()
        .eq("id", insertedInvitation.id);

      if (
        inviteError.message.includes("already been registered") ||
        inviteError.message.includes("already exists")
      ) {
        return errorResponse(
          req,
          409,
          "already_exists",
          "A user with this email already exists. Please use a different email address.",
        );
      }

      return errorResponse(req, 500, "internal_error", inviteError.message);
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
