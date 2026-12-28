# Deployment

Deploy iCTRL on your own infrastructure. It is one Bun process plus a PostgreSQL database; there is no managed backend to provision and no vendor account to create.

## With Kiri

[Kiri](https://runkiri.com) is a free container runtime for Mac, Windows and Linux. It builds from the `Dockerfile` and runs the Compose file as they are, and it brings its own Compose, so there is nothing else to install. On a Linux server it is a `.deb` or `.rpm` package and runs under systemd.

```bash
curl -fsSL https://runkiri.com/install.sh | bash
```

That script covers Mac and Linux. On a Mac, `brew install --cask libracoder/kiri/kiri` does the same, and the Windows installer is on the [download page](https://runkiri.com/download/).

Kiri is still in beta. The `Dockerfile` and `compose.yaml` are standard files, so any Docker-compatible engine runs the same subcommands if you need a fallback.

`compose.yaml` defines three services:

| Service | Image | Notes |
| --------- | ------- | ------- |
| `app` | built from `Dockerfile` | the Express server, serving the built SPA; published on every interface, on `APP_PORT` (default 3101) |
| `db` | `postgres:19-alpine` | published on 127.0.0.1 only, on `POSTGRES_PORT` (default 5433) to avoid clashing with a local Postgres |
| `mailpit` | `axllent/mailpit` | catches outbound mail; drop it in production and point `SMTP_URL` or `RESEND_API_KEY` at a real transport |

`app` is the only service other machines can reach. It speaks plain HTTP, so on a server put a TLS proxy in front of it and block `APP_PORT` at the firewall, or sessions and passwords cross the network unencrypted. `db` and `mailpit` listen on `127.0.0.1` only.

Images are pinned by digest in `compose.yaml` and `Dockerfile`, so a rebuild uses the same content every time. Dependabot proposes the updates.

Compose forwards the documented application variables from `.env` into `app`: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_TRUSTED_ORIGINS`, `SETTINGS_ENCRYPTION_KEY`, `APP_URL`, `SMTP_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `ORGANIZATION_MAIL_DAILY_LIMIT`, `TWILIO_API_BASE_URL`, `AI_ALLOW_PRIVATE_ENDPOINTS`, `SENTRY_ALLOW_PRIVATE_HOSTS`, `TRUST_PROXY`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_NAME` and `PORT` (`APP_PORT`). While `SMTP_URL` is unset, mail goes to the bundled catcher at `mailpit:1025`. Do not set it to `localhost`: inside the container that is the container itself. Set `SMTP_URL` to a real server or remove its mailpit default and set `RESEND_API_KEY` before dropping the `mailpit` service.

`POSTGRES_USER`, `POSTGRES_PASSWORD` and `APP_DB_PASSWORD` have no defaults — compose fails fast if they are unset, by design.

The app does not connect as the database owner. It logs in as `ictrl_app`, which row-level security applies to, and it refuses to start with a superuser. The one-shot `migrate` service runs as the owner and creates that login.

```bash
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD, APP_DB_PASSWORD (openssl rand -hex 24) and a fresh BETTER_AUTH_SECRET
kiri compose up -d --wait db
kiri compose run --rm --build migrate
kiri compose up -d --build
```

The database keeps its data in a named volume, so `kiri compose down` does not destroy it. `kiri compose down -v` does.

## Without containers

The image is a two-stage build on `oven/bun:1.5.0-alpine`: the first stage builds the frontend, the second installs production dependencies, sets `NODE_ENV=production`, exposes port 3101 and runs `bun server/index.ts`. Bun executes the TypeScript server directly, so there is no server compile step. To do the same by hand:

```bash
bun install --frozen-lockfile
bun run build
bun run db:migrate   # needs DATABASE_URL and MIGRATION_DATABASE_URL
NODE_ENV=production bun server/index.ts
```

In production the server serves `dist/` itself, so no separate web server is required. Put a reverse proxy in front of it for TLS.

## Configuration

See [reference/environment-variables.md](reference/environment-variables.md). Before going live:

- `BETTER_AUTH_SECRET` — a fresh, unique value of at least 32 characters. This signs sessions; a shared or leaked secret lets anyone forge one.
- `SETTINGS_ENCRYPTION_KEY` — encrypts the provider keys organisations save. Keep a copy apart from the database backups. See [Saved provider keys](#saved-provider-keys).
- `BETTER_AUTH_URL` — the public origin, over HTTPS.
- `BETTER_AUTH_TRUSTED_ORIGINS` — every other origin that calls the API. The value of `BETTER_AUTH_URL` is always trusted and does not need repeating.
- `TRUST_PROXY` — required when a reverse proxy sits in front of the API, and only then. Without it every visitor has the proxy's address and shares one rate limit for sign-in, sign-up and password reset. Set it to the number of proxy hops (usually `1`) or to the proxy's IP/CIDR, so Express derives the client address from `X-Forwarded-For` correctly. It defaults to `false`: without a trusted proxy the socket address is the only safe client address. Avoid `true`: it trusts every hop and is safe only if the proxy overwrites the header instead of appending to it.
- `RESEND_API_KEY` or `SMTP_URL` — without one, nobody can confirm a new account, so nobody new can sign in; password reset and magic-link sign-in fail too.
- `NODE_ENV=production`.
- `APP_URL` or `BETTER_AUTH_URL` — invitation links are built from a configured origin; production refuses to send invitation mail when both are absent.

Keep secrets out of the repository. `.env` is gitignored; supply it through your orchestrator's secret mechanism rather than baking it into an image.

## Database on another host

The bundled database is reached over the Compose network without TLS. For a database on another machine, change the host in `DATABASE_URL` and `MIGRATION_DATABASE_URL` and add `?sslmode=verify-full` to both. With Compose, edit the host in `compose.yaml` and set `PGSSLMODE=verify-full` in `.env`. `verify-full` checks the certificate and host name; for a private certificate authority add `&sslrootcert=/path/to/ca.pem` to the URL. Do not rely on `sslmode=require`: the driver then encrypts without checking who it is talking to.

## Saved provider keys

The Resend, Twilio and AI keys that organisations save are encrypted with `SETTINGS_ENCRYPTION_KEY`. On a deployment that already has saved keys:

1. Take a database backup.
2. Set `SETTINGS_ENCRYPTION_KEY`, then stop an app that is running without it (`kiri compose stop app`), or restart it with the key. An app without the key cannot read an encrypted one.
3. Run the migrate step, then start the app. The migrate step encrypts the keys saved earlier and prints counts only. Without the variable, or with one that cannot read keys already encrypted, it warns and encrypts nothing. `bun run db:seal-settings` does the same on its own.

Backups made before step 3 still hold the keys in readable form. Replace the keys at the providers if such a backup may have left your control. An older release cannot read encrypted keys, so after going back to one, enter them again.

## Migrations

`bun run db:migrate` applies the migrations as `MIGRATION_DATABASE_URL`, then the row-level security policies, then creates or updates the login named in `DATABASE_URL`. With Compose, run `kiri compose run --rm --build migrate`. Run it on every deploy, before the new app starts. Take a database backup first; the command applies forward migrations and has no rollback.

The same step lets only the `DATABASE_URL` login, the owner and superusers connect to the database. If another login needs it, such as one for backups or monitoring, run `GRANT CONNECT ON DATABASE <database> TO <login>` once; later runs keep that grant. When several deployments share one PostgreSQL server, give each its own login name and run the migrate step on each: the database roles behind the logins belong to the whole server.

## Upgrades

For the release that hashes session tokens, stop the old app before migrating (`kiri compose stop app`, run the migrate step, then start). Then nobody is signed out. An old app left running against the hashed tokens finds no session and clears the visitor's cookie, and going back to an older release signs everyone out. The endpoints that list or revoke single sessions (`/list-sessions`, `/revoke-session`, `/revoke-other-sessions`, `/admin/list-user-sessions`, `/admin/revoke-user-session`) now answer 404. Revoking all of a user's sessions and banning still work.

```bash
git pull
bun install --frozen-lockfile
bun run build
bun run db:migrate
```

Then restart the process. With Compose: `kiri compose run --rm --build migrate`, then `kiri compose up -d --build`.

Upgrading from a release without `APP_DB_PASSWORD`: add it to `.env` (and `MIGRATION_DATABASE_URL` outside Compose, with `DATABASE_URL` changed to the `ictrl_app` login), then run the migrate step.

The Compose file is named `compose.yaml`; it was `docker-compose.yml` in earlier releases. `kiri compose` finds it by itself, so drop any `-f docker-compose.yml` from your own scripts.

### Moving to a new PostgreSQL major version

A new PostgreSQL major version cannot read the data directory of an older one, so a release that changes the `db` image from one major to another (16 to 19, for example) needs a dump and a restore. If you skip this, nothing is lost: started on a volume that still holds an older major's data, `db` exits with `Error: in 18+, these Docker images are configured to store database data in a format which is compatible with "pg_ctlcluster"` instead of starting with an empty database.

Take the dump while the old version is still running, before `git pull`:

```bash
# 1. Dump the database with the old server.
kiri compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > ictrl-dump.sql
grep -c 'PostgreSQL database dump complete' ictrl-dump.sql   # must print 1

# 2. Stop the stack and delete the old data volume. From here on the dump is the only copy.
kiri compose down -v

# 3. Update, start the new PostgreSQL on its own, wait until it really accepts connections, and load the dump.
git pull
kiri compose up -d --wait db
kiri compose exec -T db sh -c 'until pg_isready -q -h 127.0.0.1; do sleep 1; done'
# A dump carries the policies and grants but not the roles, so create those first.
kiri compose run --rm --build migrate bun server/db/migrate.ts --roles-only
kiri compose exec -T db sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < ictrl-dump.sql

# 4. Migrate, then start everything else.
kiri compose run --rm --build migrate
kiri compose up -d --build
```

If you already updated and `db` is refusing to start, check out the commit you were running before, run `kiri compose up -d db`, and start from step 1.
