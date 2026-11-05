# Deployment

Deploy iCTRL on your own infrastructure. It is one Node process plus a PostgreSQL database; there is no managed backend to provision and no vendor account to create.

## With Docker Compose

`docker-compose.yml` defines three services:

| Service | Image | Notes |
| --------- | ------- | ------- |
| `app` | built from `Dockerfile` | the Express server, serving the built SPA |
| `db` | `postgres:16-alpine` | published on `POSTGRES_PORT` (default 5433) to avoid clashing with a local Postgres |
| `mailpit` | `axllent/mailpit:latest` | catches outbound mail; drop it in production and point `SMTP_URL` or `RESEND_API_KEY` at a real transport |

`POSTGRES_USER` and `POSTGRES_PASSWORD` have no defaults — compose fails fast if they are unset, by design.

```bash
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD, and a fresh BETTER_AUTH_SECRET
docker compose up -d
docker compose exec app pnpm db:migrate
```

The database keeps its data in a named volume, so `docker compose down` does not destroy it. `docker compose down -v` does.

## Without Docker

The image is a two-stage build: Node 20 Alpine compiles the frontend and server, then a slim runtime stage exposes port 3000 and runs `node server/index.js`. To do the same by hand:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm db:migrate
NODE_ENV=production node server/index.js
```

In production the server serves `dist/` itself, so no separate web server is required. Put a reverse proxy in front of it for TLS.

## Configuration

See [reference/environment-variables.md](reference/environment-variables.md). Before going live:

- `BETTER_AUTH_SECRET` — a fresh, unique value. This signs sessions; a shared or leaked secret lets anyone forge one.
- `BETTER_AUTH_URL` — the public origin, over HTTPS.
- `BETTER_AUTH_TRUSTED_ORIGINS` — every other origin that calls the API. The value of `BETTER_AUTH_URL` is always trusted and does not need repeating.
- `RESEND_API_KEY` or `SMTP_URL` — without one, password reset and magic-link sign-in fail.
- `NODE_ENV=production`.

Keep secrets out of the repository. `.env` is gitignored; supply it through your orchestrator's secret mechanism rather than baking it into an image.

## Migrations

`pnpm db:migrate` runs `drizzle-kit migrate` against `DATABASE_URL`. Run it on every deploy that carries a new file in `server/drizzle/`. Take a database backup first; the command applies forward migrations and has no rollback.

## Upgrades

```bash
git pull
pnpm install --frozen-lockfile
pnpm build
pnpm db:migrate
```

Then restart the process, or `docker compose up -d --build`.
