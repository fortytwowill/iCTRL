import { createClient } from "npm:@supabase/supabase-js@2.93.3";

const rateWindowMs = 60 * 60 * 1000;
const rateLimitMax = 10;

type RateEntry = { count: number; windowStart: number };

declare global {
  var __bugReportRateMap__: Map<string, RateEntry> | undefined;
}

const rateMap = globalThis.__bugReportRateMap__ ?? new Map<string, RateEntry>();
globalThis.__bugReportRateMap__ = rateMap;

const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN") ?? "*";

function buildCorsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin || ALLOWED_ORIGIN || "*",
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

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}

function isRateLimited(ip: string, now: number): boolean {
  const entry = rateMap.get(ip);
  if (!entry) {
    rateMap.set(ip, { count: 1, windowStart: now });
    return false;
  }
  if (now - entry.windowStart > rateWindowMs) {
    rateMap.set(ip, { count: 1, windowStart: now });
    return false;
  }
  if (entry.count >= rateLimitMax) {
    return true;
  }
  entry.count += 1;
  rateMap.set(ip, entry);
  return false;
}

async function sendBugReportEmail(payload: {
  description: string;
  email: string;
  name: string;
  pageUrl: string;
  screenshotCount: number;
}) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const to = Deno.env.get("CONTACT_TO_EMAIL") ?? "contact@capyco.ca";
  const from =
    Deno.env.get("CONTACT_FROM_EMAIL") ??
    "InventoryCTRL Bugs <onboarding@resend.dev>";

  if (!apiKey) {
    throw new Error("Email notification is not configured.");
  }

  const subject = `[Bug Report] ${payload.description.slice(0, 60)}`;
  const textBody = [
    `Reporter: ${payload.name} (${payload.email})`,
    `Page: ${payload.pageUrl}`,
    `Screenshots: ${payload.screenshotCount}`,
    "",
    payload.description,
  ].join("\n");

  const htmlBody = `
    <h2>Bug Report</h2>
    <table>
      <tr><td><strong>Reporter:</strong></td><td>${escapeHtml(payload.name)} (${escapeHtml(payload.email)})</td></tr>
      <tr><td><strong>Page:</strong></td><td>${escapeHtml(payload.pageUrl)}</td></tr>
      <tr><td><strong>Screenshots:</strong></td><td>${payload.screenshotCount}</td></tr>
    </table>
    <hr/>
    <p>${escapeHtml(payload.description).replace(/\n/g, "<br/>")}</p>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text: textBody, html: htmlBody }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend error: ${details}`);
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

Deno.serve(async (request: Request) => {
  const corsHeaders = buildCorsHeaders(request.headers.get("origin"));

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed." }, corsHeaders, 405);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON." }, corsHeaders, 400);
  }

  const authHeader = request.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ ok: false, error: "Unauthorized." }, corsHeaders, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const supabase = createClient(supabaseUrl, supabaseKey);

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    return jsonResponse({ ok: false, error: "Unauthorized." }, corsHeaders, 401);
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  const pageUrl = typeof body.pageUrl === "string" ? body.pageUrl.trim() : "";
  const screenshotUrls: string[] = Array.isArray(body.screenshotUrls)
    ? body.screenshotUrls.filter((u): u is string => typeof u === "string")
    : [];

  if (!description || description.length < 10 || description.length > 5000) {
    return jsonResponse({ ok: false, error: "Description must be between 10 and 5000 characters." }, corsHeaders, 400);
  }
  if (screenshotUrls.length > 5) {
    return jsonResponse({ ok: false, error: "Maximum 5 screenshots allowed." }, corsHeaders, 400);
  }

  const ip = getClientIp(request);
  const now = Date.now();
  if (isRateLimited(ip, now)) {
    return jsonResponse({ ok: false, error: "Too many reports. Try again later." }, corsHeaders, 429);
  }

  // Fetch user profile to get organization_id and name
  const { data: profile } = await supabase
    .from("profiles")
    .select("organization_id, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const organizationId = profile?.organization_id ?? null;

  try {
    const { error: insertError } = await supabase.from("bug_reports").insert({
      organization_id: organizationId,
      user_id: user.id,
      description,
      page_url: pageUrl || null,
      screenshot_urls: JSON.stringify(screenshotUrls),
    });

    if (insertError) {
      console.error("Failed to insert bug report:", insertError);
      return jsonResponse({ ok: false, error: "Failed to save report." }, corsHeaders, 500);
    }
  } catch (dbError) {
    console.error("DB insert error:", dbError);
    return jsonResponse({ ok: false, error: "Failed to save report." }, corsHeaders, 500);
  }

  try {
    await sendBugReportEmail({
      description,
      email: user.email ?? "unknown",
      name: profile?.full_name ?? user.email ?? "Unknown",
      pageUrl,
      screenshotCount: screenshotUrls.length,
    });
  } catch (emailError) {
    console.error("Email notification failed:", emailError);
    // Don't fail the request — the report was saved
  }

  return jsonResponse({ ok: true }, corsHeaders);
});
