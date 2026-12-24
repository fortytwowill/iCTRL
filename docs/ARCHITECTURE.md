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

### Logo and icons

`src/components/common/BrandMark.tsx` draws the mark: a spreadsheet with one cell selected in orange, on a navy tile. Waycheck, SafeOps and WrenchIO use the same tile, white and orange. The component is the only drawing; the picture files are renders of it.

Run `bun scripts/generate-brand-assets.mjs` to write them again: the favicons in `public/`, the README logo (`.github/assets/ictrl-logo.svg` and `ictrl-logo-dark.svg`, with "iCTRL" in Outfit Bold drawn as outlines) and the social preview banner (`.github/assets/ictrl-banner.jpg`). The banner lays code-drawn text over the photo `.github/assets/ictrl-banner-scene.webp`. The exact prompt that generated the photo is in `.github/assets/ictrl-banner-scene.prompt.txt`. The script needs the Playwright browser and network access to Google Fonts.

After a change to the mark, also bump the `?v=` on the icon links in `index.html` and capture the README screenshots again, as "The visual audit" in [GETTING_STARTED.md](GETTING_STARTED.md) describes.

## Backend

`server/` runs Express 5. Routers are mounted in `server/index.ts`:

| Path | Router |
| ------ | -------- |
| `/api/auth` | better-auth, app routes in `server/routes/auth.ts` (`/me`, `/invitations/accept`, `/organization/create`), plus `blockReimplementedAuthRoutes` |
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

Each has unit tests beside it. `auth-surface-guard.ts` blocks Better Auth organisation routes whose behaviour the app owns. Invitation acceptance locks the pending invitation row with `FOR UPDATE` before creating membership, so a concurrent second accept returns the same 404 as a sequential retry. `POST /api/auth/organization/create` creates the organisation and its `master_admin` membership in one transaction, maps a concurrent `organization_slug_unique` conflict to 400 `ORGANIZATION_ALREADY_EXISTS`, and sets the active organisation via `auth.api.setActiveOrganization` unless `keepCurrentActiveOrganization` is requested. Invitation acceptance rejects any role that is not assignable rather than trusting the role carried on the invitation.

## Data

- PostgreSQL, accessed through Drizzle ORM.
- `server/db/schema.ts` is built on `drizzle-orm/pg-core`; `server/db/index.ts` connects with `postgres-js`.
- Migrations live in `server/drizzle/`, generated and applied by Drizzle Kit (`drizzle.config.ts`).
- Tenant-scoping constraints backstop the API guards: composite `(organization_id, ...)` FKs for item vendor/location and ledger project plus `transaction_logs.item_code` to `items`, org-scoped unique indexes for lookup names/item codes/settings keys, pending-invitation partial unique index on `(organization_id, lower(email))`, and `session.active_organization_id` FK with `ON DELETE SET NULL` (migrations `0007`–`0008`).

## Email

Sign-up confirmation, password reset and magic-link sign-in use the deployment's own transport only — one of `RESEND_API_KEY` or `SMTP_URL`. They deliberately ignore any Resend key an organisation has saved in Settings, so account credentials never travel on a tenant's provider. Organisation mail, such as invitations, still prefers the organisation's own key. See `server/lib/email.ts`.

## AI, SMS and alerts

All three are configured per organisation by its master admin under Configurations, and stored in the `settings` table (`ai_assistant`, `sms`, `alerts`; the email row also carries the alert switch and recipient list). The generic `GET /api/settings` never returns them; each has its own route in `server/routes/settings.ts`, and none returns a secret (an API key or Auth Token reports only whether one is stored).

**AI assistant.** Any OpenAI-compatible endpoint (`POST {endpoint}/chat/completions`, streamed). `POST /api/ai/chat` (`server/routes/ai.ts`) builds a text snapshot of the organisation's items, recent movements, open checkouts and projects inside a read-only transaction, sends it with the conversation, and streams the answer back as NDJSON. The model has no tools, so it cannot change data. Any http(s) endpoint is accepted, internal hosts included, so only a master admin may set it. Snapshot timestamps are written in the asker's time zone — the client sends its IANA zone with the question, UTC when it sends none — so an answer about "today" names the days the screens show. Each member may ask 10 questions a minute with 2 answers running, each organisation 60 with 6 running; past that the route answers 429 (`server/lib/rate-limit.ts`, counted per process).

**Alerts.** Every stock write (`server/routes/inventory.ts`) calls `dispatchStockAlerts` after its transaction commits (`server/lib/stock-alerts.ts`). Status transitions (out, low, over, back in stock) and movements are turned into lines by `server/lib/stock-rules.ts`, and sent by email and/or Twilio SMS as the organisation's per-event rules say. A channel sends only when its switch is on and it has recipients; each recipient gets their own message. Sends happen in the background, are logged on failure, and SMS is never retried. The email switch affects alert emails only, never invitations, sign-in links or password resets.

Configurations (`/configurations`) is master-admin only and holds outbound email, SMS, alerts and the AI assistant. Management (`/manage`) holds the Projects label, ABC thresholds and Users & Roles.

## Dependencies

- `bun.lock` is the only lockfile; CI, Docker and every local install use `--frozen-lockfile`.
- Security fixes for transitive packages go in the `overrides` block of `package.json`, pinned to an exact version. ExcelJS 4.4.0 is its last release, so its `archiver → archiver-utils` chain cannot be upgraded away; that chain is why `glob` is overridden.
- `glob` is pinned at 14.0.6, the first release that fixes GHSA-c6wh-w8c3-cv3g (absolute `ignore` patterns bypassed when the cwd contains braces). `archiver-utils` imports `glob.sync` for its file-globbing API, which ExcelJS never calls — it only appends buffers when writing a workbook — so the API gap is unreachable here. Code that starts archiving directories would hit it.
- The docs link checker (`scripts/check-doc-links.mjs`) is our own, built on Bun's Markdown parser and HTMLRewriter. It replaced `markdown-link-check`, whose HTML parsing chain carried advisories no release fixed.
- `@opentelemetry/core` is pinned at 3.2.0 so the whole OpenTelemetry stack resolves one copy. The 0.303 train (`sdk-node`, `instrumentation-http`) pins core exactly while the instrumentations ask for `^3.0.0`; without the override the lock can carry two copies of core. Bump it together with the `@opentelemetry/*` pins — they move as one train.

## What this replaced

iCTRL is a fork of InventoryCtrl, which ran on Supabase (hosted Postgres, GoTrue auth, edge functions, storage), Stripe billing and PostHog analytics, deployed to Vercel. All of it was removed during the fork. If you find a document or comment describing any of those, it is stale — please open an issue.
