// Supabase Edge Function: create-checkout-session
// Creates a Stripe Checkout Session for plan subscriptions
// Called from the frontend Subscribe page
//
// ─── Dependency upgrades (2025) ──────────────────────────────────────────────
//  • stripe: 14.21.0 → 17.7.0  (via npm: specifier — no more esm.sh CDN)
//  • @supabase/supabase-js: unpinned @2 → 2.93.3 (via npm: specifier)
//  • serve: removed deno.land/std@0.177.0 — now using native Deno.serve()
//  • Stripe apiVersion: 2023-10-16 → 2024-11-20.acacia
//  • httpClient: removed — npm:stripe uses native fetch automatically
//  • CORS: restricted via ALLOWED_ORIGIN secret (falls back to "*" in dev)

import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";

type PlanKey = "starter" | "business" | "enterprise";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      // @ts-expect-error — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
      apiVersion: "2024-11-20.acacia",
    })
  : null;

// ─── CORS ──────────────────────────────────────────────────────────────────────
// Set the ALLOWED_ORIGIN secret in your Supabase project settings for production
// (e.g. https://yourdomain.com). Defaults to "*" if the secret is absent (dev).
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

function extractBearerToken(authorizationHeader: string | null) {
  if (!authorizationHeader) return null;
  const segments = authorizationHeader
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  let token: string | null = null;
  for (const segment of segments) {
    const match = /^Bearer\s+(.+)$/i.exec(segment);
    if (!match) continue;
    const candidate = match[1].trim().replace(/^"+|"+$/g, "");
    if (!candidate) continue;
    token = candidate.split(/\s+/)[0];
  }

  return token;
}

function isAllowedOrigin(origin: string) {
  return allowedOrigins.includes("*") || allowedOrigins.includes(origin);
}

function normalizeUrl(url: string) {
  return url.trim().replace(/\/+$/, "");
}

function resolveAppBaseUrl(req: Request) {
  const requestOrigin = normalizeUrl(req.headers.get("origin") ?? "");
  const siteUrl = normalizeUrl(
    Deno.env.get("SITE_URL") ?? Deno.env.get("APP_URL") ?? ""
  );
  const returnUrlOrigins = allowedOrigins.includes("*")
    ? (siteUrl ? [siteUrl] : [])
    : allowedOrigins;

  if (requestOrigin && returnUrlOrigins.includes(requestOrigin)) return requestOrigin;
  if (siteUrl && returnUrlOrigins.includes(siteUrl)) return siteUrl;
  if (returnUrlOrigins.length > 0) return returnUrlOrigins[0];

  return siteUrl || "http://localhost:5173";
}

function resolveReturnUrl(
  candidateUrl: string | undefined,
  appBaseUrl: string,
  fallbackPath: string
) {
  if (!candidateUrl) return `${appBaseUrl}${fallbackPath}`;

  try {
    const parsed = new URL(candidateUrl);
    const trustedOrigins = allowedOrigins.includes("*")
      ? [normalizeUrl(Deno.env.get("SITE_URL") ?? Deno.env.get("APP_URL") ?? "")]
          .filter(Boolean)
      : allowedOrigins;
    if (trustedOrigins.includes(normalizeUrl(parsed.origin))) {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid or non-absolute URLs and use safe fallback.
  }

  return `${appBaseUrl}${fallbackPath}`;
}

function appendCheckoutSessionIdPlaceholder(url: string) {
  const marker = "session_id=";
  if (url.includes(marker)) return url;

  const [withoutHash, hash = ""] = url.split("#", 2);
  const separator = withoutHash.includes("?") ? "&" : "?";
  const withSessionId = `${withoutHash}${separator}session_id={CHECKOUT_SESSION_ID}`;

  return hash ? `${withSessionId}#${hash}` : withSessionId;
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

// ─── Stripe Price IDs (configure in Supabase secrets) ─────────────────────────
// Required monthly prices:
// - starter: $59.99
// - business: $99.99
// - enterprise: $149.99
const MONTHLY_PRICE_IDS: Record<PlanKey, string> = {
  starter:    Deno.env.get("STRIPE_PRICE_STARTER")    ?? "",
  business:   Deno.env.get("STRIPE_PRICE_BUSINESS")   ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? "",
};
const ANNUAL_PRICE_IDS: Record<PlanKey, string> = {
  starter:    Deno.env.get("STRIPE_PRICE_STARTER_ANNUAL")    ?? "",
  business:   Deno.env.get("STRIPE_PRICE_BUSINESS_ANNUAL")   ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE_ANNUAL") ?? "",
};
const EXPECTED_MONTHLY_PRICE_CENTS: Record<PlanKey, number> = {
  starter: 5999,
  business: 9999,
  enterprise: 14999,
};
const EXPECTED_ANNUAL_PRICE_CENTS: Record<PlanKey, number> = {
  starter: 59000,
  business: 98000,
  enterprise: 147500,
};
const MONTHLY_PRICE_ENV_BY_PLAN: Record<PlanKey, string> = {
  starter: "STRIPE_PRICE_STARTER",
  business: "STRIPE_PRICE_BUSINESS",
  enterprise: "STRIPE_PRICE_ENTERPRISE",
};
const ANNUAL_PRICE_ENV_BY_PLAN: Record<PlanKey, string> = {
  starter: "STRIPE_PRICE_STARTER_ANNUAL",
  business: "STRIPE_PRICE_BUSINESS_ANNUAL",
  enterprise: "STRIPE_PRICE_ENTERPRISE_ANNUAL",
};
const validatedPriceCache = new Set<string>();

async function ensureStripePriceMatchesPlan(
  stripeClient: Stripe,
  plan: PlanKey,
  priceId: string,
  expectedInterval: "month" | "year"
) {
  if (validatedPriceCache.has(priceId)) return;

  const price = await stripeClient.prices.retrieve(priceId);
  const expectedAmount = expectedInterval === "year" 
    ? EXPECTED_ANNUAL_PRICE_CENTS[plan]
    : EXPECTED_MONTHLY_PRICE_CENTS[plan];
  const interval = price.recurring?.interval ?? null;

  if (!price.active) {
    throw new Error(`Stripe price ${priceId} for '${plan}' is inactive`);
  }
  if (price.type !== "recurring" || interval !== expectedInterval) {
    throw new Error(`Stripe price ${priceId} for '${plan}' must be recurring ${expectedInterval}ly`);
  }
  if (price.unit_amount !== expectedAmount) {
    throw new Error(
      `Stripe price ${priceId} for '${plan}' has unit_amount=${price.unit_amount}; expected ${expectedAmount}`
    );
  }

  validatedPriceCache.add(priceId);
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }

  try {
    if (!stripe) {
      return new Response(JSON.stringify({ error: "Missing STRIPE_SECRET_KEY in function secrets" }), {
        status: 500,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // ── Authenticate the user via Supabase JWT ──────────────────────────────
    const rawAuthHeader = req.headers.get("Authorization") ?? req.headers.get("authorization");
    const accessToken = extractBearerToken(rawAuthHeader);
    if (!accessToken) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // ── Parse request body ──────────────────────────────────────────────────
    const body = await req.json().catch(() => null) as {
      plan?: string;
      interval?: "month" | "year";
      successUrl?: string;
      cancelUrl?: string;
    } | null;
    const plan = body?.plan as PlanKey | undefined;
    const interval = body?.interval === "year" ? "year" : "month";
    const isValidPlan = !!plan && ["starter", "business", "enterprise"].includes(plan);

    if (!isValidPlan || !plan) {
      return new Response(JSON.stringify({ error: `Unknown plan: ${plan}` }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const priceIdsMap = interval === "year" ? ANNUAL_PRICE_IDS : MONTHLY_PRICE_IDS;
    const envMap = interval === "year" ? ANNUAL_PRICE_ENV_BY_PLAN : MONTHLY_PRICE_ENV_BY_PLAN;

    const selectedPriceId = priceIdsMap[plan];
    if (!selectedPriceId) {
      return new Response(
        JSON.stringify({
          error: `Missing ${envMap[plan]} in function secrets for plan '${plan}' (${interval})`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        }
      );
    }
    await ensureStripePriceMatchesPlan(stripe, plan, selectedPriceId, interval);

    // ── Fetch organization info ─────────────────────────────────────────────
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("organization_id, role")
      .eq("id", user.id)
      .single();
    if (profileError || !profile?.organization_id) {
      return new Response(JSON.stringify({ error: "No organization linked to user" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const { data: org, error: orgError } = await supabase
      .from("organizations")
      .select("id, name, subscription_status, billing_owner_user_id")
      .eq("id", profile?.organization_id)
      .single();
    if (orgError || !org?.id) {
      return new Response(JSON.stringify({ error: "Organization not found" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const isMasterAdmin = profile.role === "master_admin";
    const isBillingOwnerResubscribe =
      profile.role === "read_only" &&
      org.billing_owner_user_id === user.id &&
      (org.subscription_status === "canceled" || org.subscription_status === "expired");

    if (!isMasterAdmin && !isBillingOwnerResubscribe) {
      return new Response(
        JSON.stringify({
          error: "Only master_admin can manage subscriptions. Billing owner re-subscribe is only allowed after cancellation/expiry.",
        }),
        {
          status: 403,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        }
      );
    }

    // ── Check for existing Stripe customer ──────────────────────────────────
    const { data: existingSub } = await supabase
      .from("subscriptions")
      .select("stripe_customer_id")
      .eq("organization_id", org.id)
      .maybeSingle();

    let customerId = existingSub?.stripe_customer_id;

    if (!customerId) {
      // Create a new Stripe customer tied to this organization
      const customer = await stripe.customers.create({
        email: user.email,
        name: org.name || user.email || "Organization",
        metadata: {
          organization_id: org.id,
          supabase_user_id: user.id,
        },
      });
      customerId = customer.id;
    }

    // ── Build line items ────────────────────────────────────────────────────
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: selectedPriceId, quantity: 1 },
    ];

    const appBaseUrl = resolveAppBaseUrl(req);
    const successUrlBase = resolveReturnUrl(body?.successUrl, appBaseUrl, "/subscribe?success=true");
    const successUrl = appendCheckoutSessionIdPlaceholder(successUrlBase);
    const cancelUrl = resolveReturnUrl(body?.cancelUrl, appBaseUrl, "/subscribe?canceled=true");

    // ── Create Stripe Checkout Session ──────────────────────────────────────
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: lineItems,
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: true,
      subscription_data: {
        metadata: {
          organization_id: org.id,
          supabase_user_id: user.id,
          plan: plan,
        },
      },
      metadata: {
        organization_id: org.id,
        supabase_user_id: user.id,
        plan: plan,
      },
    });

    return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("create-checkout-session error:", error);
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
