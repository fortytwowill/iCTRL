import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type AcceptPlatformTermsBody = {
  acceptanceSource?: string;
  documentKey?: string;
};

const allowedOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const PLATFORM_TERMS_KEY = "platform_terms";

function buildCorsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || allowedOrigin || "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

function getRequestIpAddress(req: Request) {
  const candidates = [
    req.headers.get("x-forwarded-for"),
    req.headers.get("x-real-ip"),
    req.headers.get("cf-connecting-ip"),
    req.headers.get("fly-client-ip"),
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const normalized = candidate.split(",")[0]?.trim();
    if (normalized) {
      return normalized;
    }
  }

  return null;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = buildCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, cors, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken);
    const user = authData.user;

    if (authError || !user || !user.email) {
      console.error("Auth Failed:", { authError, hasUser: !!user, hasEmail: !!user?.email });
      return jsonResponse(
        { success: false, code: "unauthorized", error: "Unauthorized - please log in again", debugDetails: { authError, hasUser: !!user, hasEmail: !!user?.email } },
        cors,
        401,
      );
    }

    const body = (await req.json().catch(() => ({}))) as AcceptPlatformTermsBody;
    const documentKey = body.documentKey?.trim() || PLATFORM_TERMS_KEY;
    const acceptanceSource = body.acceptanceSource?.trim() || "web_app";

    if (documentKey !== PLATFORM_TERMS_KEY) {
      return jsonResponse(
        { success: false, code: "invalid_request", error: "Unsupported legal document key" },
        cors,
        400,
      );
    }

    const { data: document, error: documentError } = await adminClient
      .from("legal_document_versions")
      .select("id, version")
      .eq("document_key", documentKey)
      .eq("is_active", true)
      .order("effective_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (documentError) {
      console.error("Failed to load active legal document:", documentError);
      return jsonResponse(
        { success: false, code: "terms_unavailable", error: "Active terms could not be verified" },
        cors,
        503,
      );
    }

    if (!document?.id || !document.version) {
      return jsonResponse(
        { success: false, code: "terms_unavailable", error: "No active terms are available" },
        cors,
        503,
      );
    }

    const { data: profile } = await adminClient
      .from("profiles")
      .select("organization_id, role")
      .eq("id", user.id)
      .maybeSingle();

    const insertPayload = {
      user_id: user.id,
      document_version_id: document.id,
      acceptance_source: acceptanceSource,
      ip_address: getRequestIpAddress(req),
      user_agent: req.headers.get("user-agent"),
      email_snapshot: user.email,
      organization_id_snapshot: profile?.organization_id ?? null,
      role_snapshot: profile?.role ?? null,
    };

    const { data: insertedAcceptance, error: insertError } = await adminClient
      .from("user_legal_acceptances")
      .insert(insertPayload)
      .select("accepted_at")
      .single();

    if (insertError && insertError.code !== "23505") {
      console.error("Failed to record legal acceptance:", insertError);
      return jsonResponse(
        { success: false, code: "internal_error", error: "Failed to record the agreement" },
        cors,
        500,
      );
    }

    let acceptedAt = insertedAcceptance?.accepted_at ?? null;

    if (insertError?.code === "23505") {
      const { data: existingAcceptance, error: existingAcceptanceError } = await adminClient
        .from("user_legal_acceptances")
        .select("accepted_at")
        .eq("user_id", user.id)
        .eq("document_version_id", document.id)
        .limit(1)
        .maybeSingle();

      if (existingAcceptanceError) {
        console.error("Failed to load existing legal acceptance:", existingAcceptanceError);
        return jsonResponse(
          { success: false, code: "internal_error", error: "Failed to confirm the agreement status" },
          cors,
          500,
        );
      }

      acceptedAt = existingAcceptance?.accepted_at ?? null;
    }

    return jsonResponse(
      {
        success: true,
        acceptedAt,
        version: document.version,
      },
      cors,
    );
  } catch (error) {
    console.error("accept-platform-terms failure:", error);
    return jsonResponse(
      { success: false, code: "internal_error", error: "Unexpected server error" },
      cors,
      500,
    );
  }
});
