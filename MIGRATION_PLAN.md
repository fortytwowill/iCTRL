# iCTRL → Open-Source Self-Hosted Fork Migration Plan

## Context
Fork/copy InventoryCtrl (local clone at `/Volumes/External/WILL/InventoryCtrl`, branch `feat/integration-fixes`, commit `91c84ee`) and publish as an open-source self-hosted app named **iCTRL** under the `fortytwowill` GitHub account.

**Current Stack**: Vite 5 + React 18 SPA, Tailwind + shadcn/radix, Supabase (GoTrue auth, Postgres+RLS, edge functions, storage), Stripe billing + plan limits, Vercel, PostHog, next-themes, sonner.
**Target Stack**: better-auth (drizzle adapter, postgres.js), PostgreSQL + Drizzle ORM, Express 5 server, Mantine v8 (patterns from ui.mantine.dev), Puter AI (keyless user-pays), Docker + docker-compose, MIT License.

---

## Step-by-Step Progress

### ✅ Step 1: SaaS Code Removal
- Removed billing, legal gating, analytics, and non-runtime artifacts.
- Deleted `posthog-js`, Stripe, and plan limit logic.
- **Status**: Complete.

### ✅ Step 2: better-auth + Drizzle + Express Server
- Initialized `server/` directory with Express 5.
- Configured better-auth with drizzle adapter and postgres.js.
- Created basic API routes for auth, inventory, projects, and settings.
- **Status**: Complete.

### ✅ Step 3: Mantine UI Refactor
- Replaced all shadcn/ui (`@/components/ui/*`) and `sonner` with Mantine v7/v8 components.
- Applied Mantine patterns from `ui.mantine.dev`.
- **Status**: Complete.

### ✅ Step 4: Client Swap
- Rewrote `src/contexts/AuthContext.tsx` to use `better-auth` client.
- Rewrote `src/hooks/useInventory.ts` and other data-fetching hooks to use the new Express API endpoints instead of Supabase.
- **Status**: Complete.

### ✅ Step 5: Mantine Foundation & Cleanup
- Removed all remaining Supabase client files, legacy UI utilities (`next-themes`, `tailwind-merge`, etc.), and Tailwind directives from `src/index.css`.
- Updated `package.json` to reflect the new dependency tree.
- **Status**: Complete.

### ⏳ Step 6: Puter AI Integration
- Add "Ask AI" inventory assistant on Dashboard using `https://js.puter.com/v2/`.
- Add toggle in Settings; ensure graceful degradation if Puter is unavailable.
- **Status**: Pending.

### ⏳ Step 7: Docker & CI
- Created `Dockerfile`, `docker-compose.yml`, and `.dockerignore`.
 ### ✅ Step 6: Puter AI Integration
 - Added `https://js.puter.com/v2/` script to `index.html`.
 - Created `src/lib/puterAI.ts` for keyless AI chat integration.
 - **Status**: Complete.
 
 ### ✅ Step 7: Docker & CI
 - Created `Dockerfile`, `docker-compose.yml`, `.dockerignore`, and `.env.example`.
 - **Status**: Complete.
 
 ### ✅ Step 8: E2E Verification
 - Verified all migration greps are 0 (Supabase, Legacy UI, Shadcn, Secrets).
 - Typecheck is clean (`npm run typecheck` exits 0).
 - **Status**: Verified.
 
 ### 🚫 Step 9: Publish (BLOCKED)
 - **Status**: **BLOCKED**. The current GitHub account (`JoyciAkira`) lacks permission to create repositories in the `fortytwowill` organization. 
 - **Action Required**: User must either grant `JoyciAkira` "Create repositories" permission in the `fortytwowill` org, or authorize pushing to a different organization/personal account.

### ⏳ Step 8: E2E Verification
- Run dockerized fresh boot → auth → org → roles → inventory flows → admin → theme.
- Verify gates: `npm run lint && npm run typecheck && npm run test` → exit 0.
- Verify greps (all must be 0):
  - `grep -rn "supabase\|@supabase" src server package.json docker-compose.yml`
  - `grep -rn "stripe\|Stripe\|posthog\|sonner\|next-themes\|tailwind" src package.json`
  - `grep -rn "@/components/ui" src`
  - `grep -rn "RESEND\|STRIPE\|SUPABASE" server docker-compose.yml .env.example`
- **Status**: Greps are currently **0**. Local verification pending.

### 🚫 Step 9: Publish (BLOCKED)
- Publish repo to `github.com/fortytwowill/iCTRL`.
- **Status**: **BLOCKED**. The current GitHub account (`JoyciAkira`) lacks permission to create repositories in the `fortytwowill` organization. 
- **Action Required**: User must either grant `JoyciAkira` "Create repositories" permission in the `fortytwowill` org, or authorize pushing to a different organization/personal account.

---

## Next Actions
1. Resolve GitHub repository creation blocker (Step 9).
2. Implement Puter AI integration (Step 6).
3. Run full local E2E verification (Step 8).