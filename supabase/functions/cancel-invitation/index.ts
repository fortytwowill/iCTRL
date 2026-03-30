import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type InviteRole = "admin" | "user" | "read_only";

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

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, cors, 405);
  }

  try {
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

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return jsonResponse(
        { success: false, code: "unauthorized", error: "Unauthorized" },
        cors,
        401,
      );
    }

    const { invitationId } = (await req.json()) as {
      invitationId?: string;
    };
    if (!invitationId) {
      return jsonResponse({ error: "invitationId is required" }, cors, 400);
    }

    const { data: actorProfile, error: actorProfileError } = await userClient
      .from("profiles")
      .select("organization_id, role")
      .eq("id", authData.user.id)
      .single<{ organization_id: string; role: string }>();

    if (actorProfileError || !actorProfile?.organization_id) {
      return jsonResponse({ error: "Could not load your profile" }, cors, 400);
    }
    if (actorProfile.role !== "master_admin") {
      return jsonResponse(
        { error: "Only master admins can cancel invitations" },
        cors,
        403,
      );
    }

    const { data: invitation, error: invitationError } = await adminClient
      .from("organization_invitations")
      .select("id, organization_id, role")
      .eq("id", invitationId)
      .single<{ id: string; organization_id: string; role: InviteRole }>();

    if (invitationError || !invitation) {
      return jsonResponse({ error: "Invitation not found" }, cors, 404);
    }
    if (invitation.organization_id !== actorProfile.organization_id) {
      return jsonResponse(
        { error: "Cannot cancel invitations outside your organization" },
        cors,
        403,
      );
    }

    const { error: cancelError } = await userClient.rpc("delete_invitation", {
      p_invitation_id: invitationId,
    });
    if (cancelError) {
      return jsonResponse({ error: cancelError.message }, cors, 400);
    }

    await captureServerEvent({
      event: "invitation_canceled",
      distinctId: authData.user.id,
      actorUserId: authData.user.id,
      organizationId: actorProfile.organization_id,
      functionName: "cancel-invitation",
      dedupeKey: `cancel-invitation:${invitationId}`,
      properties: {
        invitationId,
        role: invitation.role,
      },
    });

    return jsonResponse({ success: true, invitationId }, cors);
  } catch (error) {
    return jsonResponse(
      { error: (error as Error).message || "Unexpected server error" },
      cors,
      500,
    );
  }
});
