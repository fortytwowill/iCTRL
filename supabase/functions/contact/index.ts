import { createClient } from "npm:@supabase/supabase-js@2";

const rateWindowMs = 60 * 60 * 1000;
const rateLimitMax = 5;

type RateEntry = {
  count: number;
  windowStart: number;
};

declare global {
  // eslint-disable-next-line no-var
  var __contactRateMap__: Map<string, RateEntry> | undefined;
}

const rateMap = globalThis.__contactRateMap__ ?? new Map<string, RateEntry>();
globalThis.__contactRateMap__ = rateMap;

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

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

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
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

async function sendWithResend(payload: {
  name: string;
  email: string;
  company?: string;
  message: string;
}) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const to = Deno.env.get("CONTACT_TO_EMAIL");
  const from = Deno.env.get("CONTACT_FROM_EMAIL") ?? "InventoryCTRL Contact <onboarding@resend.dev>";

  if (!apiKey || !to) {
    throw new Error("Contact email is not configured.");
  }

  const subject = `Contact request from ${payload.name}`;
  const companyText = payload.company?.trim() || "Not provided";
  const textBody = [
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Company: ${companyText}`,
    "",
    payload.message,
  ].join("\n");

  const htmlBody = `
    <p><strong>Name:</strong> ${escapeHtml(payload.name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(payload.email)}</p>
    <p><strong>Company:</strong> ${escapeHtml(companyText)}</p>
    <p><strong>Message:</strong></p>
    <p>${escapeHtml(payload.message).replace(/\n/g, "<br/>")}</p>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text: textBody,
      html: htmlBody,
      reply_to: payload.email,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Resend error: ${details}`);
  }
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

  // ── Validation ───────────────────────────────────────────────────────────
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const company = typeof body.company === "string" ? body.company.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const website = typeof body.website === "string" ? body.website.trim() : "";
  const loadTime = typeof body.loadTime === "number" ? body.loadTime : 0;

  if (!name || name.length < 2 || name.length > 80) {
    return jsonResponse({ ok: false, error: "Invalid name." }, corsHeaders, 400);
  }
  if (!isValidEmail(email)) {
    return jsonResponse({ ok: false, error: "Invalid email." }, corsHeaders, 400);
  }
  if (company.length > 120) {
    return jsonResponse({ ok: false, error: "Company name too long." }, corsHeaders, 400);
  }
  if (!message || message.length < 10 || message.length > 4000) {
    return jsonResponse({ ok: false, error: "Invalid message." }, corsHeaders, 400);
  }

  const now = Date.now();
  const looksBotLike = Boolean(website) || now - loadTime < 3000;
  if (looksBotLike) {
    // Silently succeed to not tip off bots
    return jsonResponse({ ok: true }, corsHeaders);
  }

  const ip = getClientIp(request);
  if (isRateLimited(ip, now)) {
    return jsonResponse({ ok: false, error: "Too many messages. Try again later." }, corsHeaders, 429);
  }

  try {
    await sendWithResend({ name, email, company, message });
    return jsonResponse({ ok: true }, corsHeaders);
  } catch (error) {
    console.error("Contact send failed:", error);
    return jsonResponse({ ok: false, error: "Failed to send message." }, corsHeaders, 500);
  }
});
