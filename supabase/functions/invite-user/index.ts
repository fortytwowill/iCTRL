import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type InviteRole = "admin" | "user" | "read_only";

const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const defaultAppUrl = "https://im-stool.vercel.app";
const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";

function normalizeCandidate(value: string | undefined | null) {
  if (!value) return "";
  return value.trim().replace(/^['"]|['"]$/g, "");
}

function parseHttpUrl(value: string | undefined | null) {
  const candidate = normalizeCandidate(value);
  if (!candidate) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  return parsed;
}

function isLocalHostname(hostname: string) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
}

function isPublicHttpUrl(value: string | undefined | null) {
  const parsed = parseHttpUrl(value);
  if (!parsed) return false;
  return !isLocalHostname(parsed.hostname);
}

function isAllowedLocalOrigin(value: string | undefined | null) {
  const parsed = parseHttpUrl(value);
  if (!parsed || !isLocalHostname(parsed.hostname)) return false;

  const origin = parsed.origin.toLowerCase();
  return allowedOrigin
    .split(",")
    .map((v) => normalizeCandidate(v).toLowerCase().replace(/\/$/, ""))
    .some((candidate) => candidate === origin);
}

async function deleteInvitationRecord(
  adminClient: ReturnType<typeof createClient>,
  invitationId?: string
) {
  if (!invitationId) {
    return null;
  }

  const { error } = await adminClient
    .from("organization_invitations")
    .delete()
    .eq("id", invitationId);

  return error;
}

function toInvitationUrl(baseUrl: string, invitationToken?: string) {
  const normalizedBase = normalizeCandidate(baseUrl).replace(/\/$/, "");
  const invitationUrl = new URL(`${normalizedBase}/accept-invitation`);
  if (invitationToken) {
    invitationUrl.searchParams.set("token", invitationToken);
  }
  return invitationUrl.toString();
}

function chooseRedirectTo(requestOrigin: string | null, invitationToken?: string) {
  const normalizedOrigin = normalizeCandidate(requestOrigin);

  // Prefer caller origin when invite is created from browser context:
  // - public origins are always safe
  // - localhost origins are allowed only if explicitly whitelisted
  if (isPublicHttpUrl(normalizedOrigin) || isAllowedLocalOrigin(normalizedOrigin)) {
    return toInvitationUrl(normalizedOrigin, invitationToken);
  }

  const configuredCandidates = [
    Deno.env.get("APP_URL"),
    Deno.env.get("SITE_URL"),
    defaultAppUrl,
    ...allowedOrigin.split(","),
  ];

  const configured = configuredCandidates
    .map((v) => normalizeCandidate(v))
    .find((v) => isPublicHttpUrl(v));
  if (configured) {
    return toInvitationUrl(configured, invitationToken);
  }

  // Last-resort non-local redirect so links never point to localhost.
  if (isPublicHttpUrl(supabaseUrl)) {
    return supabaseUrl;
  }

  return toInvitationUrl(defaultAppUrl, invitationToken);
}

function buildCorsHeaders(origin: string | null) {
  const allowOrigin = origin || allowedOrigin || "*";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

async function findAuthUserByEmail(adminClient: ReturnType<typeof createClient>, email: string) {
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage });
    if (error) {
      return { user: null, error };
    }

    const users = data?.users ?? [];
    const found = users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase()) ?? null;
    if (found) {
      return { user: found, error: null };
    }

    if (users.length < perPage) {
      break;
    }

    page += 1;
  }

  return { user: null, error: null };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const requestOrigin = origin?.trim() ?? "";
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { email, role } = await req.json() as { email: string; role?: InviteRole };

    const normalizedEmail = email?.trim().toLowerCase();
    const normalizedRole: InviteRole = role ?? "read_only";

    if (!normalizedEmail) {
      return new Response(JSON.stringify({ error: "Email is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!["admin", "user", "read_only"].includes(normalizedRole)) {
      return new Response(JSON.stringify({ error: "Invalid role" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile, error: profileError } = await userClient
      .from("profiles")
      .select("organization_id, role, full_name")
      .eq("id", authData.user.id)
      .single();

    if (profileError || !profile) {
      return new Response(JSON.stringify({ error: "Could not load inviter profile" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (profile.role !== "master_admin") {
      return new Response(JSON.stringify({ error: "Only master admins can invite users" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .eq("organization_id", profile.organization_id)
      .eq("id", authData.user.id)
      .maybeSingle();

    if (!existingProfile) {
      return new Response(JSON.stringify({ error: "Invalid inviter organization" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: org } = await adminClient
      .from("organizations")
      .select("id, name")
      .eq("id", profile.organization_id)
      .single();

    if (!org) {
      return new Response(JSON.stringify({ error: "Organization not found" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: inviteResult, error: inviteError } = await userClient.rpc("invite_user", {
      p_email: normalizedEmail,
      p_organization_id: profile.organization_id,
      p_role: normalizedRole,
    });

    if (inviteError) {
      return new Response(JSON.stringify({ error: inviteError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = inviteResult?.[0]?.token as string | undefined;
    const invitationId = inviteResult?.[0]?.invitation_id as string | undefined;

    const redirectTo = chooseRedirectTo(requestOrigin, token);
    console.log(
      JSON.stringify({
        event: "invite_redirect_selected",
        requestOrigin,
        redirectTo,
        appUrl: normalizeCandidate(Deno.env.get("APP_URL")),
        siteUrl: normalizeCandidate(Deno.env.get("SITE_URL")),
      })
    );

    const inviteMetadata = {
      invited_org_id: profile.organization_id,
      invited_org_name: org.name,
      invited_role: normalizedRole,
      invitation_token: token,
      invited_by_user_id: authData.user.id,
      invited_by_name: profile.full_name || authData.user.email?.split("@")[0] || "Organization Admin",
    };

    const { error: authInviteError } = await adminClient.auth.admin.inviteUserByEmail(normalizedEmail, {
      redirectTo,
      data: inviteMetadata,
    });

    if (authInviteError) {
      const message = authInviteError.message.toLowerCase();
      const alreadyExists =
        message.includes("already been registered") ||
        message.includes("already registered") ||
        message.includes("user already exists");

      // If the user already exists but never confirmed, recreate them to resend
      // a valid invite email with current redirect URL.
      if (alreadyExists) {
        const { user: existingAuthUser, error: existingUserError } = await findAuthUserByEmail(
          adminClient,
          normalizedEmail
        );

        if (existingUserError) {
          await deleteInvitationRecord(adminClient, invitationId);
          return new Response(JSON.stringify({ error: existingUserError.message }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const isUnconfirmed = !!existingAuthUser && !existingAuthUser.email_confirmed_at;
        if (isUnconfirmed) {
          const { error: deleteError } = await adminClient.auth.admin.deleteUser(existingAuthUser.id);
          if (deleteError) {
            return new Response(JSON.stringify({ error: deleteError.message }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }

          const { error: retryInviteError } = await adminClient.auth.admin.inviteUserByEmail(normalizedEmail, {
            redirectTo,
            data: inviteMetadata,
          });

          if (retryInviteError) {
            return new Response(JSON.stringify({ error: retryInviteError.message }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }

          return new Response(JSON.stringify({ success: true, token, resent: true, redirectTo }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        const cleanupError = await deleteInvitationRecord(adminClient, invitationId);
        if (cleanupError) {
          return new Response(JSON.stringify({ error: cleanupError.message }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        return new Response(
          JSON.stringify({
            success: false,
            code: "already_exists",
            error: "A user with this email already exists. Please use a different email address.",
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      return new Response(JSON.stringify({ error: authInviteError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, token, redirectTo }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
