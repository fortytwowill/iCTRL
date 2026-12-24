# Runbook: making this repository public

**Do not change repository visibility until steps 1 and 2 are complete.**

Repository history contains credentials. Making the repository public publishes that history permanently: anyone can read any commit by SHA, and archival mirrors and forks are outside your control once they exist. Removing a file from the current tip does not help, because the old commit still contains it.

## What is exposed, and where

Verified against history on 2026-11-05, with the Resend key added on 2026-12-24. The current tip is clean — a scan of every tracked file for `sk_live`, `sk_test`, `whsec_`, `phc_`, `re_`, JWTs, AWS access keys, GitHub tokens and PEM private keys returns nothing. Everything below is reachable only through history.

| Commit | Path | Contents |
| -------- | ------ | ---------- |
| `94999d7` | `.env` | `BETTER_AUTH_SECRET`, 40 characters, not a placeholder |
| `fe7a62a` | `.env` | `BETTER_AUTH_SECRET`, placeholder value |
| `edbc99c` | `.env` | `VITE_POSTHOG_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_PUBLISHABLE_KEY` |
| `8d57177` | `.env` | the four `VITE_SUPABASE_*` values |
| `b4bade6`, `75e57ed` | `.env` | three of the same `VITE_SUPABASE_*` values, without the anon key |
| `8be62dc` | `.env` | URL and anon key of an earlier Supabase project, `kwrkvbvexjmvdisyweqp` |
| `e432fbb`, `0922038` | `docs/CONTACT_FORM_FIX.md` | `RESEND_API_KEY`, revoked |
| `b6102ed` | `strix_runs/inventoryctrl_9cdf/.state/agents.db` | the same `RESEND_API_KEY`, revoked |
| various | `.source-aware/gitleaks.json` | 5 findings, each quoting the matched value in `Secret` and `Match` |
| various | `.source-aware/trufflehog.json` | 133 `Raw`/`RawV2` fields; none marked `Verified`, but quoted verbatim |
| various | `test-terms.js` | Supabase project URL and a complete anon JWT |
| various | `docs/reference/stripe-secrets-and-config.md` | Stripe configuration documentation, no keys |
| various | 4 PostHog documents under `docs/` | analytics configuration |

`BETTER_AUTH_SECRET` was the serious one. It signs sessions, so anyone holding it can forge a session for any user of a deployment still using that value.

## Step 1 — Rotate. Do this first

**Status as of 2026-12-24: done, except confirming in the Supabase dashboard that the earlier project is deleted.**

Rotation is what actually revokes access. The history rewrite in step 2 cannot un-leak anything already cloned, and the repository has been private but shared, so assume the values are known to everyone who had access.

- [x] **`BETTER_AUTH_SECRET`** — rotated, confirmed by the project owner on 2026-12-24. This invalidates all existing sessions; users sign in again. A deployment that still uses the old value stays forgeable: generate a new one with `openssl rand -base64 32`.
- [x] **Resend** — revoked, confirmed by the project owner on 2026-12-24. A deployment that used the key needs a new one to send account email.
- [x] **Supabase** — done 2026-11-05. Project `katrzxlydbvuabyhuliq` was deleted, which revokes its anon and publishable keys. The values in history are now inert.
- [x] **PostHog** — done 2026-11-05. The project API key from `edbc99c` was revoked.
- [ ] **Earlier Supabase project** — `kwrkvbvexjmvdisyweqp`, used before `katrzxlydbvuabyhuliq`. Its address no longer resolved on 2026-12-24, so it is not reachable. Confirm in the Supabase dashboard that it is deleted and not only paused.
- [x] **Stripe** — checked 2026-12-24. No file version in history contains a Stripe secret, restricted, publishable or webhook key.
- [x] **Anything the scanner reports quoted** — checked 2026-12-24. The real values are the Supabase and PostHog ones above, and three Supabase sign-in tokens that expired on 2026-09-27. The rest are examples from third-party packages, or chance matches inside encoded text. A new gitleaks run over the whole history found no other credential, but it does not report the Resend key in either place, so do not rely on it alone.

## Step 2 — Rewrite history

Only after step 1. Requires [`git-filter-repo`](https://github.com/newren/git-filter-repo).

```bash
# Work on a throwaway clone, never on the only copy you have.
git clone --mirror https://github.com/fortytwowill/iCTRL.git ictrl-purge.git
cd ictrl-purge.git

git filter-repo \
  --invert-paths \
  --path .env \
  --path test-terms.js \
  --path .source-aware/ \
  --path strix_runs/ \
  --path docs/CONTACT_FORM_FIX.md \
  --path docs/reference/stripe-secrets-and-config.md \
  --path docs/reference/posthog-implementation.md \
  --path docs/reference/posthog-event-taxonomy.md \
  --path docs/plans/posthog-server-rollout-plan.md \
  --path docs/runbooks/posthog-validation.md
```

Then verify the purge before pushing anything:

```bash
# Each of these must print nothing.
git log --all --diff-filter=A --name-only --format= | sort -u | grep -E '^(\.env$|test-terms\.js|\.source-aware/|strix_runs/|docs/CONTACT_FORM_FIX\.md)'
git grep -I -n 'BETTER_AUTH_SECRET=' $(git rev-list --all) -- .env
```

Push only once both are silent:

```bash
git push --force --mirror
```

This rewrites every commit SHA. Everyone with a clone must re-clone; existing forks and open pull requests will not survive. Keep the pre-rewrite mirror until you are satisfied.

## Step 3 — Prepare the repository

- [x] Enforcement contact set in `CODE_OF_CONDUCT.md` to `contact@capyco.ca`, 2026-11-05.
- [x] `docs/TERMS.md` and `docs/PRIVACY.md` removed 2026-11-05. They are contracts for the hosted service, not for this software, and their sub-processor lists were out of date. The hosted service serves them itself.
- [x] `LICENSE` names the copyright holder: `Copyright (c) 2026 Capybara Corporation`, set 2026-11-05.
- [x] Upstream relicensing confirmed. The majority of this history — 303 commits — was authored by Rick Adipa, and no licence file existed before `09e7ed3`. The project owner confirms permission was obtained from Rick Adipa to distribute that work under MIT. Keep that confirmation in writing outside this repository, since the repository itself is not evidence of it.
- [ ] Delete the stale branches `refactor/sqlite-pnpm`, `feat/step5-github-publish`, `security/server-authz-guards` and `chore/postgres-and-mantine-v8` if they are no longer wanted. They will become public too.

## Step 4 — Flip visibility, then verify

- [ ] Enable **secret scanning** and **push protection** in repository settings. Both are free on public repositories and would have caught the committed `.env`.
- [ ] Confirm the `secrets` job in `.github/workflows/ci.yml` runs and passes on the rewritten history.
- [ ] Enable branch protection on `main`, requiring the `verify` job. Until now the only required check linted Markdown.
- [ ] Re-run the exposure scan above against the public repository and confirm it is silent.
