# Getting started

Run iCTRL locally for development.

## Prerequisites

- Bun 1.5.0 or newer (the repository pins `bun@1.5.0` via `packageManager`)
- Node.js 24 or newer, for `bun run test` only: Vitest's module mocking does not work on the Bun runtime
- PostgreSQL 19, reachable from your machine (the version the Compose file and CI run; older majors are untested)
- An SMTP server or a Resend API key: sign-up sends a confirmation link, and password reset and magic-link sign-in need it too. For local work, a catcher such as Mailpit on `smtp://localhost:1025` is enough.

[Kiri](https://runkiri.com) is an alternative to installing Postgres yourself — see [DEPLOYMENT.md](DEPLOYMENT.md).

## Install

```bash
bun install
```

## Configure

```bash
cp .env.example .env
```

Then edit `.env`. Every variable is documented in [reference/environment-variables.md](reference/environment-variables.md). The four you must set:

- `MIGRATION_DATABASE_URL` — the connection string of the database owner. Replace the `CHANGE_ME` password.
- `DATABASE_URL` — the app's own login, `ictrl_app`, on the same database. Pick a new password (`openssl rand -hex 24`); `bun run db:migrate` creates the login.
- `BETTER_AUTH_SECRET` — required; generate your own:

```bash
openssl rand -base64 32
```

This secret signs sessions. Treat it like a password, never commit it, and use a different one per environment.

- `SMTP_URL` — remove the `#` in front of it to use a mail catcher on `localhost:1025`. Without a mail transport, nobody can confirm a new account.

To save a Resend, Twilio or AI key in the app, also set `SETTINGS_ENCRYPTION_KEY`, generated the same way.

## Create the schema

```bash
bun run db:migrate
```

This applies the migrations in `server/drizzle/` as `MIGRATION_DATABASE_URL`, then the row-level security policies, then creates the login named in `DATABASE_URL`.

To change the schema, edit `server/db/schema.ts`, then:

```bash
bun run db:generate   # write a new migration
bun run db:migrate    # apply it
```

## Seed development categories

```bash
bun run db:seed
```

Writes the category list (`Adapters, Cables, Consumables, Docks, Peripherals, Storage`) into every organisation. The dashboard's Category filter reads the `categories` table rather than the free-text category on items, so a migrated database with no rows there offers nothing but "All Categories". Safe to re-run: existing names are left alone. Run it after `db:migrate` and after at least one organisation exists — the first sign-in at `http://localhost:8080` opens the create-organisation form, which calls `POST /api/auth/organization/create` (the visual audit seeds one through the same API).

## Run

```bash
bun run dev
```

This starts both halves concurrently: Vite on port 8080 and the API on `PORT` (3101 by default). Open `http://localhost:8080`.

The server accepts auth calls from `http://localhost:8080` by default. To browse from another address, such as a phone on your network, set `BETTER_AUTH_TRUSTED_ORIGINS` to every origin you use, `http://localhost:8080` included. Outside development, do not list a localhost address.

## Checks

```bash
bun run typecheck         # frontend and shared types
bun run typecheck:server  # server
bun run test              # vitest
bun run lint              # eslint
bun run build             # production build
bun run docs:check        # markdown lint and link check
bun run visual            # render every route in a browser
```

Run all of them before opening a pull request. CI runs the same set, and
`bun run visual` is the one that cannot be replaced by reading the diff.

### The visual audit

`bun run visual` loads every route in headless Chromium and fails if a page comes
up blank, logs a console error, throws, or reloads itself after first paint.

It exists because none of the checks above ever paints a page. Two separate
blank-page regressions shipped through a fully green `typecheck`, `test` and
`build`: both came from Vite's dev server discovering a dependency late,
re-optimizing, and briefly serving two copies of React, which turns every hook
call into `Invalid hook call`. Only a browser sees that.

The run provisions its own throwaway PostgreSQL database, applies the
committed migrations to it, generates a one-off auth secret, and seeds an
organisation through the product's own API. It never reads `.env`, so it
cannot reach real data or sign anything with a real secret. You need a
reachable PostgreSQL (`pg_isready`); `PGHOST`, `PGPORT` and `PGUSER` are
honoured if your instance is not the default local one.

Applying the migrations is itself part of the check: if `server/drizzle/` has
drifted from `server/db/schema.ts`, sign-up fails and the audit stops there
rather than letting a self-hoster find it.

Screenshots and traces land in `test-results/`, and `bun run visual:report` opens
the HTML report. `KEEP_DB=1 bun run visual` leaves the database behind to inspect.
There is deliberately no pixel-diff baseline: font rendering differs between a
contributor's machine and the CI runner, and a lane that cries wolf gets
switched off.

The README's screenshots in `docs/screenshots/` are pictures of the same seeded organisation. They are written only on request, by the `readme` project:

```bash
README_SCREENSHOTS=1 bun run visual --project=readme
```

## Layout

```text
src/        React SPA (components, pages, hooks, contexts, lib)
server/     Express API (index.ts, routes/, lib/, db/, src/auth/)
server/drizzle/  committed migrations
docs/       this documentation
```
