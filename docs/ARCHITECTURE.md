# Architecture

## Purpose

Describe how iCTRL is put together: a single Express server that serves a React single-page application and a JSON API over PostgreSQL.

## Shape

iCTRL is one deployable process, not a set of managed services. There are no serverless functions, no hosted backend-as-a-service, and no third-party billing or analytics in the request path.

```text
browser ──► Express 5 (server/)
              ├── /api/auth/*     better-auth
              ├── /api/*          application routes
              └── static dist/    the built SPA (production only)
                      │
                      └──► PostgreSQL via Drizzle ORM
```

## Frontend

- React 18 with TypeScript, built by Vite 6.
- Mantine v8 for UI (`@mantine/core`, `dates`, `form`, `hooks`, `notifications`). There is no Tailwind and no shadcn/ui; `src/components/ui/` holds only CSS modules.
- TanStack Query for server state. Routing via React Router.
- `src/contexts/AuthContext.tsx` wraps the better-auth client.

## Backend

`server/` runs Express 5. Routers are mounted in `server/index.ts`:

| Path | Router |
| ------ | -------- |
| `/api/auth` | better-auth, plus `blockReimplementedAuthRoutes` |
| `/api/inventory` | inventory items and transactions |
| `/api/categories` | categories |
| `/api/locations` | locations |
| `/api/vendors` | vendors |
| `/api/projects` | projects |
| `/api/settings` | organisation settings |
| `/api/users` | user administration |
| `/api/invitations` | organisation invitations |
| `/api/bug-reports` | in-app bug reports |

## Authorization

Authorization is a shared layer rather than per-handler checks. Every list and write route passes through it:

- `server/lib/auth-surface-guard.ts` — guards the authentication surface.
- `server/lib/org-write-guard.ts` — scopes writes to the caller's organisation.
- `server/lib/org-roles.ts` — the assignable role set.
- `server/lib/trusted-origins.ts` — resolves `BETTER_AUTH_TRUSTED_ORIGINS`.
- `server/src/auth/access-control.ts` — access-control decisions.

Each has unit tests beside it. Invitation acceptance rejects any role that is not assignable rather than trusting the role carried on the invitation.

## Data

- PostgreSQL, accessed through Drizzle ORM.
- `server/db/schema.ts` is built on `drizzle-orm/pg-core`; `server/db/index.ts` connects with `postgres-js`.
- Migrations live in `server/drizzle/`, generated and applied by Drizzle Kit (`drizzle.config.ts`).

## Email

Password reset and magic-link sign-in use the deployment's own transport only — one of `RESEND_API_KEY` or `SMTP_URL`. They deliberately ignore any Resend key an organisation has saved in Settings, so account credentials never travel on a tenant's provider. Organisation mail, such as invitations, still prefers the organisation's own key. See `server/lib/email.ts`.

## AI

Optional. Puter AI is loaded client-side from `js.puter.com` and is user-pays, so the deployment holds no AI provider key. See `src/lib/puterAI.ts`.

## What this replaced

iCTRL is a fork of InventoryCtrl, which ran on Supabase (hosted Postgres, GoTrue auth, edge functions, storage), Stripe billing and PostHog analytics, deployed to Vercel. All of it was removed during the fork. If you find a document or comment describing any of those, it is stale — please open an issue.
