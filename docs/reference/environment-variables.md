# Environment variables

Every variable iCTRL reads. `.env.example` is the authoritative template; copy it to `.env` and edit. `.env` is gitignored and must never be committed.

## Required

| Variable | Purpose |
| ---------- | --------- |
| `DATABASE_URL` | The app's login, e.g. `postgresql://ictrl_app:password@localhost:5432/ictl`. Row-level security applies to it; the server refuses to start as a superuser. |
| `MIGRATION_DATABASE_URL` | The database owner. Used by `bun run db:migrate`, the owner scripts and Drizzle Kit, never by the server. |
| `APP_DB_PASSWORD` | Compose only: the password `compose.yaml` puts into the app's `DATABASE_URL`. |
| `BETTER_AUTH_SECRET` | Signs sessions. Generate with `openssl rand -base64 32`; production refuses to start under 32 characters. Unique per environment. Leaking it allows session forgery, so rotate it if it is ever exposed. |
| `BETTER_AUTH_URL` | The application's own public origin, e.g. `http://localhost:3101` in development. Always a trusted origin. |

## Saved provider keys

| Variable | Purpose |
| ---------- | --------- |
| `SETTINGS_ENCRYPTION_KEY` | Encrypts the Resend, Twilio and AI keys that organisations save under Configurations (AES-256-GCM, `server/lib/secret-box.ts`). Generate with `openssl rand -base64 32`, different from `BETTER_AUTH_SECRET`. The server starts without it, but saving a key is refused; a malformed value stops the server. If it is lost or replaced, the saved keys cannot be read and have to be entered again. |

## Email

One of these is required, or password reset and magic-link sign-in will fail.

| Variable | Purpose |
| ---------- | --------- |
| `RESEND_API_KEY` | Resend API key for outbound mail. |
| `SMTP_URL` | SMTP connection string, e.g. `smtp://localhost:1025` for a local catcher with `bun run dev`. With Compose, leave it unset to use the bundled Mailpit; `localhost` there is the app container itself. |
| `EMAIL_FROM` | From address, e.g. `iCTRL <no-reply@ictrl.local>`. |

Account mail — password reset and magic-link sign-in — uses the deployment's own transport only. It ignores any Resend key an organisation has saved in Settings, so that account credentials never travel on a tenant's provider. Organisation mail such as invitations still prefers the organisation's own key. The From address saved in Settings is used only with that key; mail sent through the deployment's own transport always comes from `EMAIL_FROM`.

`ORGANIZATION_MAIL_DAILY_LIMIT` (default `500`) caps how many invitations and stock alerts all organizations together may send on the deployment's transport in 24 hours. Set it below your provider's daily quota. Account mail and organizations with their own Resend key are not counted. `0` sends none. `ORGANIZATION_MAIL_OWNER_DAILY_LIMIT` (default a fifth of the total, so `100`) is the part of it that the organizations of one owner (their earliest master admin) may send. Stock alerts can use at most half of that part, so invitations can still go out. Owners who registered in the last 7 days share one such part between them, so new accounts cannot use up the total. If you run a single team, set it to the total. Over the limit an alert is dropped and logged, and an invitation is saved but reported as not mailed.

## Optional

| Variable | Default | Purpose |
| ---------- | --------- | --------- |
| `TRUST_PROXY` | `false` | Required behind a reverse proxy, and only there: the number of proxy hops (usually `1`) or the proxy's IP/CIDR, so Express derives the client address from `X-Forwarded-For`. Better Auth keys its rate limit on that address, and account mail is limited to 60 messages an hour from each; without the setting, everyone behind the proxy shares one limit. Avoid `true`: it trusts every hop and is safe only if the proxy overwrites the header. |
| `PGSSLMODE` | empty (no TLS) | For a database on another host: `verify-full`. `require` does not check the certificate. See [DEPLOYMENT.md](../DEPLOYMENT.md#database-on-another-host). |
| `BETTER_AUTH_TRUSTED_ORIGINS` | `http://localhost:8080` outside production, empty in production | Comma-separated extra origins allowed to call the auth API. `BETTER_AUTH_URL` is trusted automatically. Do not list a localhost address in production. |
| `APP_URL` | the Vite dev server outside production, `BETTER_AUTH_URL` in production | The web application's own public origin. Emailed links send the browser here: invitation, sign-in and address-confirmation links. The default is right for `bun run dev` and for a production server that serves the built app itself, so set it only when the web app and the API are on other, different origins. The value is trusted as an auth origin. |
| `PORT` | `3101` | Port the Express server listens on. |
| `NODE_ENV` | `development` | Set to `production` in production; the server then serves the built `dist/`. |
| `TWILIO_API_BASE_URL` | `https://api.twilio.com` | Operator-only override of the Twilio API base URL, for tests or an outbound proxy. Twilio credentials themselves are entered per organisation under Configurations, not here. |
| `AI_ALLOW_PRIVATE_ENDPOINTS` | — | Set to `true` to let the AI assistant call private, loopback and link-local addresses, such as Ollama on the same machine or network, and to accept `http://` endpoints. Without it an endpoint must be public and use `https://`, because each request carries the API key. Off by default because any organisation's master admin chooses the endpoint; leave it off when you do not trust everyone who can sign up. |
| `SENTRY_ALLOW_PRIVATE_HOSTS` | — | Set to `true` to accept a Sentry DSN on a private, loopback or link-local address and send server error reports there. Off by default for the same reason as `AI_ALLOW_PRIVATE_ENDPOINTS`. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | — | OTLP endpoint for OpenTelemetry tracing (`server/lib/tracing.ts`); tracing stays off when unset. Request spans leave out the query string, reset tokens and invitation ids. |
| `OTEL_SERVICE_NAME` | `ictrl` in Compose | The name this server's traces carry. |
| `VITE_HOST` | `localhost` | Development only: address the Vite dev server listens on. Set `0.0.0.0` to reach it from another device on a network you trust. |
| `VITE_ALLOWED_HOSTS` | — | Development only: comma-separated host names, besides `localhost` and IP addresses, that the Vite dev server answers to. |
| `VITE_WEB_PORT` | `8080` | Development only: Vite dev server port used by `bun run dev`. |
| `VITE_API_PROXY_TARGET` | `http://localhost:3101` | Development only: Vite dev proxy target for `/api`. |
| `VISUAL_AUDIT` | — | Browser tests only: `1` turns off sign-in rate limits. Ignored when `NODE_ENV` is `production`. |

## Compose file only

Read by `compose.yaml`, not by the application.

| Variable | Default | Purpose |
| ---------- | --------- | --------- |
| `POSTGRES_USER` | none — required | Database user. Compose fails fast if unset. |
| `POSTGRES_PASSWORD` | none — required | Database password. Compose fails fast if unset. |
| `POSTGRES_DB` | `ictl` | Database name. |
| `APP_PORT` | `3101` | Host port for `app`, passed to the server as `PORT`. |
| `MAILPIT_SMTP_PORT` | `1025` | Host SMTP port for Mailpit, bound to `127.0.0.1`. |
| `MAILPIT_UI_PORT` | `8025` | Host web UI port for Mailpit, bound to `127.0.0.1`. |
| `POSTGRES_PORT` | `5433` | Host port for the database, bound to 127.0.0.1 only. Chosen to avoid clashing with a local Postgres on 5432. |

## Removed

These were read by InventoryCtrl before the fork and are ignored now. If you are migrating an old `.env`, drop them: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_POSTHOG_API_KEY`, `VITE_POSTHOG_HOST`, and every `STRIPE_*` variable.
