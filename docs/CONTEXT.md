# Context for coding assistants

> Paste this at the start of an AI coding session so the assistant understands the system before changing it.

## What this is

**iCTRL** is a self-hosted, open-source inventory management system for small and medium businesses. Its distinguishing feature is **project-based inventory consumption**: materials are checked out from locations to active projects, and per-project usage can be exported to bill clients.

It is a fork of InventoryCtrl, which was a SaaS product. The fork removed every hosted dependency. There is no billing, no subscription gating, no analytics and no vendor account — the software runs entirely on infrastructure the operator controls.

## Stack

- React 18.3, TypeScript 5.8, Vite 6
- Mantine v8 (`@mantine/core`, `dates`, `form`, `hooks`, `notifications`); lucide icons
- TanStack Query 5, React Router 6
- Express 5 server, better-auth for authentication, Drizzle ORM
- PostgreSQL 19
- ExcelJS for report export, html5-qrcode for scanning
- Kiri for container deployment: `Dockerfile` and `compose.yaml`, run with `kiri compose`
- Bun 1.4 as runtime and package manager

There is **no** Tailwind, shadcn/ui, Supabase, Stripe, PostHog, Vercel or serverless function anywhere in the codebase. If a comment or document suggests otherwise it is stale.

## Shape

- Single-page app with `BrowserRouter`; routes in `src/App.tsx`.
- `src/contexts/AuthContext.tsx` wraps the app over the better-auth client and supplies user, session, organisation and role.
- Data access through hooks such as `src/hooks/useInventory.ts`, calling the Express API with TanStack Query. Cache keys come from `src/lib/queryKeys.ts` (`.for(orgId, ...)` in a query, `.all` to invalidate); server error bodies are decoded by `failWithServerReason` in `src/lib/api.ts`.
- Multi-tenancy is enforced in the API, not by database row-level security, with database constraints as a backstop. Every list and write route passes through the guards in `server/lib/` — `auth-surface-guard.ts`, `org-write-guard.ts`, `org-role-guards.ts`, `org-roles.ts`, `trusted-origins.ts` — and `server/src/auth/access-control.ts`. Build an organisation's data router with `orgRouter()` (`server/lib/org-router.ts`), which applies the sign-in, membership and write guards to every route; routes that need a role add `requireOrgAdmin` or `requireOrgMasterAdmin`. `auth-surface-guard.ts` blocks Better Auth's reimplemented organisation management endpoints; the app owns `POST /api/auth/organization/create`, `POST /api/auth/invitations/accept` and `/api/auth/me` in `server/routes/auth.ts`.
- A handler's `catch` ends with `sendRouteError` (`server/lib/route-errors.ts`): `RequestError` answers 400, `ConflictError` 409, anything else is logged and answered 500. Parse untyped input with `server/lib/request-values.ts`.

## API

Mounted in `server/index.ts`: `/api/auth` (better-auth plus the app-owned routes `/me`, `/invitations/accept`, `/organization/create`), `/api/inventory`, `/api/categories`, `/api/locations`, `/api/vendors`, `/api/projects`, `/api/settings`, `/api/users`, `/api/invitations`, `/api/bug-reports`.

## Data model

Application tables are declared in `server/db/schema.ts` on `drizzle-orm/pg-core`:

| Table | Purpose |
| ------- | --------- |
| `items` | inventory items, keyed by `item_code` |
| `transaction_logs` | audit trail of checkouts, restocks, returns and additions |
| `projects` | jobs and work orders |
| `categories` | item categories |
| `locations` | warehouses and stores |
| `vendors` | suppliers |
| `settings` | per-organisation settings |
| `bug_reports` | in-app bug reports |

Every `transaction_logs` row has a kind (`entry_type`: `added_item`, `restock`, `checkout`, `return`, `adjustment_in`, `adjustment_out`) and a side (`transaction_type`: `restock` adds stock, `checkout` removes it). Both, and which kinds move a project's allocation, are declared once in `server/lib/entry-types.ts`; write rows with `ledgerEntry(kind)` and test kinds with `PROJECT_ENTRY_TYPES` / `movesProjectAllocation`, never by comparing strings. The client's copy with labels is `ENTRY_TYPES` in `src/types/inventory.ts`, kept in step by `src/test/entryTypes.test.ts`.

better-auth owns the identity tables: `user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`. Do not hand-edit them; change them through better-auth configuration in `server/src/auth/index.ts`.

Organisation isolation constraints in `server/db/schema.ts` (migrations `0007` and `0008`): every tenant table has `organization_id NOT NULL`; composite foreign keys require an item's vendor/location and a log's project to belong to the same organisation; `transaction_logs.item_code` references `items (organization_id, item_code)` with `ON UPDATE CASCADE`; per-organisation unique indexes cover vendor/project/category/location names, item codes, settings keys and pending invitations on `(organization_id, lower(email))`; `session.active_organization_id` references `organization` with `ON DELETE SET NULL`; `organization.slug` has one unique constraint.

Migrations live in `server/drizzle/`. Edit `server/db/schema.ts`, then `bun run db:generate` followed by `bun run db:migrate`.

## House rules

- Both type-checks must pass: `bun run typecheck` and `bun run typecheck:server`.
- Tests are Vitest; add tests beside new modules, as the guards do.
- Secrets come from the environment. Never hardcode or commit one, and never print one.
- Documentation changes must survive `bun run docs:check`.
