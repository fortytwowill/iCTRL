# Contributing

Thanks for considering a contribution. iCTRL is MIT-licensed and self-hosted; the goal is software an organisation can run without depending on anyone's service.

## Setup

See [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md). Short version: Bun 1.4.5+, PostgreSQL 19, then `bun install`, `cp .env.example .env`, `bun run db:migrate`, `bun run dev`.

## Before opening a pull request

All of these must pass. CI runs them too, and runs each step even when an earlier one fails, so one run shows you everything.

```bash
bun run typecheck
bun run typecheck:server
bun run lint
bun run test
bun run build
bun run docs:check
```

## Conventions

- **Commits** follow `<type>: <description>` with types `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`. Explain *why* in the body when the reason is not obvious from the diff.
- **Tests** are Vitest. Put them beside the module they cover, as `server/lib/*.test.ts` does. New behaviour needs a test; a bug fix starts with a test that reproduces it.
- **Types** — both type-checks must pass. Avoid `any`; the repository has existing `no-explicit-any` warnings and we would rather not add more.
- **Files** stay focused. Prefer several small modules over one large one.
- **Comments** explain why, not what. Do not delete an existing comment you were not asked to change.

## Authorization changes

Authorization is enforced server-side in `server/lib/` and `server/src/auth/access-control.ts`, and every list and write route goes through it. If you add or change a route:

1. Route it through the guards.
2. Test the denied case as well as the allowed one.
3. Say so in the pull request, so it gets a closer read.

Client-side route guards are a convenience, not a security boundary.

## Secrets

Never commit a secret, key, token or credential, and never paste one into an issue or pull request. Configuration comes from the environment and is documented in [docs/reference/environment-variables.md](docs/reference/environment-variables.md). CI runs a secret scan over history; if it fires on your branch, rotate the value rather than only removing the line.

## Reporting bugs and vulnerabilities

Ordinary bugs go in GitHub issues. Security vulnerabilities go through private reporting — see [SECURITY.md](SECURITY.md). Please do not open a public issue for a vulnerability.
