# InventoryCTRL (iCTRL)

![React](https://img.shields.io/badge/React-18.3-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)
![Vite](https://img.shields.io/badge/Vite-5.4-blue)
![License](https://img.shields.io/badge/License-Proprietary-red)
![Status](https://img.shields.io/badge/Status-Active-green)

InventoryCTRL is a multi-tenant inventory management system built with React, TypeScript, Supabase, Stripe, and PostHog.

## Features

- Inventory management with categories and transaction logs
- Barcode/QR scanning workflows
- Organization-based multi-tenancy and role-based access
- Stripe subscription billing via Supabase Edge Functions
- PostHog product analytics instrumentation

## Administration and Verification

Organization permissions use `profiles.role` (`master_admin`, `admin`, `user`, or `read_only`).
Platform access uses the separate, protected `profiles.is_platform_admin` flag.
A platform administrator can remain their organization's owner and `master_admin`;
an ordinary organization owner does not receive cross-organization permissions.
Platform promotion and revocation preserve organization membership and role.

Admin actions run through guarded `SECURITY DEFINER` RPCs, not direct access to
`auth.users`. Terms acceptance remains required and belongs to the signed-in user.
Do not change applied migrations: migration `20261004000014` corrects the earlier
recursive policies and mismatched audit inserts.

Run the frontend suite with `npm test`. After applying migrations, exercise actual
database roles and mutations with the rollback-only regression:

```bash
npx supabase db query --linked --file supabase/tests/admin_authority.sql
```

The database regression creates isolated fixtures and rolls back all changes.
It checks both admin scopes, tenant isolation, legal status, invitations, trial
changes, platform promotion/revocation, organization deletion, and audit records.

Migration `20261004000015` supplies the existing Total Items card from actual
inventory counts, excluding soft-deleted organizations.

## Quick Start

```bash
git clone https://github.com/rickadipa/IMStool.git
cd IMStool
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

## Environment Variables (Frontend)

Required:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
```

Optional:

```env
# Canonical public URL used in auth redirects and emails
VITE_PUBLIC_APP_URL=https://ictrl.app

# Compatibility fallback if needed
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx

# PostHog (leave unset to disable analytics)
VITE_POSTHOG_API_KEY=phc_xxx
VITE_POSTHOG_HOST=https://app.posthog.com
```

## Stripe and Supabase Secrets (Server-side)

Set these in Supabase Edge Function secrets, not in `.env`:

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_STARTER`
- `STRIPE_PRICE_BUSINESS`
- `STRIPE_PRICE_ENTERPRISE`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ALLOWED_ORIGIN`
- `SITE_URL`
- `APP_URL` (optional; used by invitation and trial email flows)

## Documentation

Documentation is indexed at `docs/README.md`.

- `docs/GETTING_STARTED.md`
- `docs/DEPLOYMENT.md`
- `docs/ARCHITECTURE.md`
- `docs/STRIPE_SETUP.md`
- `docs/SUBSCRIPTION_STRATEGY.md`
- `docs/reference/`
- `docs/runbooks/`

## Project Structure

```text
IMStool/
  src/                   # Frontend app
  supabase/functions/    # Edge Functions
  supabase/migrations/   # SQL migrations
  docs/                  # Product + operations docs
  Images/                # Screenshots
```

## License

Proprietary software. All rights reserved.
