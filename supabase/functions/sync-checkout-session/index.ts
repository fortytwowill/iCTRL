import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type PlanKey = "starter" | "business" | "enterprise";
type OrgStatus = "active" | "trialing" | "past_due" | "canceled";
type UserRole = "master_admin" | "admin" | "user" | "read_only";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      // @ts-expect-error apiVersion is runtime-validated by Stripe
      apiVersion: "2024-11-20.acacia",
    })
  : null;

const configuredOrigin = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const allowedOrigins = configuredOrigin
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const PRICE_IDS: Record<PlanKey, string> = {
  starter: Deno.env.get("STRIPE_PRICE_STARTER") ?? "",
  business: Deno.env.get("STRIPE_PRICE_BUSINESS") ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? "",
};

const ANNUAL_PRICE_IDS: Record<PlanKey, string> = {
  starter: Deno.env.get("STRIPE_PRICE_STARTER_ANNUAL") ?? "",
  business: Deno.env.get("STRIPE_PRICE_BUSINESS_ANNUAL") ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE_ANNUAL") ?? "",
};

const PRICE_TO_PLAN: Record<string, PlanKey> = {
  [PRICE_IDS.starter]: "starter",
  [PRICE_IDS.business]: "business",
  [PRICE_IDS.enterprise]: "enterprise",
  [ANNUAL_PRICE_IDS.starter]: "starter",
  [ANNUAL_PRICE_IDS.business]: "business",
  [ANNUAL_PRICE_IDS.enterprise]: "enterprise",
};
const PLAN_PRICES: Record<PlanKey, number> = {
  starter: 59.99,
  business: 99.99,
  enterprise: 149.99,
};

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

function extractStripeId(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value && typeof (value as { id: unknown }).id === "string") {
    return (value as { id: string }).id;
  }
  return null;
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

function normalizeOrgStatus(stripeStatus: string): OrgStatus {
  if (stripeStatus === "active") return "active";
  if (stripeStatus === "trialing") return "trialing";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "canceled";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid" || stripeStatus === "incomplete") return "past_due";
  return "trialing";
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
    throw new Error(`Error upserting subscription: ${error.message}`);
  }
}

async function resolveBillingOwnerUserId(
  organizationId: string,
  preferredUserId?: string | null
) {
  if (preferredUserId) {
    const { data: preferredProfile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", preferredUserId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (preferredProfile?.id) return preferredProfile.id;
  }

  const { data: organization } = await supabaseAdmin
    .from("organizations")
    .select("billing_owner_user_id")
    .eq("id", organizationId)
    .maybeSingle();
  if (organization?.billing_owner_user_id) {
    const { data: ownerProfile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("id", organization.billing_owner_user_id)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (ownerProfile?.id) return ownerProfile.id;
  }

  const { data: latestMasterAdmin } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("role", "master_admin")
    .order("updated_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestMasterAdmin?.id) return latestMasterAdmin.id;

  const { data: earliestProfile } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return earliestProfile?.id ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (!stripe) {
    return new Response(JSON.stringify({ error: "Missing STRIPE_SECRET_KEY in function secrets" }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }

  try {
    const token = extractBearerToken(req.headers.get("authorization"));
    if (!token) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const supabaseAuth = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );

    const { data: userData, error: userError } = await supabaseAuth.auth.getUser(token);
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: "Invalid JWT token" }), {
        status: 401,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }
    const user = userData.user;

    const body = await req.json().catch(() => ({}));
    const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
    if (!sessionId || !sessionId.startsWith("cs_")) {
      return new Response(JSON.stringify({ error: "Invalid checkout session id" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id, organization_id, role")
      .eq("id", user.id)
      .single<{ id: string; organization_id: string | null; role: UserRole }>();

    if (profileError || !profile?.organization_id) {
      return new Response(JSON.stringify({ error: "Profile not found for authenticated user" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["subscription", "customer"],
    });

    if (session.mode !== "subscription") {
      return new Response(JSON.stringify({ error: "Checkout session is not a subscription session" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (session.status !== "complete") {
      return new Response(JSON.stringify({ error: `Checkout session not complete: ${session.status}` }), {
        status: 409,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    let stripeSub: Stripe.Subscription | null = null;
    if (typeof session.subscription === "string") {
      stripeSub = await stripe.subscriptions.retrieve(session.subscription);
    } else if (session.subscription && typeof session.subscription === "object") {
      stripeSub = session.subscription as Stripe.Subscription;
    }

    if (!stripeSub) {
      return new Response(JSON.stringify({ error: "Checkout session does not contain a subscription" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const stripeCustomerId = extractStripeId(stripeSub.customer);
    const customerObject =
      typeof session.customer === "string" ? null : (session.customer as Stripe.Customer | null);
    const organizationId =
      session.metadata?.organization_id ??
      stripeSub.metadata?.organization_id ??
      customerObject?.metadata?.organization_id ??
      null;

    if (!organizationId) {
      return new Response(JSON.stringify({ error: "No organization found in checkout session metadata" }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    if (organizationId !== profile.organization_id) {
      return new Response(JSON.stringify({ error: "Checkout session organization mismatch" }), {
        status: 403,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const { data: organization, error: orgError } = await supabaseAdmin
      .from("organizations")
      .select("billing_owner_user_id, subscription_status")
      .eq("id", organizationId)
      .single<{ billing_owner_user_id: string | null; subscription_status: OrgStatus | null }>();
    if (orgError) {
      return new Response(JSON.stringify({ error: `Unable to load organization: ${orgError.message}` }), {
        status: 400,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const canSync =
      profile.role === "master_admin" ||
      (profile.role === "read_only" && organization.billing_owner_user_id === user.id);

    if (!canSync) {
      return new Response(JSON.stringify({ error: "Only master_admin or billing owner can sync checkout sessions" }), {
        status: 403,
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      });
    }

    const plan = normalizePlanFromStripe(stripeSub);
    const orgStatus = normalizeOrgStatus(stripeSub.status);
    const billingOwnerUserId = await resolveBillingOwnerUserId(organizationId, user.id);
    const nowIso = new Date().toISOString();

    await upsertSubscription({
      organizationId,
      stripeCustomerId,
      stripeSubscriptionId: stripeSub.id,
      plan,
      status: stripeSub.status,
      trialEnd: stripeSub.trial_end ? new Date(stripeSub.trial_end * 1000).toISOString() : null,
      periodStart: new Date(stripeSub.current_period_start * 1000).toISOString(),
      periodEnd: new Date(stripeSub.current_period_end * 1000).toISOString(),
      cancelAtPeriodEnd: stripeSub.cancel_at_period_end,
    });

    const orgUpdatePayload: {
      subscription_status: OrgStatus;
      updated_at: string;
      billing_owner_user_id?: string;
    } = {
      subscription_status: orgStatus,
      updated_at: nowIso,
    };
    if (billingOwnerUserId) {
      orgUpdatePayload.billing_owner_user_id = billingOwnerUserId;
    }

    const { error: orgUpdateError } = await supabaseAdmin
      .from("organizations")
      .update(orgUpdatePayload)
      .eq("id", organizationId);
    if (orgUpdateError) {
      throw new Error(`Failed to update organization subscription status: ${orgUpdateError.message}`);
    }

    const { error: promoteError } = await supabaseAdmin
      .from("profiles")
      .update({ role: "master_admin", updated_at: nowIso })
      .eq("id", user.id)
      .eq("organization_id", organizationId);
    if (promoteError) {
      throw new Error(`Failed to promote billing user to master_admin: ${promoteError.message}`);
    }

    const checkoutAmount =
      typeof session.amount_total === "number" ? session.amount_total / 100 : PLAN_PRICES[plan];

    await captureServerEvent({
      event: "checkout_completed",
      distinctId: user.id,
      actorUserId: user.id,
      organizationId,
      functionName: "sync-checkout-session",
      dedupeKey: `checkout-completed:${sessionId}`,
      properties: {
        plan,
        billingPeriod: "monthly",
        amount: checkoutAmount,
      },
    });

    if (organization.subscription_status === "trialing" && orgStatus === "active") {
      await captureServerEvent({
        event: "trial_converted",
        distinctId: user.id,
        actorUserId: user.id,
        organizationId,
        functionName: "sync-checkout-session",
        dedupeKey: `trial-converted:${organizationId}:${sessionId}`,
        properties: {
          convertedToPlan: plan,
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        organizationId,
        plan,
        status: stripeSub.status,
        orgStatus,
        stripeSubscriptionId: stripeSub.id,
      }),
      {
        headers: { ...corsHeaders(req), "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("sync-checkout-session error:", error);
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders(req), "Content-Type": "application/json" },
    });
  }
});
