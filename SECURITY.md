# Security policy

## Reporting a vulnerability

Report security issues privately, not in a public issue. Use GitHub's [private vulnerability reporting](https://github.com/fortytwowill/iCTRL/security/advisories/new) on this repository.

Please include what you found, how to reproduce it, and what an attacker could do with it. We will acknowledge the report, agree a disclosure timeline with you, and credit you unless you prefer otherwise.

## Scope

iCTRL is self-hosted software. Each deployment is operated by whoever runs it, so the operator — not this project — controls the data, the network boundary and the secrets. Report defects in the software here; report problems with a particular deployment to the organisation running it.

## What operators must get right

These are the deployment mistakes most likely to matter:

- **`BETTER_AUTH_SECRET`** signs sessions. Generate a unique value per environment with `openssl rand -base64 32`. Never reuse the placeholder from `.env.example`, and never commit it. If it leaks, rotate it immediately — a leaked signing secret allows session forgery, and rotating invalidates existing sessions.
- **Put TLS in front of the app.** It serves plain HTTP; terminate TLS at a reverse proxy and set `BETTER_AUTH_URL` to the HTTPS origin.
- **`BETTER_AUTH_TRUSTED_ORIGINS`** should list only origins you control. It is the CORS boundary for the auth API.
- **Do not expose PostgreSQL publicly.** The Compose file publishes it on the host for convenience in development.
- **Keep `.env` out of version control.** It is gitignored; check before you commit, and prefer your orchestrator's secret store over a file.
- **Back up before migrating.** `bun run db:migrate` applies forward migrations and has no rollback.

## How authorization works

Authorization lives on the server, not in the client routes. Every list and write endpoint passes through `server/lib/auth-surface-guard.ts`, `server/lib/org-write-guard.ts`, `server/lib/org-roles.ts` and `server/src/auth/access-control.ts`. Client-side guards such as `ProtectedRoute` are a convenience and are not a security boundary.

Database constraints backstop tenant scoping: composite organisation foreign keys on items and the transaction ledger, org-scoped unique indexes, pending-invitation uniqueness per organisation/address, and the session active-organisation foreign key. Unique conflicts are mapped to defined 400/409 responses. `auth-surface-guard.ts` blocks Better Auth's reimplemented organisation routes; the app owns `/api/auth/organization/create` and invitation acceptance in `server/routes/auth.ts`.

If you add an API route, route it through those guards and add a test for the denied case, not only the allowed one.

## Supported versions

This project is pre-1.0. Security fixes land on `main`; there are no maintained release branches yet.

## Accepted risks

### elliptic 6.6.1: CVE-2025-14505 (GHSA-848j-6mx2-7j84), medium

- **Decision:** accepted. No code change.
- **Reachability:** build-time only. Chain: `vite-plugin-node-polyfills` -> `node-stdlib-browser` -> `crypto-browserify` -> `browserify-sign` -> `elliptic`, used by the browser build for ExcelJS support (`vite.config.ts`). Strix judged it devDependency-only with no runtime path.
- **No fix available:** `pnpm audit` names `>=6.6.2`, but that version is not published (`npm view elliptic@6.6.2` returns 404).
- **Effect:** the Strix gate reports WARN for this finding. It is not suppressed.
- **Revisit when:** elliptic 6.6.2 or later is published (then pin it via `overrides` in `package.json`), or `vite-plugin-node-polyfills` is removed.
- **Context:** recorded on PR #11 (https://github.com/fortytwowill/iCTRL/pull/11#issuecomment-7242905565).

### Operator-set outbound endpoints (SSRF): AI provider and Sentry DSN, medium

- **Decision:** accepted. No code change.
- **Reachability:** `PUT /api/settings/ai-assistant` and `PUT /api/settings/sentry` take any http(s) URL, internal hosts included (`aiEndpointProblem` in `server/lib/ai-provider.ts`, `SENTRY_DSN_PATTERN` in `server/lib/error-reporting-rules.ts`). The server then calls it: chat completions with the organisation's API key and an inventory snapshot, or captured error reports. Only an organisation's master admin can write either setting.
- **Why:** self-hosters point the assistant at Ollama or another model server on localhost or the LAN, and at a Sentry on their own network. Blocking private addresses would break that, and the master admin already administers the deployment.
- **Effect:** the Strix gate reports MEDIUM SSRF findings for both. They are not suppressed.
- **Revisit when:** iCTRL is offered as a multi-tenant hosted service where a tenant's master admin is not the operator. Then block private, loopback and link-local ranges by default, with an environment opt-in for self-hosters.

## Dependency pins

`package.json` cannot carry comments, so the reason for each entry in its `overrides` is recorded here. Re-verify a pin before changing it: `bun audit` names the vulnerable range, and the pin has to sit outside it and be a version the registry actually publishes.

| Override | Pin | Why |
| --- | --- | --- |
| `lodash` | `4.18.1` | Code injection via `_.template`, vulnerable `>=4.0.0 <=4.17.23` (high). The tree resolved 4.17.21 through transitive dependents; 4.18.1 is the first published version outside the range. |
| `uuid` | `11.1.1` | No reason was recorded when this pin was introduced. |
| `basic-ftp` | `6.2.4` | GHSA-c475-qrg2-pj4r, GHSA-5pm8-86m8-9m6r, GHSA-r4jh-29pc-gfqr: `<=6.2.3` (high and two moderate). 6.2.4 is the first published version outside all three. |
| `re2js` | `2.8.7` | GHSA-gg6h-894w-4m9c: `<2.8.7` (high). |
| `katex` | `0.18.11` | GHSA-238p-pmpm-9mq7: `<0.18.2` (low). Stays on the 0.18 line to avoid the 0.19 API jump. |
| `@typescript-eslint/typescript-estree>minimatch` | `^11.0.1` | GHSA-g3hv-75wg-m249: `<11.0.1` (moderate). Scoped to that parent because eslint's own minimatch 3.x is not in the advisory's paths. |
| `esbuild` | `0.25.0` | No reason was recorded when this pin was introduced. |
| `cross-spawn` | `^7.1.0` | GHSA-ghv9-86vm-4v8m: `>=7.0.0 <7.1.0` (critical, command injection on Windows when spawning batch files). Reached only through eslint. |

`trustedDependencies` is empty on purpose: no dependency runs an install script.
