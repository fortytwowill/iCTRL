import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type PlanKey = "starter" | "business" | "enterprise";
type UpgradeTargetPlan = "business" | "enterprise";
type OrgStatus = "active" | "trialing" | "past_due" | "canceled";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      // @ts-expect-error — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
      apiVersion: "2024-11-20.acacia",
    })
  : null;

const configuredOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const allowedOrigins = configuredOrigin
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const MONTHLY_PRICE_IDS: Record<PlanKey, string> = {
  starter: Deno.env.get("STRIPE_PRICE_STARTER") ?? "",
  business: Deno.env.get("STRIPE_PRICE_BUSINESS") ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? "",
};

const ANNUAL_PRICE_IDS: Record<PlanKey, string> = {
  starter: Deno.env.get("STRIPE_PRICE_STARTER_ANNUAL") ?? "",
  business: Deno.env.get("STRIPE_PRICE_BUSINESS_ANNUAL") ?? "",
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

const PRICE_TO_PLAN: Record<string, PlanKey> = {
  [MONTHLY_PRICE_IDS.starter]: "starter",
  [MONTHLY_PRICE_IDS.business]: "business",
  [MONTHLY_PRICE_IDS.enterprise]: "enterprise",
  [ANNUAL_PRICE_IDS.starter]: "starter",
  [ANNUAL_PRICE_IDS.business]: "business",
  [ANNUAL_PRICE_IDS.enterprise]: "enterprise",
};

const validatedPriceCache = new Set<string>();

const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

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

function normalizeOrgStatus(stripeStatus: string): OrgStatus {
  if (stripeStatus === "active") return "active";
  if (stripeStatus === "trialing") return "trialing";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "canceled";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid" || stripeStatus === "incomplete") return "past_due";
  return "trialing";
}

function normalizePlanFromStripe(sub: Stripe.Subscription): PlanKey {
  const priceId = sub.items.data[0]?.price?.id ?? "";
  if (priceId && PRICE_TO_PLAN[priceId]) return PRICE_TO_PLAN[priceId];

  const metadataPlan = sub.metadata?.plan;
  if (metadataPlan === "starter" || metadataPlan === "business" || metadataPlan === "enterprise") {
    return metadataPlan;
  }

  throw new Error(`Unable to resolve subscription plan from Stripe subscription ${sub.id}`);
}

function getNextTier(plan: PlanKey): UpgradeTargetPlan | null {
  if (plan === "starter") return "business";
  if (plan === "business") return "enterprise";
  return null;
}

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

async function upsertSubscription(params: {
  organizationId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string;
  plan: PlanKey;
  status: string;
  trialEnd: string | null;
  periodStart: string;
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
}) {
  const { error } = await supabaseAdmin
    .from("subscriptions")
    .upsert(
      {
        organization_id: params.organizationId,
        stripe_customer_id: params.stripeCustomerId,
        stripe_subscription_id: params.stripeSubscriptionId,
        plan: params.plan,
        status: params.status,
        trial_ends_at: params.trialEnd,
        current_period_start: params.periodStart,
        current_period_end: params.periodEnd,
        cancel_at_period_end: params.cancelAtPeriodEnd,
        migration_addon_status: null,
        migration_addon_tier: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id" }
    );

  if (error) {
    throw new Error(`Failed to sync upgraded subscription: ${error.message}`);
  }
}

Deno.serve(async (req) => {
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

    const body = await req.json().catch(() => null) as { targetPlan?: string; interval?: "month" | "year" } | null;
    const targetPlan = body?.targetPlan as UpgradeTargetPlan | undefined;
    const interval = body?.interval === "year" ? "year" : "month";
    if (!targetPlan || (targetPlan !== "business" && targetPlan !== "enterprise")) {
      return new Response(JSON.stringify({ error: "targetPlan must be 'business' or 'enterprise'" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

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

    if (profile.role !== "master_admin") {
      return new Response(JSON.stringify({ error: "Only master_admin can upgrade subscriptions" }), {
        status: 403,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const { data: existingSub, error: existingSubError } = await supabase
      .from("subscriptions")
      .select("stripe_subscription_id, stripe_customer_id, plan, status")
      .eq("organization_id", profile.organization_id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingSubError || !existingSub?.stripe_subscription_id) {
      return new Response(JSON.stringify({ error: "No active subscription found for this organization" }), {
        status: 404,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const stripeSub = await stripe.subscriptions.retrieve(existingSub.stripe_subscription_id);
    if (stripeSub.status === "canceled" || stripeSub.status === "incomplete_expired") {
      return new Response(JSON.stringify({ error: "Cannot upgrade a canceled subscription" }), {
        status: 409,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const currentPlan = normalizePlanFromStripe(stripeSub);
    const nextTier = getNextTier(currentPlan);
    if (!nextTier) {
      return new Response(JSON.stringify({ error: "Current plan is already enterprise. No further upgrades available." }), {
        status: 409,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (targetPlan !== nextTier) {
      return new Response(
        JSON.stringify({
          error: `Invalid upgrade path. Current plan '${currentPlan}' can only upgrade to '${nextTier}'.`,
        }),
        {
          status: 400,
          headers: { ...corsHeaders(req), "Content-Type": "application/json" },
        }
      );
    }

    const targetPriceId = interval === "year" ? ANNUAL_PRICE_IDS[targetPlan] : MONTHLY_PRICE_IDS[targetPlan];
    if (!targetPriceId) {
      return new Response(JSON.stringify({ error: `Missing Stripe price configuration for ${targetPlan} (${interval})` }), {
        status: 500,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }
    await ensureStripePriceMatchesPlan(stripe, targetPlan, targetPriceId, interval);

    const subscriptionItem = stripeSub.items.data[0];
    if (!subscriptionItem?.id) {
      throw new Error(`Stripe subscription ${stripeSub.id} has no updatable subscription item`);
    }

    const updatedSub = await stripe.subscriptions.update(stripeSub.id, {
      items: [{ id: subscriptionItem.id, price: targetPriceId }],
      proration_behavior: "create_prorations",
      metadata: {
        ...stripeSub.metadata,
        organization_id: profile.organization_id,
        supabase_user_id: user.id,
        plan: targetPlan,
      },
    });

    const updatedPlan = normalizePlanFromStripe(updatedSub);
    const orgStatus = normalizeOrgStatus(updatedSub.status);
    const stripeCustomerId =
      typeof updatedSub.customer === "string" ? updatedSub.customer : updatedSub.customer?.id ?? null;

    await upsertSubscription({
      organizationId: profile.organization_id,
      stripeCustomerId,
      stripeSubscriptionId: updatedSub.id,
      plan: updatedPlan,
      status: updatedSub.status,
      trialEnd: updatedSub.trial_end ? new Date(updatedSub.trial_end * 1000).toISOString() : null,
      periodStart: new Date(updatedSub.current_period_start * 1000).toISOString(),
      periodEnd: new Date(updatedSub.current_period_end * 1000).toISOString(),
      cancelAtPeriodEnd: updatedSub.cancel_at_period_end,
    });

    const { error: orgUpdateError } = await supabaseAdmin
      .from("organizations")
      .update({
        subscription_status: orgStatus,
        billing_owner_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.organization_id);
    if (orgUpdateError) {
      throw new Error(`Failed to sync organization status: ${orgUpdateError.message}`);
    }

    await captureServerEvent({
      event: "plan_upgrade_started",
      distinctId: user.id,
      actorUserId: user.id,
      organizationId: profile.organization_id,
      functionName: "upgrade-subscription-plan",
      dedupeKey: `upgrade-subscription-plan:${profile.organization_id}:${updatedSub.id}:${targetPlan}`,
      properties: {
        fromPlan: currentPlan,
        toPlan: targetPlan,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        plan: updatedPlan,
        status: updatedSub.status,
        currentPeriodEnd: new Date(updatedSub.current_period_end * 1000).toISOString(),
      }),
      {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("upgrade-subscription-plan error:", error);
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
