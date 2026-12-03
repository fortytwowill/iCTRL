# Deployment

Deploy iCTRL on your own infrastructure. It is one Bun process plus a PostgreSQL database; there is no managed backend to provision and no vendor account to create.

## With Docker Compose

`docker-compose.yml` defines three services:

| Service | Image | Notes |
| --------- | ------- | ------- |
| `app` | built from `Dockerfile` | the Express server, serving the built SPA |
| `db` | `postgres:19-alpine` | published on `POSTGRES_PORT` (default 5433) to avoid clashing with a local Postgres |
| `mailpit` | `axllent/mailpit:latest` | catches outbound mail; drop it in production and point `SMTP_URL` or `RESEND_API_KEY` at a real transport |

`POSTGRES_USER` and `POSTGRES_PASSWORD` have no defaults — compose fails fast if they are unset, by design.

```bash
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD, and a fresh BETTER_AUTH_SECRET
docker compose up -d
docker compose exec app bun run db:migrate
```

The database keeps its data in a named volume, so `docker compose down` does not destroy it. `docker compose down -v` does.

## Without Docker

The image is a two-stage build on `oven/bun:1.4.5-alpine`: the first stage builds the frontend, the second installs production dependencies, sets `NODE_ENV=production`, exposes port 3101 and runs `bun server/index.ts`. Bun executes the TypeScript server directly, so there is no server compile step. To do the same by hand:

```bash
bun install --frozen-lockfile
bun run build
bun run db:migrate
NODE_ENV=production bun server/index.ts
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

`bun run db:migrate` runs `drizzle-kit migrate` against `DATABASE_URL`. Run it on every deploy that carries a new file in `server/drizzle/`. Take a database backup first; the command applies forward migrations and has no rollback.

## Upgrades

```bash
git pull
bun install --frozen-lockfile
bun run build
bun run db:migrate
```

Then restart the process, or `docker compose up -d --build`.

### Moving to a new PostgreSQL major version

A new PostgreSQL major version cannot read the data directory of an older one, so a release that changes the `db` image from one major to another (16 to 19, for example) needs a dump and a restore. If you skip this, nothing is lost: started on a volume that still holds an older major's data, `db` exits with `Error: in 18+, these Docker images are configured to store database data in a format which is compatible with "pg_ctlcluster"` instead of starting with an empty database.

Take the dump while the old version is still running, before `git pull`:

```bash
# 1. Dump the database with the old server.
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > ictrl-dump.sql
grep -c 'PostgreSQL database dump complete' ictrl-dump.sql   # must print 1

# 2. Stop the stack and delete the old data volume. From here on the dump is the only copy.
docker compose down -v

# 3. Update, start the new PostgreSQL on its own, wait until it really accepts connections, and load the dump.
git pull
docker compose up -d --wait db
docker compose exec -T db sh -c 'until pg_isready -q -h 127.0.0.1; do sleep 1; done'
docker compose exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < ictrl-dump.sql

# 4. Start everything else.
docker compose up -d --build
```

If you already updated and `db` is refusing to start, check out the commit you were running before, run `docker compose up -d db`, and start from step 1.
