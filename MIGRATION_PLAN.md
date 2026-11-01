# iCTRL → Open-Source Self-Hosted Migration Plan

## Overview
Fork of InventoryCtrl (`rickadipa/InventoryCtrl`) refactored into **iCTRL**, an open-source self-hosted inventory management system.

## Target Stack
- **Auth**: better-auth (email/password, orgs, invites, platform-admin)
- **DB**: PostgreSQL + Drizzle ORM (postgres.js driver)
- **Server**: Express 5 (API + static SPA)
- **UI**: Mantine v7 (replacing Tailwind/shadcn)
- **AI**: Puter.js (keyless, user-pays)
- **Billing**: Removed (unlimited usage)

## Completed Steps

### Step 1: SaaS Removal ✅
- Removed Stripe, PostHog, legal gating, and billing limits.
- Deleted non-runtime directories (`remotion-video`, `landing_page`, etc.).
- Rebranded package to `ictl@0.1.0`.

### Step 2: Backend & Auth Migration ✅
- Implemented better-auth with Drizzle adapter.
- Created consolidated PostgreSQL schema (`server/src/db/schema.ts`).
- Built Express server with health checks and auth endpoints.
- Verified sign-up/login flows and database connectivity.

### Step 3: UI Migration (In Progress)
- Installed Mantine v7.
- Integrated `MantineProvider` in `App.tsx`.
- Migrated core layouts (`AppLayout`, `AdminLayout`) and theme toggle.
- Converting remaining feature pages and components from shadcn/Tailwind.

## Verification Gates
```bash
grep -rn "supabase\|@supabase" src server package.json docker-compose.yml
grep -rn "stripe\|Stripe\|posthog\|sonner\|next-themes\|tailwind" src package.json
grep -rn "@/components/ui" src
npm run lint && npm run typecheck
```

## Next Steps
1. Complete Mantine migration for all remaining components.
2. Implement Puter.js AI assistant on Dashboard.
3. Add Docker + docker-compose configuration.
4. Publish to GitHub under `fortytwowill/iCTRL`.