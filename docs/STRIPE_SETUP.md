# Stripe Setup

## Purpose

Configure Stripe billing for InventoryCTRL and connect it to Supabase Edge Functions.

## Audience

Engineers enabling paid subscriptions.

## 1. Create Stripe products and monthly prices

Create recurring monthly prices for:

- `starter`: 59.99 USD/month
- `business`: 99.99 USD/month
- `enterprise`: 149.99 USD/month

Copy each `price_...` ID.

## 2. Collect Stripe keys

From Stripe Dashboard:

- Publishable key (`pk_...`) for Stripe-hosted flows (not currently required by frontend)
- Secret key (`sk_...`)
- Webhook signing secret (`whsec_...`) after webhook endpoint creation

## 3. Set Supabase secrets

```bash
supabase secrets set STRIPE_SECRET_KEY=sk_test_xxx
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_xxx
supabase secrets set STRIPE_PRICE_STARTER=price_xxx
supabase secrets set STRIPE_PRICE_BUSINESS=price_xxx
supabase secrets set STRIPE_PRICE_ENTERPRISE=price_xxx
```

Required companion secrets:

```bash
supabase secrets set ALLOWED_ORIGIN=https://your-frontend-domain.com
supabase secrets set SITE_URL=https://your-frontend-domain.com
```

## 4. Deploy billing functions

```bash
supabase functions deploy create-checkout-session
supabase functions deploy stripe-webhook
```

## 5. Configure webhook in Stripe

Endpoint:

```text
https://<project-ref>.supabase.co/functions/v1/stripe-webhook
```

Subscribe to events:

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

## 6. Function auth expectations

- `create-checkout-session`: JWT required
- `stripe-webhook`: JWT not required (`verify_jwt = false`), signature required

See `supabase/config.toml` and `docs/reference/stripe-secrets-and-config.md`.

## 7. Validate end-to-end

1. Open `/subscribe`.
2. Start checkout for a plan.
3. Complete payment with Stripe test card `4242 4242 4242 4242`.
4. Verify DB updates:

- `subscriptions.status` reflects Stripe state.
- `organizations.subscription_status` becomes `active`.

## 8. Go-live checklist

1. Replace test keys/prices with live values.
2. Register live-mode webhook endpoint.
3. Re-run full validation flow.

## Related docs

- `docs/reference/stripe-billing-flow.md`
- `docs/runbooks/stripe-webhook-operations.md`
