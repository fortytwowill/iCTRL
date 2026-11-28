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
- **Back up before migrating.** `pnpm db:migrate` applies forward migrations and has no rollback.

## How authorization works

Authorization lives on the server, not in the client routes. Every list and write endpoint passes through `server/lib/auth-surface-guard.ts`, `server/lib/org-write-guard.ts`, `server/lib/org-roles.ts` and `server/src/auth/access-control.ts`. Client-side guards such as `ProtectedRoute` are a convenience and are not a security boundary.

If you add an API route, route it through those guards and add a test for the denied case, not only the allowed one.

## Supported versions

This project is pre-1.0. Security fixes land on `main`; there are no maintained release branches yet.

## Accepted risks

### elliptic 6.6.1: CVE-2025-14505 (GHSA-848j-6mx2-7j84), medium

- **Decision:** accepted. No code change.
- **Reachability:** build-time only. Chain: `vite-plugin-node-polyfills` -> `node-stdlib-browser` -> `crypto-browserify` -> `browserify-sign` -> `elliptic`, used by the browser build for ExcelJS support (`vite.config.ts`). Strix judged it devDependency-only with no runtime path.
- **No fix available:** `pnpm audit` names `>=6.6.2`, but that version is not published (`npm view elliptic@6.6.2` returns 404).
- **Effect:** the Strix gate reports WARN for this finding. It is not suppressed.
- **Revisit when:** elliptic 6.6.2 or later is published (then pin it via `overrides` in `pnpm-workspace.yaml`), or `vite-plugin-node-polyfills` is removed.
- **Context:** recorded on PR #11 (https://github.com/fortytwowill/iCTRL/pull/11#issuecomment-7242905565).
