# iCTRL → Open-Source Self-Hosted Fork Migration Plan

## Context

Fork/copy InventoryCtrl (local clone at `/Volumes/External/WILL/InventoryCtrl`, branch `feat/integration-fixes`, commit `91c84ee`) and publish as an open-source self-hosted app named **iCTRL** under the `fortytwowill` GitHub account.

**Original stack**: Vite 5 + React 18 SPA, Tailwind + shadcn/radix, Supabase (GoTrue auth, Postgres+RLS, edge functions, storage), Stripe billing + plan limits, Vercel, PostHog, next-themes, sonner.

**Target stack**: better-auth (drizzle adapter), Drizzle ORM, Express 5 server, Mantine (patterns from ui.mantine.dev), Puter AI (keyless user-pays), Docker + docker-compose, MIT License.

**Database**: unsettled. See "Open: database" below. This plan previously named PostgreSQL as the target while the working branch is called `refactor/sqlite-pnpm`; the code runs on PostgreSQL and the branch name is aspirational.

---

## Verified status

Last verified 2026-11-05 against the working tree on `refactor/sqlite-pnpm` at commit `5d570a0`. Each line below was checked by inspection, not carried over from a previous status claim.

### Step 1: SaaS code removal — verified complete

Billing, legal gating, analytics and plan-limit logic are gone. `grep -rliI` for `posthog`, `stripe` and `supabase` across `src/`, `server/`, `index.html` and `package.json` returns zero files.

### Step 2: better-auth + Drizzle + Express server — verified complete

`server/` runs Express `^5.3.0` with `better-auth@^1.7.15` and `drizzle-orm@^0.45.4`. Routes exist for auth, inventory, projects, categories, locations, users and vendors.

### Step 3: Mantine UI refactor — complete, but on v7, not v8

All shadcn/ui and `sonner` usage is gone. `src/components/ui/` survives as a stylesheet location only, holding `motion.module.css` and `surfaces.module.css`; the four files importing from that path import CSS modules, not components.

Installed is `@mantine/core@^7.17.8`, plus `@mantine/dates`, `@mantine/form`, `@mantine/hooks` and `@mantine/notifications`. The v8 target in this document was never met. Decide whether v8 is still wanted or whether v7 is the real target.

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

## Open: database

The branch is named `refactor/sqlite-pnpm`, but nothing has moved off PostgreSQL:

- `server/db/index.ts:1-2` imports `drizzle-orm/postgres-js` and `postgres`.
- `server/db/schema.ts` is built on `drizzle-orm/pg-core`.
- `drizzle.config.ts` declares `dialect: 'postgresql'` with `url: process.env.DATABASE_URL!` and `out: './server/drizzle'`.
- `.env.example:2` is `DATABASE_URL="postgresql://user:password@localhost:5432/ictl"`.

Meanwhile `better-sqlite3@^13.0.3` and `@libsql/client@^0.18.0` are installed alongside `postgres@^4.0.0`, and a SQLite file sits at `data/ictl.db` (gitignored via `data/`). So SQLite drivers were added and nothing was switched over.

One thing that makes the eventual port cheaper: the single committed migration, `server/drizzle/0000_glossy_black_tom.sql`, uses plain `text` columns with no PostgreSQL-only syntax — no `gen_random_uuid()`, `serial`, `jsonb` or `timestamp with time zone`.

Resolve this one way or the other rather than leaving both driver sets installed:

1. **Commit to PostgreSQL.** Drop `better-sqlite3` and `@libsql/client`, delete `data/ictl.db`, and rename the branch so it stops advertising a migration that is not happening.
2. **Finish the SQLite port.** Move `server/db/schema.ts` to `sqlite-core`, swap the driver in `server/db/index.ts`, change the dialect and credentials in `drizzle.config.ts`, regenerate migrations, update `.env.example`, and drop `postgres`. This touches the query layer of every route.

## Fixed: package manager

`packageManager` is `pnpm@11.8.0` and `pnpm-lock.yaml` is the only lockfile. The `dev` and `docs:check` scripts previously called `npm run`, which worked only because npm happened to be installed. Both now call `pnpm run`; `grep -c '"npm run' package.json` returns 0.

## Fixed: `db:migrate`

`db:migrate` previously pointed at `tsx server/db/migrate.ts`, a file that does not exist, so the script always failed. It now runs `drizzle-kit migrate`, which reads `drizzle.config.ts` (`out: './server/drizzle'`, `dbCredentials.url` from `DATABASE_URL`, `dotenv/config` already imported) and applies the committed migration `server/drizzle/0000_glossy_black_tom.sql`.

Not yet exercised end to end: applying it needs a live database, so no run has confirmed the migration applies cleanly to an empty one.

## Next actions

1. Decide PostgreSQL versus SQLite, then execute one of the two paths above.
2. Decide Mantine v7 versus v8.
3. Run `pnpm db:migrate` against an empty database to confirm `0000_glossy_black_tom.sql` applies.

## Verifying this document

These are the checks behind the status above; re-run them before trusting any line:

```sh
pnpm typecheck && pnpm typecheck:server && pnpm test
grep -rliI -e posthog -e stripe -e supabase src server index.html package.json
grep -nE "postgres-js|pg-core" server/db/index.ts server/db/schema.ts
node -e "const p=require('./package.json');console.log(p.dependencies['@mantine/core'])"
gh pr list --repo fortytwowill/iCTRL --state open
```
