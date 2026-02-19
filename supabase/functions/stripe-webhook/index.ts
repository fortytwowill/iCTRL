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

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  // @ts-ignore — apiVersion is validated by Stripe at runtime; type is SDK-version-locked
  apiVersion: "2024-11-20.acacia",
});

const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;

// Service-role client so we can bypass RLS and write to subscriptions table
const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

Deno.serve(async (req) => {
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

  console.log(`Stripe webhook received: ${event.type}`);

  try {
    switch (event.type) {

      // ── Checkout completed: subscription was just created ─────────────────
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode !== "subscription") break;

        const organizationId = session.metadata?.organization_id;
        const plan = session.metadata?.plan ?? "starter";
        const migrationTier = session.metadata?.migration_tier || null;

        if (!organizationId) {
          console.error("No organization_id in session metadata");
          break;
        }

        // Retrieve the full subscription object from Stripe
        const stripeSubId = session.subscription as string;
        const stripeSub = await stripe.subscriptions.retrieve(stripeSubId);

        await upsertSubscription({
          organizationId,
          stripeCustomerId: session.customer as string,
          stripeSubscriptionId: stripeSubId,
          plan,
          status: stripeSub.status,
          trialEnd: stripeSub.trial_end ? new Date(stripeSub.trial_end * 1000).toISOString() : null,
          periodStart: new Date(stripeSub.current_period_start * 1000).toISOString(),
          periodEnd: new Date(stripeSub.current_period_end * 1000).toISOString(),
          cancelAtPeriodEnd: stripeSub.cancel_at_period_end,
          migrationTier: migrationTier || null,
        });

        // Promote the organization's first master admin user role
        await promoteOrgMasterAdmin(organizationId);

        // Update organization subscription_status
        await supabaseAdmin
          .from("organizations")
          .update({ subscription_status: "active" })
          .eq("id", organizationId);

        break;
      }

      // ── Subscription updated (plan change, renewal, etc.) ─────────────────
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const organizationId = sub.metadata?.organization_id;
        if (!organizationId) {
          // Try to look up by stripe_subscription_id
          const { data: existingSub } = await supabaseAdmin
            .from("subscriptions")
            .select("organization_id")
            .eq("stripe_subscription_id", sub.id)
            .single();
          if (!existingSub) break;

          await updateSubscriptionStatus(sub, existingSub.organization_id);
        } else {
          await updateSubscriptionStatus(sub, organizationId);
        }
        break;
      }

      // ── Subscription cancelled / ended ────────────────────────────────────
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;

        const { data: existingSub } = await supabaseAdmin
          .from("subscriptions")
          .select("organization_id")
          .eq("stripe_subscription_id", sub.id)
          .single();

        if (existingSub) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "canceled", updated_at: new Date().toISOString() })
            .eq("stripe_subscription_id", sub.id);

          // Update org status
          await supabaseAdmin
            .from("organizations")
            .update({ subscription_status: "canceled" })
            .eq("id", existingSub.organization_id);

          // Demote master_admin back to 'user' on cancel
          await demoteOrgMasterAdmins(existingSub.organization_id);
        }
        break;
      }

      // ── Payment failed ────────────────────────────────────────────────────
      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeSubId = invoice.subscription as string;
        if (stripeSubId) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "past_due", updated_at: new Date().toISOString() })
            .eq("stripe_subscription_id", stripeSubId);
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
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  plan: string;
  status: string;
  trialEnd: string | null;
  periodStart: string;
  periodEnd: string;
  cancelAtPeriodEnd: boolean;
  migrationTier: string | null;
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
        migration_addon_status: params.migrationTier ? "paid" : null,
        migration_addon_tier: params.migrationTier,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id" }
    );

  if (error) console.error("Error upserting subscription:", error);
}

// ─── Helper: Update subscription status from a Stripe Subscription object ────
async function updateSubscriptionStatus(sub: Stripe.Subscription, organizationId: string) {
  const plan = sub.metadata?.plan ?? "starter";

  const { error } = await supabaseAdmin
    .from("subscriptions")
    .update({
      plan,
      status: sub.status,
      trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
      current_period_start: new Date(sub.current_period_start * 1000).toISOString(),
      current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
      cancel_at_period_end: sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    })
    .eq("stripe_subscription_id", sub.id);

  if (error) console.error("Error updating subscription status:", error);

  // Sync org-level status
  const orgStatus = sub.status === "active"   ? "active"
    : sub.status === "past_due"               ? "past_due"
    : sub.status === "canceled"               ? "canceled"
    : "trialing";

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
