# Agent instructions

iCTRL is a self-hosted, multi-tenant inventory app: a React app in `src/`, an Express API on Bun in `server/`, and PostgreSQL through Drizzle.

## Source of truth

Each topic has one home. Read the matching file before a change.

| File | Read it when you change |
| --- | --- |
| `docs/planning/PRD.md` | What the product does, for whom, its rules, limits or scope |
| `docs/planning/TRD.md` | The stack, architecture, routes, hosting, integrations or dependencies |
| `docs/planning/FLOW.md` | A screen, a route in the app, or what a button does |
| `docs/planning/DESIGN-BRIEF.md` | Colours, type, spacing, components, states or the logo |
| `docs/planning/BACKEND-SCHEMA.md` | Tables, relationships, roles, access or deletion |
| `docs/planning/IMPLEMENTATION-PLAN.md` | Anything that finishes or adds a feature |

- Update the matching file in the same pull request.
- If a file and the code disagree, the code is what runs. Say so and fix the file.
- Build status lives only in `docs/planning/IMPLEMENTATION-PLAN.md`.
- `docs/archive/` is history. Do not follow it.

## Commands

| Command | What it does |
| --- | --- |
| `bun install --frozen-lockfile` | Install exactly what `bun.lock` lists |
| `bun run dev` | Web server on 8080 and API on 3101 |
| `bun run build` | Production build into `dist/` |
| `bun run typecheck` | Type-check the browser app and the Vite config |
| `bun run typecheck:server` | Type-check the server |
| `bun run lint` | ESLint |
| `bun run test` | Vitest suite. Needs Node.js 24 or newer |
| `bun run test:bun` | The suite under `bun test` |
| `bun run visual` | Browser tests on a throwaway database. Needs a running PostgreSQL |
| `bun run docs:check` | Lint the Markdown and check links |
| `bun run db:generate` | Write a migration from schema changes |
| `bun run db:migrate` | Apply migrations. There is no rollback, so back up first |
| `bun run db:seed` | Add sample categories for development |

Run both type-checks, `lint`, `test`, `build` and `docs:check` before a pull request. Run `visual` when a screen changes.

Setup is in `docs/GETTING_STARTED.md`. Commit format, tests, types and comments follow [CONTRIBUTING.md](CONTRIBUTING.md).

## Authorization

The server decides access. Browser guards are a convenience, not a security boundary.

- Build a router for organization data with `orgRouter()` from `server/lib/org-router.ts`. It applies the session, membership and write guards to every route.
- Add `requireOrgAdmin` or `requireOrgMasterAdmin` from `server/lib/org-role-guards.ts` when a route needs a role.
- Take the organization from the session, never from the request, and filter every query by it.
- Test the denied case as well as the allowed one, and say in the pull request that access changed.
- `server/lib/auth-surface-guard.ts` lists the Better Auth organization routes that stay reachable. Do not add one the app replaces.

## House rules

- Write ledger rows with `ledgerEntry(kind)`. Test kinds with `PROJECT_ENTRY_TYPES` or `movesProjectAllocation` from `shared/entry-types.ts`, never by comparing strings.
- Put a rule or value that the browser and the server must agree on in `shared/`. It imports nothing from `src/` or `server/`. The browser imports it as `@shared/...`, the server by relative path.
- End a handler's `catch` with `sendRouteError` from `server/lib/route-errors.ts`. Throw `RequestError` for 400 and `ConflictError` for 409.
- Parse untyped input with `server/lib/request-values.ts`.
- Read and write organization settings through `server/lib/org-settings.ts`. Seal and open the secret in one through `server/lib/setting-secrets.ts`.
- Take query cache keys from `src/lib/queryKeys.ts`: `.for(orgId, ...)` in a query, `.all` to invalidate.
- Call the API in the browser with `request` from `src/lib/api.ts`. It throws an `ApiError` with the server's reason and status. Hooks build on `useOrgQuery` and `useSavingMutation`.
- Pass every Better Auth client result through `unwrapAuth` from `src/lib/authResult.ts`: a refusal does not throw by itself.
- Change the schema in `server/db/schema.ts`, then run `db:generate` and `db:migrate`. Never edit a migration that has been applied.
- Do not hand-edit the Better Auth tables: `user`, `session`, `account`, `verification`, `organization`, `member` and `invitation`. Change them through `server/src/auth/index.ts`.
- There is no Tailwind, shadcn/ui, Supabase, Stripe, PostHog, Vercel or serverless function. Text that says otherwise is stale.
- Secrets come from the environment. Never hardcode, commit or print one.
- Document a new or renamed variable in `docs/reference/environment-variables.md`.
