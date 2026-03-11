import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type PaidPlan = "starter" | "business" | "enterprise";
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

const PRICE_IDS: Record<PaidPlan, string> = {
  starter: Deno.env.get("STRIPE_PRICE_STARTER") ?? "",
  business: Deno.env.get("STRIPE_PRICE_BUSINESS") ?? "",
  enterprise: Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? "",
};

const PRICE_TO_PLAN: Record<string, PaidPlan> = {
  [PRICE_IDS.starter]: "starter",
  [PRICE_IDS.business]: "business",
  [PRICE_IDS.enterprise]: "enterprise",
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

function json(req: Request, status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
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

function normalizeOrgStatus(stripeStatus: string): OrgStatus {
  if (stripeStatus === "active") return "active";
  if (stripeStatus === "trialing") return "trialing";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "canceled";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid" || stripeStatus === "incomplete") return "past_due";
  return "trialing";
}

function normalizePlanFromStripe(sub: Stripe.Subscription): PaidPlan {
  const priceId = sub.items.data[0]?.price?.id ?? "";
  if (priceId && PRICE_TO_PLAN[priceId]) return PRICE_TO_PLAN[priceId];

  const metadataPlan = sub.metadata?.plan;
  if (metadataPlan === "starter" || metadataPlan === "business" || metadataPlan === "enterprise") {
    return metadataPlan;
  }

  throw new Error(`Unable to resolve subscription plan from Stripe subscription ${sub.id}`);
}

async function clearStripeScheduleIfPresent(stripeClient: Stripe, scheduleId: string) {
  const schedule = await stripeClient.subscriptionSchedules.retrieve(scheduleId);
  if (schedule.status === "active" || schedule.status === "not_started") {
    await stripeClient.subscriptionSchedules.release(schedule.id);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (req.method !== "POST") {
    return json(req, 405, { error: "Method not allowed" });
  }

  try {
    if (!stripe) {
      return json(req, 500, { error: "Missing STRIPE_SECRET_KEY in function secrets" });
    }

    const rawAuthHeader = req.headers.get("Authorization") ?? req.headers.get("authorization");
    const accessToken = extractBearerToken(rawAuthHeader);
    if (!accessToken) {
      return json(req, 401, { error: "Missing authorization header" });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: `Bearer ${accessToken}` } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !user) {
      return json(req, 401, { error: "Unauthorized" });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("organization_id, role")
      .eq("id", user.id)
      .single();
    if (profileError || !profile?.organization_id) {
      return json(req, 400, { error: "No organization linked to user" });
    }
    if (profile.role !== "master_admin") {
      return json(req, 403, { error: "Only master_admin can cancel subscriptions" });
    }

    const { data: existingSub, error: existingSubError } = await supabase
      .from("subscriptions")
      .select("stripe_subscription_id, stripe_schedule_id")
      .eq("organization_id", profile.organization_id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingSubError) throw existingSubError;
    if (!existingSub?.stripe_subscription_id) {
      return json(req, 404, { error: "No active subscription found for this organization" });
    }

    const stripeSub = await stripe.subscriptions.retrieve(existingSub.stripe_subscription_id);
    if (stripeSub.status === "canceled" || stripeSub.status === "incomplete_expired") {
      return json(req, 409, { error: "Subscription is already canceled" });
    }

    const scheduleId = extractStripeId(stripeSub.schedule) ?? existingSub.stripe_schedule_id ?? null;
    if (scheduleId) {
      await clearStripeScheduleIfPresent(stripe, scheduleId);
    }

    const effectivePlan = normalizePlanFromStripe(stripeSub);
    const updatedSub = stripeSub.cancel_at_period_end
      ? stripeSub
      : await stripe.subscriptions.update(stripeSub.id, {
          cancel_at_period_end: true,
          metadata: {
            ...stripeSub.metadata,
            organization_id: profile.organization_id,
            supabase_user_id: user.id,
            plan: effectivePlan,
          },
        });

    const { error: subUpdateError } = await supabaseAdmin
      .from("subscriptions")
      .update({
        stripe_subscription_id: updatedSub.id,
        stripe_customer_id: extractStripeId(updatedSub.customer),
        plan: effectivePlan,
        status: updatedSub.status,
        trial_ends_at: updatedSub.trial_end ? new Date(updatedSub.trial_end * 1000).toISOString() : null,
        current_period_start: new Date(updatedSub.current_period_start * 1000).toISOString(),
        current_period_end: new Date(updatedSub.current_period_end * 1000).toISOString(),
        cancel_at_period_end: true,
        pending_downgrade_plan: null,
        pending_downgrade_effective_at: null,
        stripe_schedule_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", profile.organization_id);
    if (subUpdateError) {
      throw new Error(`Failed to persist cancellation metadata: ${subUpdateError.message}`);
    }

    const { error: orgUpdateError } = await supabaseAdmin
      .from("organizations")
      .update({
        subscription_status: normalizeOrgStatus(updatedSub.status),
        billing_owner_user_id: user.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", profile.organization_id);
    if (orgUpdateError) {
      throw new Error(`Failed to sync organization subscription state: ${orgUpdateError.message}`);
    }

    await captureServerEvent({
      event: "subscription_canceled",
      distinctId: user.id,
      actorUserId: user.id,
      organizationId: profile.organization_id,
      functionName: "cancel-subscription",
      dedupeKey: `cancel-subscription:${profile.organization_id}:${updatedSub.id}`,
      properties: {
        plan: effectivePlan,
      },
    });

    return json(req, 200, {
      success: true,
      cancelAtPeriodEnd: true,
      effectiveAt: new Date(updatedSub.current_period_end * 1000).toISOString(),
      status: updatedSub.status,
    });
  } catch (error) {
    console.error("cancel-subscription error:", error);
    return json(req, 500, { error: (error as Error).message });
  }
});
