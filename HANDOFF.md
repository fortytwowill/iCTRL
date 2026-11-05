# Handoff

## Objective

Carry the InventoryCtrl → iCTRL fork to a mergeable state: a self-hosted, open-source inventory app on better-auth, Drizzle, Express 5 and Mantine, with no SaaS dependencies. Step-by-step status lives in [MIGRATION_PLAN.md](MIGRATION_PLAN.md); this file covers only the current working state.

## Current state

Branch `refactor/sqlite-pnpm` at `5d570a0`, pushed and tracking `origin/refactor/sqlite-pnpm`, working tree clean. The repository `fortytwowill/iCTRL` is private, default branch `main`, with no pull request open.

The migration itself is further along than its name suggests in some places and behind it in others: the SaaS removal, auth/server rewrite, UI conversion and Docker work all verify complete, while the database is still PostgreSQL on a branch called sqlite. `MIGRATION_PLAN.md` now records which claims were verified and which were not.

This file previously described work on branch `fix/admin-org-authority` involving Supabase migrations `20261004000014` and `20261004000015`. That work and Supabase itself have since been removed from the project; nothing in it applies.

## What changed

- `5d570a0 fix: close server-side authorization and mail-transport gaps` — the guard layer the API routes were missing, plus its tests. New: `server/lib/auth-surface-guard.ts`, `org-write-guard.ts`, `org-roles.ts`, `trusted-origins.ts`, `server/src/auth/access-control.ts`. The categories, inventory, locations, projects, users and vendors routes now go through those guards. Invitation acceptance rejects roles that are not assignable rather than trusting the role on the invitation. Password reset and magic-link sign-in use only the deployment's own transport, so account credentials never travel on a tenant's Resend key.
- `.gitignore` now excludes `.specify/` (local spec-kit scaffolding, not application code).
- History on this branch was rewritten earlier the same day, which dropped `docs/reference/stripe-secrets-and-config.md` and four PostHog documents from the branch entirely. The force-push to `origin/refactor/sqlite-pnpm` has landed, and divergence is now `0 0`.

## What remains

See the "Open:" sections and "Next actions" in [MIGRATION_PLAN.md](MIGRATION_PLAN.md). In short: settle PostgreSQL versus SQLite, settle Mantine v7 versus v8, repair `db:migrate`, replace two `npm run` calls with `pnpm run`, and open the PR into `main`.

## Blockers / risks

- **Credential documents remain on `origin/main`.** `docs/reference/stripe-secrets-and-config.md` and the PostHog documents were removed from `refactor/sqlite-pnpm` only. They are still reachable on the default branch, and a tip-commit deletion would not clear them from history anyway. If those files held live Stripe or PostHog keys, rotate the keys; removing the files is not revocation. The repository is private, so the audience is collaborators rather than the public.
- **Both database driver sets are installed at once.** `postgres`, `better-sqlite3` and `@libsql/client` all ship in `package.json`. Until that is resolved, a reader cannot tell from the dependency tree which database the app uses, and `data/ictl.db` sitting in the tree implies the wrong answer.
- **`db:migrate` is broken.** The script targets `server/db/migrate.ts`, which does not exist. Anyone trusting it to apply `server/drizzle/0000_glossy_black_tom.sql` will find nothing happened.
- **The backup bundle shares a drive with the repository.** `/Volumes/External/WILL/ictrl-backup-20261104-174111.bundle` (26 MB) holds the pre-rewrite history, verified complete, with its `refactor/sqlite-pnpm` head at the old remote tip `e101cf2`. It protects against a bad push, not against that external drive failing.

## Validation

As of 2026-11-05 on `5d570a0`:

- `pnpm typecheck` exit 0; `pnpm typecheck:server` exit 0.
- `pnpm test` exit 0 — 14 files, 120 tests, all passing.
- A scan of the committed files for credential literals (Resend, Stripe live/test, AWS access keys, GitHub tokens, PEM private keys) found none. `.env.example` carries placeholders only.
- `git bundle verify` on the backup bundle reports a complete history.

## Next steps

Pick one of the two database paths in `MIGRATION_PLAN.md` before touching anything else; both remaining code questions downstream of it (the migration file, the driver dependencies, the branch name) resolve differently depending on that choice. It is a decision, not a task, so take it to the owner rather than guessing.

If the answer is already known, the cheapest useful work is the three small repairs: `db:migrate`, the two `npm run` calls, and the PR.

## Suggested skills

- `security-audit` — before the PR, since the guard layer in `5d570a0` is the security boundary and has not been independently reviewed.
- `tdd` — the guards each shipped with unit tests; keep that shape for the database port.
