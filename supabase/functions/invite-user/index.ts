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

async function findAuthUserByEmail(
  adminClient: ReturnType<typeof createClient>,
  email: string,
) {
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) return { user: null, error };

    const users = data?.users ?? [];
    const found =
      users.find(
        (u) => (u.email ?? "").toLowerCase() === email.toLowerCase(),
      ) ?? null;
    if (found) return { user: found, error: null };
    if (users.length < perPage) break;
    page += 1;
  }

  return { user: null, error: null };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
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

    // 1. Authenticate caller
    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
    if (authError || !authData.user) {
      return jsonResponse(
        { success: false, code: "unauthorized", error: "Unauthorized" },
        cors,
        401,
      );
    }

    // 2. Parse & validate input
    const { email, role } = (await req.json()) as {
      email: string;
      role?: InviteRole;
    };
    const normalizedEmail = email?.trim().toLowerCase();
    const normalizedRole: InviteRole = role ?? "read_only";

    if (!normalizedEmail) {
      return jsonResponse({ error: "Email is required" }, cors, 400);
    }
    if (!["admin", "user", "read_only"].includes(normalizedRole)) {
      return jsonResponse({ error: "Invalid role" }, cors, 400);
    }

    // 3. Verify caller is master_admin in their org
    const { data: profile, error: profileError } = await userClient
      .from("profiles")
      .select("organization_id, role, full_name")
      .eq("id", authData.user.id)
      .single();

    if (profileError || !profile) {
      return jsonResponse(
        { error: "Could not load inviter profile" },
        cors,
        400,
      );
    }
    if (profile.role !== "master_admin") {
      return jsonResponse(
        { error: "Only master admins can invite users" },
        cors,
        403,
      );
    }

    // 4. Get organization name
    const { data: org } = await adminClient
      .from("organizations")
      .select("id, name")
      .eq("id", profile.organization_id)
      .single();

    if (!org) {
      return jsonResponse({ error: "Organization not found" }, cors, 400);
    }

    // 5. Create invitation record via RPC (handles plan limits, token generation)
    const { data: inviteResult, error: inviteError } = await userClient.rpc(
      "invite_user",
      {
        p_email: normalizedEmail,
        p_organization_id: profile.organization_id,
        p_role: normalizedRole,
      },
    );

    if (inviteError) {
      return jsonResponse({ error: inviteError.message }, cors, 400);
    }

    const token = inviteResult?.[0]?.token as string | undefined;
    const invitationId = inviteResult?.[0]?.invitation_id as string | undefined;

    // 6. Build redirect URL
    const siteUrl = (
      Deno.env.get("SITE_URL") ?? "https://ictrl.app"
    ).replace(/\/+$/, "");
    const redirectTo = `${siteUrl}/accept-invitation?token=${token}`;

    const inviteMetadata = {
      invited_org_id: profile.organization_id,
      invited_org_name: org.name,
      invited_role: normalizedRole,
      invitation_token: token,
      invited_by_user_id: authData.user.id,
      invited_by_name:
        profile.full_name ||
        authData.user.email?.split("@")[0] ||
        "Organization Admin",
    };

    // 7. Send auth invitation email
    const { error: authInviteError } =
      await adminClient.auth.admin.inviteUserByEmail(normalizedEmail, {
        redirectTo,
        data: inviteMetadata,
      });

    if (authInviteError) {
      const message = authInviteError.message.toLowerCase();
      const alreadyExists =
        message.includes("already been registered") ||
        message.includes("already registered") ||
        message.includes("user already exists");

      if (alreadyExists) {
        // Check if unconfirmed — delete and re-invite
        const { user: existingAuthUser } = await findAuthUserByEmail(
          adminClient,
          normalizedEmail,
        );

        if (existingAuthUser && !existingAuthUser.email_confirmed_at) {
          await adminClient.auth.admin.deleteUser(existingAuthUser.id);
          const { error: retryError } =
            await adminClient.auth.admin.inviteUserByEmail(normalizedEmail, {
              redirectTo,
              data: inviteMetadata,
            });

          if (retryError) {
            return jsonResponse({ error: retryError.message }, cors, 400);
          }

          await captureServerEvent({
            event: "invitation_sent",
            distinctId: authData.user.id,
            actorUserId: authData.user.id,
            organizationId: profile.organization_id,
            functionName: "invite-user",
            dedupeKey: `invite-user:${invitationId ?? normalizedEmail}:invitation_sent`,
            properties: {
              role: normalizedRole,
              invitationId: invitationId ?? null,
              resent: true,
            },
          });

          return jsonResponse(
            { success: true, token, resent: true },
            cors,
          );
        }

        // Truly existing user — clean up invitation record
        if (invitationId) {
          await adminClient
            .from("organization_invitations")
            .delete()
            .eq("id", invitationId);
        }

        return jsonResponse(
          {
            success: false,
            code: "already_exists",
            error:
              "A user with this email already exists. Please use a different email address.",
          },
          cors,
          409,
        );
      }

      return jsonResponse({ error: authInviteError.message }, cors, 400);
    }

    await captureServerEvent({
      event: "invitation_sent",
      distinctId: authData.user.id,
      actorUserId: authData.user.id,
      organizationId: profile.organization_id,
      functionName: "invite-user",
      dedupeKey: `invite-user:${invitationId ?? normalizedEmail}:invitation_sent`,
      properties: {
        role: normalizedRole,
        invitationId: invitationId ?? null,
        resent: false,
      },
    });

    return jsonResponse({ success: true, token }, cors);
  } catch (error) {
    const origin = req.headers.get("origin");
    return jsonResponse(
      { error: (error as Error).message },
      buildCorsHeaders(origin),
      500,
    );
  }
});
