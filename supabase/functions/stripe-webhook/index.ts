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

type PlanKey = "starter" | "business" | "enterprise";
type OrgStatus = "active" | "trialing" | "past_due" | "canceled";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";
const stripe = stripeSecretKey
  ? new Stripe(stripeSecretKey, {
      // @ts-ignore — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
      apiVersion: "2024-11-20.acacia",
    })
  : null;
const PRICE_TO_PLAN: Record<string, PlanKey> = {
  [Deno.env.get("STRIPE_PRICE_STARTER") ?? ""]: "starter",
  [Deno.env.get("STRIPE_PRICE_BUSINESS") ?? ""]: "business",
  [Deno.env.get("STRIPE_PRICE_ENTERPRISE") ?? ""]: "enterprise",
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

        const organizationId = session.metadata?.organization_id;

        if (!organizationId) {
          console.error("No organization_id in session metadata");
          break;
        }

        // Retrieve the full subscription object from Stripe
        const stripeSubId = extractStripeId(session.subscription);
        if (!stripeSubId) {
          console.error("checkout.session.completed missing subscription id");
          break;
        }
        const stripeSub = await stripe.subscriptions.retrieve(stripeSubId);

        await syncFromStripeSubscription(stripeSub, organizationId);

        // Promote the organization's first master admin user role
        await promoteOrgMasterAdmin(organizationId);

        break;
      }

      // ── Subscription created/updated (plan change, renewal, etc.) ─────────
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        await syncFromStripeSubscription(sub);
        break;
      }

      // ── Subscription cancelled / ended ────────────────────────────────────
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;

        const existingSub = await findSubscriptionByStripeSubId(sub.id);
        const organizationId = sub.metadata?.organization_id ?? existingSub?.organization_id;

        if (organizationId) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "canceled", updated_at: new Date().toISOString() })
            .eq("stripe_subscription_id", sub.id);

          // Update org status
          await supabaseAdmin
            .from("organizations")
            .update({ subscription_status: "canceled" })
            .eq("id", organizationId);

          // Demote master_admin back to 'user' on cancel
          await demoteOrgMasterAdmins(organizationId);
        }
        break;
      }

      // ── Payment failed ────────────────────────────────────────────────────
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeSubId = invoice.subscription as string;
        if (stripeSubId) {
          const existingSub = await findSubscriptionByStripeSubId(stripeSubId);
          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "past_due", updated_at: new Date().toISOString() })
            .eq("stripe_subscription_id", stripeSubId);
          if (existingSub?.organization_id) {
            await supabaseAdmin
              .from("organizations")
              .update({ subscription_status: "past_due" })
              .eq("id", existingSub.organization_id);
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

  if (error) console.error("Error upserting subscription:", error);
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

async function findSubscriptionByStripeSubId(stripeSubscriptionId: string) {
  const { data } = await supabaseAdmin
    .from("subscriptions")
    .select("organization_id")
    .eq("stripe_subscription_id", stripeSubscriptionId)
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

async function syncFromStripeSubscription(sub: Stripe.Subscription, organizationIdHint?: string) {
  const stripeCustomerId = extractStripeId(sub.customer);
  const existingBySubId = await findSubscriptionByStripeSubId(sub.id);
  const existingByCustomerId =
    stripeCustomerId ? await findSubscriptionByStripeCustomerId(stripeCustomerId) : null;

  const organizationId =
    sub.metadata?.organization_id ??
    organizationIdHint ??
    existingBySubId?.organization_id ??
    existingByCustomerId?.organization_id;

  if (!organizationId) {
    console.error(`No organization found for stripe subscription ${sub.id}`);
    return;
  }

  const plan = normalizePlanFromStripe(sub);
  const orgStatus = normalizeOrgStatus(sub.status);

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
  });

  console.log(
    `Synced subscription ${sub.id} for org ${organizationId}: plan=${plan}, status=${sub.status}, orgStatus=${orgStatus}`
  );

  await supabaseAdmin
    .from("organizations")
    .update({ subscription_status: orgStatus })
    .eq("id", organizationId);
}

// ─── Helper: Promote the founding user of an org to master_admin ──────────────
async function promoteOrgMasterAdmin(organizationId: string) {
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, role")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: true })
    .limit(1);

  if (!profiles || profiles.length === 0) return;

  const ownerId = profiles[0].id;
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ role: "master_admin", updated_at: new Date().toISOString() })
    .eq("id", ownerId);

  if (error) console.error("Error promoting master_admin:", error);
}

// ─── Helper: Demote all master_admins in an org back to 'user' on cancellation ─
async function demoteOrgMasterAdmins(organizationId: string) {
  const { error } = await supabaseAdmin
    .from("profiles")
    .update({ role: "user", updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("role", "master_admin");

  if (error) console.error("Error demoting master_admins:", error);
}
