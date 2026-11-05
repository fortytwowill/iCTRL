# iCTRL → Open-Source Self-Hosted Fork Migration Plan

## Context

Fork/copy InventoryCtrl (local clone at `/Volumes/External/WILL/InventoryCtrl`, branch `feat/integration-fixes`, commit `91c84ee`) and publish as an open-source self-hosted app named **iCTRL** under the `fortytwowill` GitHub account.

**Original stack**: Vite 5 + React 18 SPA, Tailwind + shadcn/radix, Supabase (GoTrue auth, Postgres+RLS, edge functions, storage), Stripe billing + plan limits, Vercel, PostHog, next-themes, sonner.

**Target stack**: better-auth (drizzle adapter), Drizzle ORM, Express 5 server, Mantine (patterns from ui.mantine.dev), Puter AI (keyless user-pays), Docker + docker-compose, MIT License.

**Database**: PostgreSQL, settled 2026-11-05. The SQLite drivers that made this ambiguous are removed. See "Settled: database" below.

---

## Verified status

Last verified 2026-11-05 against the working tree on `refactor/sqlite-pnpm` at commit `5d570a0`. Each line below was checked by inspection, not carried over from a previous status claim.

### Step 1: SaaS code removal — verified complete

Billing, legal gating, analytics and plan-limit logic are gone. `grep -rliI` for `posthog`, `stripe` and `supabase` across `src/`, `server/`, `index.html` and `package.json` returns zero files.

### Step 2: better-auth + Drizzle + Express server — verified complete

`server/` runs Express `^5.3.0` with `better-auth@^1.7.15` and `drizzle-orm@^0.45.4`. Routes exist for auth, inventory, projects, categories, locations, users and vendors.

### Step 3: Mantine UI refactor — verified complete on v8

All shadcn/ui and `sonner` usage is gone. `src/components/ui/` survives as a stylesheet location only, holding `motion.module.css` and `surfaces.module.css`; the four files importing from that path import CSS modules, not components.

Installed is `@mantine/core@^8.3.18`, plus `@mantine/dates`, `@mantine/form`, `@mantine/hooks` and `@mantine/notifications` at the same version, meeting this document's v8 target as of 2026-11-05.

Note that v8 is no longer the newest Mantine: `latest` is `9.7.5`. v8 was chosen because it is what this plan specified, not because it is current.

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

### Step 9: Publish — repository exists, PR not opened

`fortytwowill/iCTRL` exists and is **private**, default branch `main`. `refactor/sqlite-pnpm` is pushed and tracking its upstream at `5d570a0`. No pull request is open.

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

- `data/ictl.db`, the local SQLite file, is still on disk. It is gitignored via `data/` and nothing reads it, but it is the user's local data, so deleting it is their call rather than a side effect of this change.
- The branch `refactor/sqlite-pnpm` still advertises a port that is not happening. Renaming it is cosmetic and was left alone.

Comments in `server/routes/auth.ts` and `server/routes/auth.invitations.test.ts` still mention libsql. They explain why the surrounding query code is shaped the way it is and remain accurate history, so they were not touched.

## Fixed: package manager

`packageManager` is `pnpm@11.8.0` and `pnpm-lock.yaml` is the only lockfile. The `dev` and `docs:check` scripts previously called `npm run`, which worked only because npm happened to be installed. Both now call `pnpm run`; `grep -c '"npm run' package.json` returns 0.

## Fixed: `db:migrate`

`db:migrate` previously pointed at `tsx server/db/migrate.ts`, a file that does not exist, so the script always failed. It now runs `drizzle-kit migrate`, which reads `drizzle.config.ts` (`out: './server/drizzle'`, `dbCredentials.url` from `DATABASE_URL`, `dotenv/config` already imported) and applies the committed migration `server/drizzle/0000_glossy_black_tom.sql`.

Not yet exercised end to end: applying it needs a live database, so no run has confirmed the migration applies cleanly to an empty one.

## Next actions

1. Run `pnpm db:migrate` against an empty database to confirm `0000_glossy_black_tom.sql` applies.
2. Import `@mantine/dates/styles.css` in `src/main.tsx`. Only `@mantine/core/styles.css` and `@mantine/notifications/styles.css` are imported, so `DatePickerInput` in `LogPeriodPicker` renders unstyled. This predates the v8 upgrade and is a one-line fix.
3. Decide whether to move from Mantine v8 to the current `9.7.5`.

## Verifying this document

These are the checks behind the status above; re-run them before trusting any line:

```sh
pnpm typecheck && pnpm typecheck:server && pnpm test
grep -rliI -e posthog -e stripe -e supabase src server index.html package.json
grep -nE "postgres-js|pg-core" server/db/index.ts server/db/schema.ts
node -e "const p=require('./package.json');console.log(p.dependencies['@mantine/core'])"
gh pr list --repo fortytwowill/iCTRL --state open
```
