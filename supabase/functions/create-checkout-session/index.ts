// Supabase Edge Function: create-checkout-session
// Creates a Stripe Checkout Session for subscription + optional migration add-on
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

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  // @ts-ignore — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
  apiVersion: "2024-11-20.acacia",
});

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

// ─── Stripe Price IDs (set these after creating products in Stripe Dashboard) ──
const PRICE_IDS: Record<string, string> = {
  starter:    Deno.env.get("STRIPE_PRICE_STARTER")    ?? "",
  business:   Deno.env.get("STRIPE_PRICE_BUSINESS")   ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? "",
};

// Migration add-on one-time Price IDs
const MIGRATION_PRICE_IDS: Record<string, string> = {
  tier1: Deno.env.get("STRIPE_PRICE_MIGRATION_TIER1") ?? "", // ≤200 items  → $99
  tier2: Deno.env.get("STRIPE_PRICE_MIGRATION_TIER2") ?? "", // 201-1000    → $199
  tier3: Deno.env.get("STRIPE_PRICE_MIGRATION_TIER3") ?? "", // 1001-2000   → $399
};

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  try {
    // ── Authenticate the user via Supabase JWT ──────────────────────────────
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // ── Parse request body ──────────────────────────────────────────────────
    const { plan, migrationTier, itemCount, successUrl, cancelUrl } = await req.json() as {
      plan: "starter" | "business" | "enterprise";
      migrationTier?: "tier1" | "tier2" | "tier3" | null;
      itemCount?: number;
      successUrl: string;
      cancelUrl: string;
    };

    if (!PRICE_IDS[plan]) {
      return new Response(JSON.stringify({ error: `Unknown plan: ${plan}` }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    // ── Fetch organization info ─────────────────────────────────────────────
    const { data: profile } = await supabase
      .from("profiles")
      .select("organization_id")
      .eq("id", user.id)
      .single();

    const { data: org } = await supabase
      .from("organizations")
      .select("id, name")
      .eq("id", profile?.organization_id)
      .single();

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
        name: org.name,
        metadata: {
          organization_id: org.id,
          supabase_user_id: user.id,
        },
      });
      customerId = customer.id;
    }

    // ── Build line items ────────────────────────────────────────────────────
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: PRICE_IDS[plan], quantity: 1 },
    ];

    // Append migration add-on if selected
    if (migrationTier && MIGRATION_PRICE_IDS[migrationTier]) {
      lineItems.push({ price: MIGRATION_PRICE_IDS[migrationTier], quantity: 1 });
    }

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
          migration_tier: migrationTier ?? "",
          migration_item_count: String(itemCount ?? 0),
        },
      },
      metadata: {
        organization_id: org.id,
        supabase_user_id: user.id,
        plan: plan,
        migration_tier: migrationTier ?? "",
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
