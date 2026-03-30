// Supabase Edge Function: stripe-webhook
// Handles Stripe webhook events to keep the subscriptions table in sync
// and promote/demote user roles based on payment status.
//
// Register this URL in your Stripe Dashboard → Webhooks:
//   https://<project-ref>.supabase.co/functions/v1/stripe-webhook
//
// Events to subscribe to in Stripe:
//   - checkout.session.completed
//   - customer.subscription.created
//   - customer.subscription.updated
//   - customer.subscription.deleted
//   - invoice.payment_failed
//
// ─── Dependency upgrades (2025) ──────────────────────────────────────────────
//  • stripe: 14.21.0 → 17.7.0  (via npm: specifier — no more esm.sh CDN)
//  • @supabase/supabase-js: unpinned @2 → 2.93.3 (via npm: specifier)
//  • serve: removed deno.land/std@0.177.0 — now using native Deno.serve()
//  • Stripe apiVersion: 2023-10-16 → 2024-11-20.acacia
//  • httpClient: removed — npm:stripe uses native fetch automatically

import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2.93.3";
import { captureServerEvent } from "../_shared/posthog.ts";

type PlanKey = "starter" | "business" | "enterprise";
type OrgStatus = "active" | "trialing" | "past_due" | "canceled";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      // @ts-expect-error — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
      apiVersion: "2024-11-20.acacia",
    })
  : null;
const PRICE_TO_PLAN: Record<string, PlanKey> = {
  [Deno.env.get("STRIPE_PRICE_STARTER") ?? ""]: "starter",
  [Deno.env.get("STRIPE_PRICE_BUSINESS") ?? ""]: "business",
  [Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? ""]: "enterprise",
  [Deno.env.get("STRIPE_PRICE_STARTER_ANNUAL") ?? ""]: "starter",
  [Deno.env.get("STRIPE_PRICE_BUSINESS_ANNUAL") ?? ""]: "business",
  [Deno.env.get("STRIPE_PRICE_ENTERPRISE_ANNUAL") ?? ""]: "enterprise",
};

// Service-role client so we can bypass RLS and write to subscriptions table
const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

Deno.serve(async (req) => {
  if (!stripe) {
    return new Response("Missing STRIPE_SECRET_KEY in function secrets", { status: 500 });
  }
  if (!webhookSecret) {
    return new Response("Missing STRIPE_WEBHOOK_SECRET in function secrets", { status: 500 });
  }

  const body = await req.text();
  const signature = req.headers.get("stripe-signature");

  if (!signature) {
    return new Response("Missing stripe-signature header", { status: 400 });
  }

  // ── Verify webhook signature ──────────────────────────────────────────────
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, webhookSecret);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    return new Response(`Webhook Error: ${(err as Error).message}`, { status: 400 });
  }

  console.log(`Stripe webhook received: ${event.id} (${event.type})`);

  try {
    switch (event.type) {

      // ── Checkout completed: subscription was just created ─────────────────
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== "subscription") break;

        // Retrieve the full subscription object from Stripe
        const stripeSubId = extractStripeId(session.subscription);
        if (!stripeSubId) {
          throw new Error("checkout.session.completed missing subscription id");
        }
        const stripeSub = await stripe.subscriptions.retrieve(stripeSubId);
        const preferredBillingUserId =
          session.metadata?.supabase_user_id ?? stripeSub.metadata?.supabase_user_id ?? null;

        const syncResult = await syncFromStripeSubscription(stripeSub, {
          organizationIdHint: session.metadata?.organization_id,
          billingOwnerUserIdHint: preferredBillingUserId,
        });

        // Promote the billing owner (or fallback org owner) to master_admin.
        await promoteOrgMasterAdmin(syncResult.organizationId, preferredBillingUserId);

        const checkoutAmount =
          typeof session.amount_total === "number" ? session.amount_total / 100 : null;
        const distinctId = preferredBillingUserId ?? `org:${syncResult.organizationId}`;

        await captureServerEvent({
          event: "checkout_completed",
          distinctId,
          actorUserId: preferredBillingUserId,
          organizationId: syncResult.organizationId,
          functionName: "stripe-webhook",
          dedupeKey: `checkout-completed:${session.id}`,
          properties: {
            plan: syncResult.plan,
            billingPeriod: "monthly",
            amount: checkoutAmount,
            stripeEventType: event.type,
          },
        });

        break;
      }

      // ── Subscription created/updated (plan change, renewal, etc.) ─────────
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const syncResult = await syncFromStripeSubscription(sub, {
          billingOwnerUserIdHint: sub.metadata?.supabase_user_id ?? null,
        });

        const previousStatus =
          event.type === "customer.subscription.updated"
            ? (event.data as { previous_attributes?: { status?: string } }).previous_attributes?.status
            : undefined;
        if (previousStatus === "trialing" && sub.status === "active") {
          await captureServerEvent({
            event: "trial_converted",
            distinctId: sub.metadata?.supabase_user_id ?? `org:${syncResult.organizationId}`,
            actorUserId: sub.metadata?.supabase_user_id ?? null,
            organizationId: syncResult.organizationId,
            functionName: "stripe-webhook",
            dedupeKey: `trial-converted:${syncResult.organizationId}:${sub.id}`,
            properties: {
              convertedToPlan: syncResult.plan,
              stripeEventType: event.type,
            },
          });
        }
        break;
      }

      // ── Subscription cancelled / ended ────────────────────────────────────
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const stripeCustomerId = extractStripeId(sub.customer);
        const existingSub = await findSubscriptionByStripeSubId(sub.id);
        const existingByCustomerId =
          stripeCustomerId ? await findSubscriptionByStripeCustomerId(stripeCustomerId) : null;
        const organizationId =
          sub.metadata?.organization_id ??
          existingSub?.organization_id ??
          existingByCustomerId?.organization_id;

        if (!organizationId) {
          throw new Error(`No organization found for canceled stripe subscription ${sub.id}`);
        }

        const billingOwnerUserId = await resolveBillingOwnerUserId(
          organizationId,
          sub.metadata?.supabase_user_id ?? null
        );

        const { error: subscriptionError } = await supabaseAdmin
          .from("subscriptions")
          .update({
            status: "canceled",
            cancel_at_period_end: true,
            pending_downgrade_plan: null,
            pending_downgrade_effective_at: null,
            stripe_schedule_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq("stripe_subscription_id", sub.id);
        if (subscriptionError) {
          throw new Error(`Failed to mark subscription canceled: ${subscriptionError.message}`);
        }

        const orgUpdatePayload: {
          subscription_status: OrgStatus;
          updated_at: string;
          billing_owner_user_id?: string;
        } = {
          subscription_status: "canceled",
          updated_at: new Date().toISOString(),
        };
        if (billingOwnerUserId) {
          orgUpdatePayload.billing_owner_user_id = billingOwnerUserId;
        }

        const { error: orgUpdateError } = await supabaseAdmin
          .from("organizations")
          .update(orgUpdatePayload)
          .eq("id", organizationId);
        if (orgUpdateError) {
          throw new Error(`Failed to update organization cancellation status: ${orgUpdateError.message}`);
        }

        // End-of-period cancellation: lock organization users to read_only.
        await demoteOrgUsersToReadOnly(organizationId);

        await captureServerEvent({
          event: "subscription_canceled",
          distinctId: billingOwnerUserId ?? `org:${organizationId}`,
          actorUserId: billingOwnerUserId ?? null,
          organizationId,
          functionName: "stripe-webhook",
          dedupeKey: `subscription-canceled:${sub.id}`,
          properties: {
            plan: normalizePlanFromStripe(sub),
            stripeEventType: event.type,
          },
        });
        break;
      }

      // ── Payment failed ────────────────────────────────────────────────────
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeSubId = invoice.subscription as string;
        if (stripeSubId) {
          const existingSub = await findSubscriptionByStripeSubId(stripeSubId);
          const { error: subscriptionError } = await supabaseAdmin
            .from("subscriptions")
            .update({ status: "past_due", updated_at: new Date().toISOString() })
            .eq("stripe_subscription_id", stripeSubId);
          if (subscriptionError) {
            throw new Error(`Failed to mark subscription past_due: ${subscriptionError.message}`);
          }
          if (existingSub?.organization_id) {
            const { error: orgUpdateError } = await supabaseAdmin
              .from("organizations")
              .update({ subscription_status: "past_due", updated_at: new Date().toISOString() })
              .eq("id", existingSub.organization_id);
            if (orgUpdateError) {
              throw new Error(`Failed to mark organization past_due: ${orgUpdateError.message}`);
            }
          }
        }
        break;
      }

      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Error processing webhook:", error);
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});

// ─── Helper: Upsert subscription record ──────────────────────────────────────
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
  pendingDowngradePlan: "starter" | "business" | null;
  pendingDowngradeEffectiveAt: string | null;
  stripeScheduleId: string | null;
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
        pending_downgrade_plan: params.pendingDowngradePlan,
        pending_downgrade_effective_at: params.pendingDowngradeEffectiveAt,
        stripe_schedule_id: params.stripeScheduleId,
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

  return "starter";
}

function normalizeOrgStatus(stripeStatus: string): OrgStatus {
  if (stripeStatus === "active") return "active";
  if (stripeStatus === "trialing") return "trialing";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired") return "canceled";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid" || stripeStatus === "incomplete") return "past_due";
  return "trialing";
}

function getPlanRank(plan: PlanKey): number {
  if (plan === "starter") return 1;
  if (plan === "business") return 2;
  return 3;
}

async function findSubscriptionByStripeSubId(stripeSubscriptionId: string) {
  const { data } = await supabaseAdmin
    .from("subscriptions")
    .select("organization_id")
    .eq("stripe_subscription_id", stripeSubscriptionId)
    .maybeSingle();
  return data;
}

async function findLatestSubscriptionByOrgId(organizationId: string) {
  const { data } = await supabaseAdmin
    .from("subscriptions")
    .select("pending_downgrade_plan, pending_downgrade_effective_at, stripe_schedule_id")
    .eq("organization_id", organizationId)
    .order("updated_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

async function findSubscriptionByStripeCustomerId(stripeCustomerId: string) {
  const { data } = await supabaseAdmin
    .from("subscriptions")
    .select("organization_id")
    .eq("stripe_customer_id", stripeCustomerId)
    .maybeSingle();
  return data;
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

async function syncFromStripeSubscription(
  sub: Stripe.Subscription,
  options?: {
    organizationIdHint?: string | null;
    billingOwnerUserIdHint?: string | null;
  }
) {
  const stripeCustomerId = extractStripeId(sub.customer);
  const existingBySubId = await findSubscriptionByStripeSubId(sub.id);
  const existingByCustomerId =
    stripeCustomerId ? await findSubscriptionByStripeCustomerId(stripeCustomerId) : null;

  const organizationId =
    sub.metadata?.organization_id ??
    options?.organizationIdHint ??
    existingBySubId?.organization_id ??
    existingByCustomerId?.organization_id;

  if (!organizationId) {
    throw new Error(`No organization found for stripe subscription ${sub.id}`);
  }

  const existingOrgSub = await findLatestSubscriptionByOrgId(organizationId);
  const plan = normalizePlanFromStripe(sub);
  const orgStatus = normalizeOrgStatus(sub.status);
  const stripeScheduleId = extractStripeId(sub.schedule) ?? existingOrgSub?.stripe_schedule_id ?? null;

  const pendingFromDb = existingOrgSub?.pending_downgrade_plan;
  const isPendingFromDbValid = pendingFromDb === "starter" || pendingFromDb === "business";
  const hasReachedPendingPlan =
    isPendingFromDbValid &&
    plan === pendingFromDb &&
    getPlanRank(plan) <= getPlanRank("business");
  const missingScheduleForPending = isPendingFromDbValid && !stripeScheduleId;

  const shouldClearPendingDowngrade =
    hasReachedPendingPlan || missingScheduleForPending || sub.cancel_at_period_end;

  const normalizedPendingPlan: "starter" | "business" | null =
    pendingFromDb === "starter" || pendingFromDb === "business" ? pendingFromDb : null;
  const pendingDowngradePlan = shouldClearPendingDowngrade
    ? null
    : normalizedPendingPlan;
  const pendingDowngradeEffectiveAt = shouldClearPendingDowngrade
    ? null
    : (existingOrgSub?.pending_downgrade_effective_at ?? null);

  await upsertSubscription({
    organizationId,
    stripeCustomerId,
    stripeSubscriptionId: sub.id,
    plan,
    status: sub.status,
    trialEnd: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
    periodStart: new Date(sub.current_period_start * 1000).toISOString(),
    periodEnd: new Date(sub.current_period_end * 1000).toISOString(),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    pendingDowngradePlan,
    pendingDowngradeEffectiveAt,
    stripeScheduleId: pendingDowngradePlan ? stripeScheduleId : null,
  });

  const billingOwnerUserId = await resolveBillingOwnerUserId(
    organizationId,
    options?.billingOwnerUserIdHint ?? sub.metadata?.supabase_user_id ?? null
  );

  const orgUpdatePayload: {
    subscription_status: OrgStatus;
    updated_at: string;
    billing_owner_user_id?: string;
  } = {
    subscription_status: orgStatus,
    updated_at: new Date().toISOString(),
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

  console.log(
    `Synced subscription ${sub.id} for org ${organizationId}: plan=${plan}, status=${sub.status}, orgStatus=${orgStatus}`
  );

  return { organizationId, plan, status: sub.status };
}

// ─── Helper: Promote billing owner (or fallback owner) to master_admin ───────
async function promoteOrgMasterAdmin(organizationId: string, preferredUserId?: string | null) {
  const targetOwnerId = await resolveBillingOwnerUserId(organizationId, preferredUserId);
  if (!targetOwnerId) return;

  const { error: promoteError } = await supabaseAdmin
    .from("profiles")
    .update({ role: "master_admin", updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("id", targetOwnerId);

  if (promoteError) {
    throw new Error(`Error promoting master_admin: ${promoteError.message}`);
  }

  const { error: orgError } = await supabaseAdmin
    .from("organizations")
    .update({
      billing_owner_user_id: targetOwnerId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", organizationId);
  if (orgError) {
    throw new Error(`Error persisting billing owner: ${orgError.message}`);
  }
}

// ─── Helper: Demote all org users to read_only at paid period end ────────────
async function demoteOrgUsersToReadOnly(organizationId: string) {
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ role: "read_only", updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId);

  if (error) {
    throw new Error(`Error demoting organization users to read_only: ${error.message}`);
  }
}
