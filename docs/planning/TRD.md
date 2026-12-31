# iCTRL technical requirements

Checked against `02c4b84` on 2026-12-23.

## Where it runs

iCTRL is a web app for desktop and phone browsers. There is no native app, no service worker and no offline mode.

One Bun process runs an Express server. It serves the JSON API under `/api` and, when `NODE_ENV` is `production`, the built single-page app from `dist/` (`server/index.ts`). PostgreSQL is the only other required service.

```text
browser -> Express (server/index.ts)
             /api/auth/*   app routes, then Better Auth
             /api/*        application routes
             other paths   dist/ (production only)
                |
                -> PostgreSQL through Drizzle ORM
```

In development, Vite serves the app on port 8080 and passes `/api` to the server on port 3101 (`vite.config.ts`). It listens on this machine only unless `VITE_HOST` is set.

Phone cameras need a secure page, so scanning from a phone needs HTTPS in practice. The server speaks plain HTTP, so a reverse proxy has to provide TLS (`SECURITY.md`).

## Stack

Versions are the ones resolved in `bun.lock`.

| Part | Choice | Version |
| --- | --- | --- |
| Runtime and package manager | Bun (`package.json`, `Dockerfile`) | 1.5.0 |
| Unit test runtime | Node.js, for Vitest only (`.github/workflows/ci.yml`) | 24 |
| Interface | React | 19.3.1 |
| Components | Mantine core, dates, form, hooks, notifications | 9.9.2 |
| Icons | lucide-react | 1.96.0 |
| Build | Vite with the SWC React plugin | 8.4.6 |
| Routing | React Router | 7.18.8 |
| Server data in the browser | TanStack Query | 5.109.0 |
| Languages | i18next | 27.2.17 |
| Server | Express | 5.3.0 |
| Login | Better Auth | 1.7.32 |
| Database access | Drizzle ORM with the `postgres` driver | 0.45.4 and 4.4.0 |
| Validation | Zod | 4.6.7 |
| Scanning | html5-qrcode | 2.3.9 |
| Tests | Vitest and Playwright | 5.1.2 and 1.66.1 |

`package.json` maps `typescript` to TypeScript 6 and also installs TypeScript 7 as `@typescript/native`. The type-check scripts call `tsc`.

### Browser app

- `src/App.tsx` holds the routes. Pages load on demand. `BrowserRouter` is in `src/main.tsx`.
- `src/contexts/AuthContext.tsx` wraps the Better Auth client and supplies the user, session, organization and role.
- The data hooks in `src/hooks/` call the API through TanStack Query. Data counts as fresh for 2 minutes, is kept for 10, and is not fetched again on window focus.
- Cache keys live in `src/lib/queryKeys.ts`. Every call goes through `request` in `src/lib/api.ts`, which reads the server's error message.
- There is no Tailwind or shadcn/ui. `src/components/ui/` holds only CSS modules.

### API routes

`server/index.ts` mounts these. Every router except auth and bug reports requires a member of the active organization.

| Path | Purpose |
| --- | --- |
| `/api/auth` | `/me`, `/profile`, `/invitations/accept`, `/organization/create`, password checks, then Better Auth |
| `/api/inventory` | Items, restock, checkout, return, logs, allocations |
| `/api/categories`, `/api/locations`, `/api/vendors`, `/api/projects` | Lookup lists |
| `/api/settings` | Generic settings, thresholds, email, SMS, alerts, AI and Sentry |
| `/api/users` | Members and roles |
| `/api/invitations` | Invitations |
| `/api/bug-reports` | Submit a bug report |
| `/api/ai` | `POST /chat` and workspace conversation, share, turn and usage routes. Assistant turns stream NDJSON events: text deltas, tool names, record cards, drafts, done and error |
| `/api/health` | Public health check that does not touch the database |

A handler ends its `catch` with `sendRouteError` (`server/lib/route-errors.ts`): `RequestError` answers 400, `ConflictError` answers 409, and anything else is logged and answers 500. Duplicate names and item codes also answer 409. Rate limits answer 429. `server/lib/request-values.ts` parses untyped input.

Request bodies are limited to 64 KiB on `/api/auth` and 1 MB elsewhere, where they are read only after the session is checked. Screenshots are the exception, at 5 MB.

## Database

- PostgreSQL 19 in `compose.yaml` and CI. [GETTING_STARTED.md](../GETTING_STARTED.md) says older versions are untested.
- The schema is `server/db/schema.ts`: 15 tables, described in [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md).
- Migrations are SQL files in `server/drizzle/`, numbered `0000` to `0017`. `bun run db:generate` writes one and `bun run db:migrate` applies them.
- Migrations only go forward. There is no rollback command, so back up first ([DEPLOYMENT.md](../DEPLOYMENT.md)).
- With Compose, data lives in the `pgdata` volume on the operator's machine.

## Login and roles

- Methods: email and password, or an emailed link. No social login, passkey or second factor is configured in `server/src/auth/index.ts`.
- Sessions are database rows with a cookie. The repository sets no lifetime, so the Better Auth 1.7.31 defaults apply: 7 days, extended at most once a day.
- A new account gets no session until its address is confirmed from a mailed link. A password sign-in before that sends a new link. So a server without working account email cannot take new people.
- The password chosen at sign-up survives confirmation only in a browser that has shown it knows it (`server/src/auth/browser-marks.ts`). Elsewhere the link opens a form to choose one.
- Reset links last 1 hour and sign-in links 5 minutes, also library defaults.
- A password change ends the person's other sessions. A password reset ends all of them.
- Better Auth's rate limiter is on in development and production. Only the browser tests turn it off. This repository sets 10 sign-ups, 5 reset requests and 5 confirmation emails a minute for each client address. The server also limits account mail of each kind to 5 messages an hour for each mailbox and client address, and 15 for each mailbox. A browser that has signed in to the account in the last 180 days has 5 of its own, so strangers cannot keep the owner out. Behind a proxy, set `TRUST_PROXY`, or every client counts as one address.
- An account takes 30 password attempts an hour from all browsers together, and 30 more from browsers that have signed in to it before, so guessing cannot lock the owner out. A sign-in link works meanwhile. There is no CAPTCHA.
- Organization roles are `master_admin`, `admin`, `user` and `read_only`. The server reads the role from the database on every request.
- A separate account role, `platform_admin`, opens Better Auth's admin endpoints (`server/src/auth/access-control.ts`). No screen or application route grants it.

Guards, in the order a request meets them:

| Guard | What it does |
| --- | --- |
| `server/lib/origin-guard.ts` | Refuses writes from origins that are not trusted |
| `server/lib/auth-body-limit.ts` | Caps auth request bodies |
| `server/lib/auth-surface-guard.ts` | Hides the Better Auth organization routes that the app replaces |
| `server/lib/nul-byte-guard.ts` | Refuses NUL characters |
| `server/lib/auth-middleware.ts` | Requires a session and a current membership |
| `server/lib/org-role-guards.ts` | Refuses writes from `read_only`; requires an administrator or the master admin where a route asks for one |

`server/lib/org-router.ts` applies the session, membership and write guards to every inventory, category, location, vendor and project route. A new router for organization data must use it.

Two flows the app owns instead of Better Auth, both in `server/routes/auth.ts`:

- **Accept an invitation.** The server locks the invitation row, so a second accept at the same moment gets the same 404 as a later retry. A role that cannot be assigned is refused, whatever the invitation says.
- **Create an organization.** The organization and its `master_admin` membership are saved in one transaction. A taken slug answers 400 `ORGANIZATION_ALREADY_EXISTS`. The new organization becomes active unless the request sets `keepCurrentActiveOrganization`.

## Payments

None. Billing was removed in the fork, and no payment package is in `package.json`.

## Hosting

Self-hosted. The operator owns the server, the database, the domain and the backups.

- **Containers:** `compose.yaml` runs `app`, `db` and `mailpit`. The documented runtime is Kiri. Mailpit is for development.
- **Without containers:** build the app, then run `NODE_ENV=production bun server/index.ts`.
- **Image:** `Dockerfile` has two stages, runs as the `bun` user and exposes port 3101.
- **Processes:** run one app process. Rate limits, the settings cache and the Sentry addresses live in its memory.

Required variables are `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`, plus `RESEND_API_KEY` or `SMTP_URL` for account email. The full list is in [environment-variables.md](../reference/environment-variables.md).

Whether the project runs a public instance is not stated in the current documents. See the open questions.

## External integrations

| Service | What it does | Who holds the key | Required or optional |
| --- | --- | --- | --- |
| SMTP server | Sends account email, and organization email when no organization key is saved | Operator, `SMTP_URL` | One of SMTP or Resend is required for confirmation, reset and sign-in links |
| Resend, for the deployment | Same as SMTP. Used first when both are set | Operator, `RESEND_API_KEY` | See above |
| Resend, for an organization | Sends that organization's invitations and stock alerts | Master admin, in Configurations | Optional |
| Twilio | Sends stock alert texts | Master admin, in Configurations | Optional |
| OpenAI-compatible provider | Answers inventory questions | Master admin, in Configurations | Optional |
| Sentry | Receives browser and server errors for one organization | Master admin saves the DSN | Optional |
| OpenTelemetry collector | Receives traces | Operator, `OTEL_EXPORTER_OTLP_ENDPOINT` | Optional |

By default, the AI and Sentry addresses must be public, and the AI address must use HTTPS. The operator can allow private ones with `AI_ALLOW_PRIVATE_ENDPOINTS` and `SENTRY_ALLOW_PRIVATE_HOSTS` (`server/lib/public-http.ts`).

How each one behaves:

- **Email.** Confirmation, reset and sign-in links use the operator's transport only. Organization mail prefers the organization's own Resend key, and its saved From address is used only with that key (`server/lib/email.ts`).
- **Alerts.** Each stock write calls `dispatchStockAlerts` after its transaction commits. A channel sends only when it is on and has recipients, and each recipient gets a separate message. Sending happens in the background, failures are logged, and an SMS is never retried. The email switch affects alert emails only. Without the organization's own Resend key, only its members get the email (`server/lib/alert-recipients.ts`).
- **AI.** Each turn runs a bounded tool loop (`server/lib/ai-agent.ts`) against `{endpoint}/chat/completions`: the model receives the system prompt, bounded conversation history and OpenAI-style tool definitions for lookup tools (items, one item, locations, projects, logs) and, for roles that can write, draft tools. Lookup tools filter by the session organization and return at most 20 clipped records; tools never write inventory data. Events stream as NDJSON. "Today" uses the asker's time zone, or UTC when none is sent.
- **AI workspace.** Each turn streams the same tool loop and stores the conversation in `ai_messages`; assistant rows keep cards, card count and drafts in `data`. The workspace also stores conversations, same-organization shares and monthly usage. Owners manage their conversations; active recipients have read-only access. The server reserves estimated tokens before provider work and settles or releases the reservation afterward; aborted or failed turns save nothing. Only master admins can read the aggregate monthly token count and cap; the response contains no prompts, answers or per-user details.
- **Settings.** `GET /api/settings` never returns the email, SMS, alert, AI or Sentry rows. Each has its own route in `server/routes/settings.ts`, and no route returns a saved secret. Saved provider keys are encrypted with `SETTINGS_ENCRYPTION_KEY` and opened only to call the provider.

## Sensitive data and who sees it

| Data | Who can see it in the app | Notes |
| --- | --- | --- |
| Passwords | Nobody | Better Auth stores a hash in `account.password` |
| Member names and email addresses | `admin` and `master_admin` | Every member sees names in the logs |
| Pending invitations | `admin` and `master_admin` | `GET /api/invitations` |
| AI monthly usage | `master_admin` | Aggregate token count and cap only; no prompts, answers or per-user details |
| Resend key, Twilio token, AI key | Nobody | The API reports only whether one is saved |
| Alert email addresses and phone numbers | `master_admin` | Configurations |
| Sentry DSN | Every member | A DSN is public by design |
| Items, values, projects and logs | Every member, including `read_only` | Never shared across organizations |
| Session address and browser | Not shown on any screen | Stored in `session` |
| Bug reports and screenshots | Nobody | There is no screen or route that reads them |

What leaves the server:

- The AI provider gets the question, bounded chat history with earlier card and draft summaries, the system prompt and the tool results the model asks for: at most 20 clipped records per lookup and up to 20 cards per turn (`server/lib/ai-agent.ts`, `server/lib/ai-tools.ts`). Stored chats remain private unless the owner shares them with named members.
- Sentry gets the error type, message and stack, after email addresses, phone numbers and link tokens are removed.
- Twilio and the mail provider get the recipients and the message.

The operator controls the server, the database and the backups.

## Choices, reasons and what was rejected

"Not decided" means the repository records no reason.

| Choice | Reason | Rejected or replaced |
| --- | --- | --- |
| Self-hosted, one process and one database | Run without depending on anyone's service (`CONTRIBUTING.md`) | Supabase, Vercel, Stripe and PostHog, used before the fork |
| PostgreSQL | The app already ran on it end to end (`docs/archive/MIGRATION_PLAN.md`) | SQLite and libSQL drivers |
| Better Auth | Not decided | Supabase Auth, used before the fork |
| Drizzle ORM | Not decided | Not recorded |
| Row-level security for organization isolation, on top of membership, role and query checks in the API | Not decided | Tenant checks in the API alone, with database constraints as a backstop |
| Mantine | Not decided | Tailwind and shadcn/ui |
| Bun | Not decided | Node.js and pnpm |
| Kiri as the documented runtime | Not decided. The files stay standard, so other engines work | Docker as the documented runtime |
| Account email uses only the operator's transport | A reset link must not travel on a tenant's provider (`server/lib/email.ts`) | Using the organization's key |
| AI through a server route with a saved provider | Not decided | Puter, called from the browser |
| Assistant lookup tools | Read-only tools scoped to the organization; draft tools only for roles that can write, producing unsaved Scanner prefill | Model-supplied SQL, URLs, arbitrary tool names or write tools |
| Rate limits in memory | One process is the supported setup (`server/lib/rate-limit.ts`) | Database counters, named as the upgrade path |
| Vitest on Node.js | Its module mocking does not work on Bun (`.github/workflows/ci.yml`) | Vitest on Bun |
| No pixel comparison in browser tests | Fonts differ between machines (`playwright.config.ts`) | Screenshot baselines |

### What the fork replaced

InventoryCtrl ran on Supabase (hosted Postgres, login, edge functions and storage), with Stripe billing and PostHog analytics, deployed to Vercel. The fork removed all of it. A document or comment that describes any of those as current is stale.

### Dependency rules

- `bun.lock` is the only lockfile. CI and `Dockerfile` install with `--frozen-lockfile`.
- Fixes for transitive packages go in `overrides` in `package.json`. `SECURITY.md` records the reasons.
- `@opentelemetry/core` is pinned at 3.2.0 so that one copy is installed. The 0.303 packages need that exact version while the instrumentations accept `^3.0.0`. Update them all together.
- `scripts/check-doc-links.mjs` is the project's own link checker. It replaced `markdown-link-check`, whose dependencies had advisories with no fix.

## Open questions

- Is there an official test or demo address?
- How should an operator read bug reports?
- Which browsers and versions are supported? Automated tests use Chromium only.
- How often should backups run, and how long are they kept?
- Will more than one app process ever be needed? Rate limits and the cache would have to move first.
- Should the reasons marked "Not decided" be recorded?
