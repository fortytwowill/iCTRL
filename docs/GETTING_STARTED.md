# Getting started

Run iCTRL locally for development.

## Prerequisites

- Node.js 20 or newer
- pnpm 11 (the repository pins `pnpm@11.8.0` via `packageManager`)
- PostgreSQL 16 or newer, reachable from your machine
- An SMTP server or a Resend API key, if you want password reset and magic-link sign-in to deliver mail. For local work, a catcher such as Mailpit on `smtp://localhost:1025` is enough.

Docker is an alternative to installing Postgres yourself — see [DEPLOYMENT.md](DEPLOYMENT.md).

## Install

```bash
pnpm install
```

## Configure

```bash
cp .env.example .env
```

Then edit `.env`. Every variable is documented in [reference/environment-variables.md](reference/environment-variables.md). The two you must set:

- `DATABASE_URL` — your PostgreSQL connection string.
- `BETTER_AUTH_SECRET` — generate a fresh value, do not keep the placeholder:

```bash
openssl rand -base64 32
```

This secret signs sessions. Treat it like a password, never commit it, and use a different one per environment.

## Create the schema

```bash
pnpm db:migrate
```

This runs `drizzle-kit migrate`, which reads `drizzle.config.ts` and applies the migrations in `server/drizzle/` to the database named by `DATABASE_URL`.

To change the schema, edit `server/db/schema.ts`, then:

```bash
pnpm db:generate   # write a new migration
pnpm db:migrate    # apply it
```

## Run

```bash
pnpm dev
```

This starts both halves concurrently: Vite on port 8080 and the API on `PORT` (3000 by default). Open `http://localhost:8080`.

Note that `BETTER_AUTH_TRUSTED_ORIGINS` must include the origin you browse from, or auth calls will be rejected. `http://localhost:8080` is already in `.env.example`.

## Checks

```bash
pnpm typecheck         # frontend and shared types
pnpm typecheck:server  # server
pnpm test              # vitest
pnpm lint              # eslint
pnpm build             # production build
pnpm docs:check        # markdown lint and link check
```

## Layout

```text
src/        React SPA (components, pages, hooks, contexts, lib)
server/     Express API (index.ts, routes/, lib/, db/, src/auth/)
server/drizzle/  committed migrations
docs/       this documentation
```
