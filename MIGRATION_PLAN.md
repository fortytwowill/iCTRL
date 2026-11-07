# iCTRL → Open-Source Self-Hosted Fork Migration Plan

## Context

Fork/copy InventoryCtrl (local clone at `/Volumes/External/WILL/InventoryCtrl`, branch `feat/integration-fixes`, commit `91c84ee`) and publish as an open-source self-hosted app named **iCTRL** under the `fortytwowill` GitHub account.

**Original stack**: Vite 5 + React 18 SPA, Tailwind + shadcn/radix, Supabase (GoTrue auth, Postgres+RLS, edge functions, storage), Stripe billing + plan limits, Vercel, PostHog, next-themes, sonner.

**Target stack**: better-auth (drizzle adapter), Drizzle ORM, Express 5 server, Mantine (patterns from ui.mantine.dev), Puter AI (keyless user-pays), Docker + docker-compose, MIT License.

**Database**: PostgreSQL, settled 2026-11-05. The SQLite drivers that made this ambiguous are removed. See "Settled: database" below.

---

## Verified status

Last verified 2026-11-05 against the working tree on `chore/opensource-readiness` at commit `2b39a27`. Each line below was checked by inspection, not carried over from a previous status claim.

### Step 1: SaaS code removal — verified complete

Billing, legal gating, analytics and plan-limit logic are gone. `grep -rliI` for `posthog`, `stripe` and `supabase` across `src/`, `server/`, `index.html` and `package.json` returns zero files.

### Step 2: better-auth + Drizzle + Express server — verified complete

`server/` runs Express `^5.3.0` with `better-auth@^1.7.15` and `drizzle-orm@^0.45.4`. Routes exist for auth, inventory, projects, categories, locations, users and vendors.

### Step 3: Mantine UI refactor — verified complete on v9

All shadcn/ui and `sonner` usage is gone. `src/components/ui/` survives as a stylesheet location only, holding `motion.module.css` and `surfaces.module.css`; the four files importing from that path import CSS modules, not components.

Installed is `@mantine/core@^9.7.5`, plus `@mantine/dates`, `@mantine/form`, `@mantine/hooks` and `@mantine/notifications` at the same version. See "Settled: Mantine v9 and React 19" below.

### Step 4: Client swap — verified complete

`src/contexts/AuthContext.tsx` uses the better-auth client. Data hooks call the Express API. No Supabase client remains.

### Step 5: Foundation cleanup — verified complete

No `next-themes` or `tailwind-merge` in `package.json` or `src/`. No `@tailwind` or `@apply` directives in `src/index.css`.

### Step 6: Puter AI integration — verified complete

`index.html` loads `https://js.puter.com/v2/`; `src/lib/puterAI.ts` exists.

### Step 7: Docker & CI — verified complete

`Dockerfile`, `docker-compose.yml`, `.dockerignore` and `.env.example` are all present.

### Step 8: Verification — passing as of 2026-11-05

`pnpm typecheck`, `pnpm typecheck:server` and `pnpm test` all exit 0. The suite is 14 files, 120 tests, all passing.

### Step 9: Publish — repository exists and is still private

`fortytwowill/iCTRL` exists and is **private**, default branch `main` at `b766659`. Work has moved to `chore/opensource-readiness`, pushed and tracking its upstream at `2b39a27`.

Pull requests: #6 (`chore/opensource-readiness`, "Prepare for open-sourcing: truthful docs, real CI, repository hygiene") is **open**; #1, #2, #4 and #5 are merged; #3 was closed as opened on a stale `main` ref. Making the repository public is still outstanding.

---

## Settled: database

PostgreSQL. Decided 2026-11-05.

The application already ran on Postgres end to end, so nothing in the query layer changed:

- `server/db/index.ts:1-2` imports `drizzle-orm/postgres-js` and `postgres`.
- `server/db/schema.ts` is built on `drizzle-orm/pg-core`.
- `drizzle.config.ts` declares `dialect: 'postgresql'` with `url: process.env.DATABASE_URL!` and `out: './server/drizzle'`.
- `.env.example:2` is `DATABASE_URL="postgresql://user:password@localhost:5432/ictl"`.

What the decision removed: `better-sqlite3@^13.0.3` and `@libsql/client@^0.18.0`. `postgres@^4.0.0` is now the only database driver installed, so the dependency tree no longer contradicts the code.

Two loose ends this left deliberately:

- `data/ictl.db`, the local SQLite file, was deleted on 2026-11-05 once nothing was found to read it.
- The branch `refactor/sqlite-pnpm` still advertises a port that is not happening. Renaming it is cosmetic and was left alone.

Comments in `server/routes/auth.ts` and `server/routes/auth.invitations.test.ts` still mention libsql. They explain why the surrounding query code is shaped the way it is and remain accurate history, so they were not touched.

## Fixed: package manager

`packageManager` is `pnpm@11.8.0` and `pnpm-lock.yaml` is the only lockfile. The `dev` and `docs:check` scripts previously called `npm run`, which worked only because npm happened to be installed. Both now call `pnpm run`; `grep -c '"npm run' package.json` returns 0.

## Fixed: `db:migrate`

`db:migrate` previously pointed at `tsx server/db/migrate.ts`, a file that does not exist, so the script always failed. It now runs `drizzle-kit migrate`, which reads `drizzle.config.ts` (`out: './server/drizzle'`, `dbCredentials.url` from `DATABASE_URL`, `dotenv/config` already imported) and applies the committed migration `server/drizzle/0000_glossy_black_tom.sql`.

Exercised end to end on 2026-11-05: `drizzle-kit migrate` applied `0000_glossy_black_tom.sql` to a freshly created empty PostgreSQL 16 database, producing all 15 tables (`account`, `bug_reports`, `categories`, `invitation`, `items`, `locations`, `member`, `organization`, `projects`, `session`, `settings`, `transaction_logs`, `user`, `vendors`, `verification`). A second run was a no-op, so the migration is idempotent. The scratch database was dropped afterwards.

## Settled: Mantine v9 and React 19

Mantine moved from v8.3.18 to v9.7.5 on 2026-11-05. v9 requires React 19.2+, so React went from 18.3.1 to 19.3.1 in the same change, along with `@types/react` and `@types/react-dom`. Every other direct dependency already accepted React 19, and neither `@mantine/charts` nor `@mantine/tiptap` is installed, so the Recharts 3 and Tiptap 3 requirements did not apply.

The v9 defaults were adopted rather than pinned back: `defaultRadius` is now `md` instead of `sm`, and the `light` variant uses solid colours instead of transparency. `v8CssVariablesResolver` was deliberately not used.

Source changes the upgrade required:

- `TypographyStylesProvider` is now `Typography` (`src/pages/LegalTerms.tsx`).
- `Collapse` takes `expanded` instead of `in` (`src/pages/Configurations.tsx`).
- `src/components/common/MotionButton.tsx` narrows `Button` before handing it to `motion.create`. The v9 polymorphic prop union no longer satisfies that function's own parameter type.

Also removed: `react-day-picker`, `react-hook-form` and `recharts`, none of which were imported anywhere in `src/` after the shadcn removal.

### Two dev-server traps this uncovered

Neither affects the production build, and both are now handled in `vite.config.ts`:

- `resolve.dedupe` lists `react` and `react-dom`, so dev-mode pre-bundling cannot hand a dependency its own React copy.
- `optimizeDeps.include` lists `@mantine/form` and `motion/react`. Both are reached only through lazily-loaded routes, so Vite used to discover them after first paint, re-optimize, and briefly serve modules from two dependency generations at once. That meant two copies of React and an `Invalid hook call` on a blank page.

Note that upgrading React through `pnpm add` alone is not enough: the store keeps every React-peer package linked against the old version (`react-router-dom@6.30.6_react@18.3.1` and so on). Removing `node_modules` and reinstalling is what re-resolves those peers.

## Fixed: `@mantine/dates` stylesheet

`src/main.tsx` now imports `@mantine/dates/styles.css` between the core and notifications stylesheets. Without it `DatePickerInput` in `LogPeriodPicker` rendered unstyled. The gap predated the v8 upgrade.

## Added: the visual audit lane

`pnpm visual` renders every route in headless Chromium and fails if a page
comes up blank, logs a console error, throws, or reloads itself after first
paint. It runs in CI as the `visual` job and is listed in
`docs/GETTING_STARTED.md` as a pre-pull-request check.

It exists because `pnpm typecheck`, `pnpm test` and `pnpm build` were all
green through two separate blank-page regressions during this upgrade.
Neither was visible to anything that does not paint a page.

The second one was found by the lane's own first run: `qrcode.react` is
reached only from the dashboard QR dialog, so Vite discovered it after first
paint, re-optimized and reloaded, and served two dependency generations at
once — two copies of React and `Invalid hook call`, exactly the failure mode
`optimizeDeps.include` was supposed to have closed. `vite.config.ts` now sets
`optimizeDeps.entries` to crawl all of `src/`, which fixes the class rather
than the instance, and keeps `include` as a named list of the three that
actually broke. Removing either and clearing `node_modules/.vite` fails three
route tests, so the gate is known to catch what it was built for.

## Fixed: migration drift

`server/drizzle/0000_glossy_black_tom.sql` was missing two columns that
`server/db/schema.ts` declares: `user.label_format` and `locations.is_active`.
A fresh `pnpm db:migrate` therefore produced a schema the application cannot
query, and sign-up failed with `column "label_format" does not exist` — on the
very first action a self-hoster takes.

The earlier end-to-end migration check missed it because it counted tables,
not columns. `server/drizzle/0001_classy_colossus.sql` adds both, and also
creates `member_org_user_idx`, the unique membership index that invitation
redemption relies on for atomicity and that the first migration never created.
Verified by migrating an empty PostgreSQL 16 database and diffing every table's
columns against the working database: no drift.

## Added: `locations_org_name_idx` (0002) — read before deploying

`server/drizzle/0002_locations_org_name_unique.sql` adds a unique index on
`locations (organization_id, name)`, the rule `categories` has carried since
the first migration. `POST`/`PATCH /api/locations` now refuse a duplicate name
with 409 (`server/routes/locations.ts`).

**A database that already holds duplicate location names cannot run this
migration**: `CREATE UNIQUE INDEX` fails, and `pnpm db:migrate` stops there.
Find them first, and rename or merge before migrating:

```sql
SELECT organization_id, lower(name) AS name, count(*), array_agg(id)
FROM locations
GROUP BY organization_id, lower(name)
HAVING count(*) > 1;
```

The index itself is case-sensitive, matching `categories`. The route's check is
case-insensitive and therefore stricter: "Warehouse" and "warehouse" read as
the same place to a user, so the API refuses the second one even though the
index would accept it.

## Known, not fixed

- `items.unit_value` is an `integer`, so an item worth $0.74 stores as 1 and
  one worth $0.09 stores as 0. The dashboard's Total Value is wrong for
  anything that is not a whole number of dollars. Changing it is a migration
  and a pricing decision, not a cleanup.
- The coloured quantity badges at `src/pages/InputLogs.tsx:243` and
  `src/pages/OutputLogs.tsx:277` still use `variant="light"`, which renders
  solid rather than transparent under the Mantine v9 defaults. Their dark-mode
  contrast has never been checked, because the visual lane captures no contrast
  data. Low severity; distinct from the neutral-badge issue that is now fixed.

## Open defect: timestamps are stored without a time zone

Every `created_at` / `updated_at` column in `server/db/schema.ts` is
`timestamp` (`timestamp without time zone`) and is written by `defaultNow()`.
Postgres therefore stores the **database server's local wall clock** with the
offset discarded, and the API serialises the value with a trailing `Z`. A row
written at 06:31 MST comes back to the browser as `2026-11-06T06:31:32.830Z`,
which is 7 hours earlier than the instant it describes.

Observed consequences:

- Every timestamp rendered in the input and output logs is wrong by the
  server's UTC offset.
- `LogPeriodPicker` converts the `GET /api/inventory/logs/date-bounds`
  instants to local days with `parseISO` (`src/components/common/LogPeriodPicker.tsx:62-72`),
  which is correct code given correct data. Fed a naive timestamp labelled
  `Z`, it shifts the whole selectable span back a day in any timezone behind
  UTC: for logs written on 6 November it reported "Available records: Nov 5 –
  Nov 5" and rendered 6 November disabled.
- The log date filter cannot use true instants, so
  `getLogPeriodDayBounds` (`src/lib/logPeriod.ts`) deliberately compares bare
  calendar days instead — both sides are then the same naive wall clock. The
  comment there points back here.

The fix is a migration changing these columns to `timestamptz`, plus a decision
about existing rows: they must be reinterpreted in the timezone the database
server ran in when they were written, which is only knowable by convention.
It touches every table in the schema, so it is not a surgical change and is
recorded here rather than attempted alongside the functional-audit fixes.

## Next actions

1. Extend the visual audit lane:
   - Four routes in `src/App.tsx` have no entry in `tests/visual/routes.spec.ts`:
     `/accept-invitation` (needs an invitation token in the URL to reach its real
     state), `/loading`, `/admin` (a Navigate redirect, so assert the redirect
     rather than a paint), and the `*` NotFound catch-all.
   - The lane runs a single 1280×900 viewport, set in both `use:` and the `routes`
     project in `playwright.config.ts`. It should cover 320, 768, 1024 and 1440.
   - Dark mode is asserted on the dashboard route only; it should cover the other
     routes.
   - The lane has no contrast or accessibility assertion, and no modal, drawer or
     dialog state — it asserts top-level route paint only.
2. Close the dependency advisories. `pnpm audit` on `4ae307a` reports 37
   advisories: 5 critical, 13 high, 15 moderate, 4 low. The direct dependencies
   are patched — `better-auth@1.7.15` and `drizzle-orm@0.45.4` both sit above
   their advisory floors. Almost every critical and high reaches the tree through
   the `@better-auth/cli` devDependency, which pulls a second, older copy of the
   stack into the lockfile: `better-auth@1.4.22` and `drizzle-orm@0.41.0`. Those
   carry the OAuth refresh-token replay, the `state`-as-Magic-Link bypass, the
   stored XSS, the account-takeover and unauthorized-invitation advisories, and
   the `drizzle-orm` SQL injection. Close it by bumping `@better-auth/cli` to a
   release that depends on `better-auth >= 1.6.11`, dropping the CLI, or pinning
   the transitive versions in `pnpm-workspace.yaml` `overrides:`, where the
   lodash pin already lives. Separately, `zod` is on `^3.25.76` and the
   memory-exhaustion advisory is patched only in `>= 4.6.6`, so the 3.x line has
   no fix at all; closing that one is a major upgrade of an auth-adjacent
   validator. Trivy is still not on PATH on this machine, so no dependency or
   filesystem scan has run beyond `pnpm audit`.
3. Decide whether to make `fortytwowill/iCTRL` public. Still blocked, and the
   blocker is not cosmetic: `docs/runbooks/going-public.md:31` leaves the auth
   secret rotation box unchecked, and rotation is the only step that revokes the
   exposed capability — a history rewrite cannot un-publish what has already been
   cloned. `gitleaks detect` reports 72 findings across 468 commits of history,
   and the purge list at `docs/runbooks/going-public.md:48-55` covers nine paths
   while omitting `strix_runs/`, `supabase/.temp/` and `.env.example`.

The branch `refactor/sqlite-pnpm` keeps its name. It advertises a port that did not happen, but renaming it is cosmetic and would break existing links.

## Verifying this document

These are the checks behind the status above; re-run them before trusting any line:

```sh
pnpm typecheck && pnpm typecheck:server && pnpm test
grep -rliI -e posthog -e stripe -e supabase src server index.html package.json
grep -nE "postgres-js|pg-core" server/db/index.ts server/db/schema.ts
node -e "const p=require('./package.json');console.log(p.dependencies['@mantine/core'])"
gh pr list --repo fortytwowill/iCTRL --state open
```
