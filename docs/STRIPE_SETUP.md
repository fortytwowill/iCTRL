# Stripe Setup Guide

Complete these steps once to connect IMStool to Stripe for billing.

---

## 1. Create a Stripe Account

1. Go to [https://stripe.com](https://stripe.com) and click **Start now**.
2. Complete the registration and verify your email.
3. You'll land on the Stripe Dashboard.

> 💡 While testing, stay in **Test mode** (toggle in the top-left of the Stripe dashboard).

---

## 2. Create Subscription Products (3 Plans)

Go to **Products** → **+ Add product** and create the following 3 products:

### Starter Plan
- **Name:** Starter
- **Pricing model:** Standard pricing
- **Price:** $29.00 USD / month (recurring)
- Click **Save product** — copy the **Price ID** (starts with `price_...`)

### Business Plan
- **Name:** Business
- **Pricing model:** Standard pricing
- **Price:** $79.00 USD / month (recurring)
- Copy the **Price ID**

### Enterprise Plan
- **Name:** Enterprise
- **Pricing model:** Standard pricing
- **Price:** $179.00 USD / month (recurring)
- Copy the **Price ID**

---

## 3. Create Migration Add-on Products (One-time)

Still in **Products**, create 3 more one-time products:

| Product Name              | Price    | Notes              |
|---------------------------|----------|--------------------|
| Onboarding Setup - Tier 1 | $99.00   | Up to 200 items    |
| Onboarding Setup - Tier 2 | $199.00  | 201–1,000 items    |
| Onboarding Setup - Tier 3 | $399.00  | 1,001–2,000 items  |

For each: set **Pricing model** → **One time** (not recurring). Copy the Price ID.

---

## 4. Get Your API Keys

Go to **Developers** → **API keys**:

- Copy **Publishable key** (starts with `pk_test_...` or `pk_live_...`)
- Copy **Secret key** (starts with `sk_test_...` or `sk_live_...`)

> ⚠️ Never expose the **Secret key** in your frontend. It only goes in the Supabase Edge Function secrets.

---

## 5. Configure Supabase Edge Function Secrets

In your terminal, run the following commands (replace the placeholder values):

```bash
# Stripe keys
supabase secrets set STRIPE_SECRET_KEY=sk_test_YOUR_SECRET_KEY
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_YOUR_WEBHOOK_SECRET   # set after step 6

# Stripe Price IDs for subscription plans
supabase secrets set STRIPE_PRICE_STARTER=price_XXXXXXXXXXXXXXXX
supabase secrets set STRIPE_PRICE_BUSINESS=price_XXXXXXXXXXXXXXXX
supabase secrets set STRIPE_PRICE_ENTERPRISE=price_XXXXXXXXXXXXXXXX

# Stripe Price IDs for migration add-ons (one-time)
supabase secrets set STRIPE_PRICE_MIGRATION_TIER1=price_XXXXXXXXXXXXXXXX
supabase secrets set STRIPE_PRICE_MIGRATION_TIER2=price_XXXXXXXXXXXXXXXX
supabase secrets set STRIPE_PRICE_MIGRATION_TIER3=price_XXXXXXXXXXXXXXXX
```

---

## 6. Deploy the Edge Functions

```bash
supabase functions deploy create-checkout-session
supabase functions deploy stripe-webhook
```

Note the URL of the `stripe-webhook` function. It will look like:
```
https://<your-project-ref>.supabase.co/functions/v1/stripe-webhook
```

---

## 7. Register the Webhook in Stripe

Go to **Developers** → **Webhooks** → **+ Add endpoint**:

- **Endpoint URL:** `https://<your-project-ref>.supabase.co/functions/v1/stripe-webhook`
- **Listen to:** Select these events:
  - `checkout.session.completed`
  - `customer.subscription.created`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
  - `invoice.payment_failed`

Click **Add endpoint**. Then click **Reveal** under **Signing secret** — copy the value (`whsec_...`).

Run the secret command from Step 5 to set `STRIPE_WEBHOOK_SECRET`.

---

## 8. Update the Frontend .env

Add the Stripe publishable key to your `.env` file:

```env
VITE_STRIPE_PUBLISHABLE_KEY=pk_test_YOUR_PUBLISHABLE_KEY
```

> This is safe to expose in the frontend (it's the public key).

---

## 9. Apply the Database Migrations

Run these migrations in the Supabase SQL Editor or via the CLI:

```bash
supabase db push
```

Or apply them manually in order:
1. `20260224000000_org_name_and_trial.sql`
2. `20260225000000_subscriptions.sql`

---

## 10. Test the Flow

1. Create a new account on your app (use a test email)
2. You should be redirected to `/subscribe` after login
3. Select a plan and click **Subscribe**
4. Use Stripe test card: `4242 4242 4242 4242` (any future date, any CVC)
5. Complete checkout — Stripe fires webhook → user gets `master_admin` role
6. You should be redirected to the dashboard with full access

### Test Cards Reference
| Card Number        | Scenario            |
|--------------------|---------------------|
| 4242 4242 4242 4242 | Success             |
| 4000 0000 0000 0002 | Card declined       |
| 4000 0000 0000 9995 | Insufficient funds  |

---

## Going Live

1. Toggle Stripe dashboard to **Live mode**
2. Replace all `pk_test_` / `sk_test_` / `price_` / `whsec_` values with live equivalents
3. Update the Supabase Edge Function secrets with live values
4. Register a new webhook endpoint in Live mode
