# iCTRL implementation plan

Checked against `02c4b84` on 2026-12-23.

This is the only place that records what is built.

## Rule

Do one step at a time. Test it, then start the next. If a test fails, fix it before moving on. Every change updates the matching planning document in the same pull request.

## Where the project is now

Statuses come from reading the code. The test commands below were not run while writing this.

| Feature | Status | Where |
| --- | --- | --- |
| Checkout and return | Done | `src/pages/Scanner.tsx`, `server/routes/inventory.ts` |
| Create, edit, restock and delete items | API only | `server/routes/inventory.ts` |
| Create, edit, deactivate and delete projects | API only | `server/routes/projects.ts` |
| Create, edit and delete categories and vendors | API only | `server/routes/categories.ts`, `server/routes/vendors.ts` |
| Dashboard, filters and stock status | Done, up to 1,000 items | `src/pages/Dashboard.tsx` |
| Input and output logs | Done, up to 1,000 rows for each filter | `src/components/transactions/LogListPage.tsx` |
| Accounts, organizations, roles and invitations | Done | `server/routes/auth.ts`, `server/routes/users.ts`, `server/routes/invitations.ts` |
| Switching between organizations | API only | `server/routes/auth.ts` |
| Locations | Done | `src/pages/Locations.tsx` |
| CSV export | Done, for loaded rows | `src/lib/exportCsv.ts` |
| Item QR labels | Done | `src/components/labels/labelSheet.ts` |
| Project name and thresholds | Done | `src/pages/Settings.tsx` |
| Email and SMS alerts | Done | `server/lib/stock-alerts.ts` |
| AI agentic assistant: org-scoped lookup tools, record cards, unsaved checkout and return drafts, streaming tool progress | Done | `server/lib/ai-tools.ts`, `server/lib/ai-agent.ts`, `server/routes/ai.ts` |
| AI workspace: saved chats, persisted cards and drafts, sharing, help, suggestions and monthly cap | Done | `server/routes/ai-workspace.ts`, `src/pages/Assistant.tsx`, workspace tests |
| Sentry reporting | Done | `server/lib/error-reporting.ts` |
| Bug reports | Partly done: sent and stored, no way to read them in the app | `server/routes/bug-reports.ts` |
| English, French and Spanish; light and dark | Done | `src/i18n/index.ts`, `src/theme.ts` |
| Setup wizard | Not started | None |
| Project consumption export | Not started | None |

"API only" means the server route exists and no screen calls it.

**The main gap:** a new organization cannot add an item or a project on screen, so nobody can complete a checkout without first calling the API.

## Steps 1 to 6

### Step 1: project on a test link

- **Status:** Partly done.
- **Goes in:** the repository, Bun 1.5.0, PostgreSQL 19, a filled `.env`.
- **Comes out:** the app running locally or in containers.
- **How to test:** `bun install --frozen-lockfile`, `bun run build`, then `bun run dev`. Open `http://localhost:8080`. `curl http://localhost:3101/api/health` answers with `"ok":true`.
- **What is left:** the repository does not name a current test address. Choose one, or decide that local containers are enough.

### Step 2: database and login

- **Status:** Done.
- **Goes in:** `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and SMTP or Resend.
- **Comes out:** 15 tables, sign-up, sign-in, reset, organizations, roles and invitations.
- **How to test:** `bun run db:migrate` on an empty database, then `bun run test`. By hand: sign up, open the confirmation link, create an organization, reset the password, and invite a second person. Mailpit shows the emails at `http://localhost:8025`.
- **What is left:** nothing for one organization per person. A switcher for several is an open question.

### Step 3: main user path

- **Status:** Partly done.
- **Goes in:** at least one item in stock and one active project.
- **Comes out:** items checked out to a project, returned, and shown in the logs.
- **How to test:** `bun run test`, then `bun run visual`, which seeds data through the API. By hand: scan or type a code, check it out, find it in "Output logs", and return part of it.
- **What is left:** screens to create and edit items, restock them, and create and edit projects.

### Step 4: remaining features

- **Status:** Partly done.
- **Goes in:** step 3, and accounts for any optional service.
- **Comes out:** the rest of the features in the table above.
- **How to test:** `bun run test` and `bun run visual`. By hand: export a file and open it, print a label, and trigger an email alert that lands in Mailpit.
- **What is left:** screens for categories and vendors, a way to read bug reports, the setup wizard, and the project consumption export.

### Step 5: errors, security and speed

- **Status:** Partly done.
- **Goes in:** the finished features.
- **Comes out:** error and empty screens, server guards, rate limits, small first load, response time logs.
- **How to test:** `bun run typecheck`, `bun run typecheck:server`, `bun run lint`, `bun run test`, `bun run visual` and `bun audit --audit-level=high`. CI runs the same checks and a secret scan (`.github/workflows/ci.yml`).
- **What is left:**
  - The dashboard, logs, totals and exports stop at 1,000 rows without saying so. The server sends the full count in `X-Total-Count`, but the browser ignores it.
  - Cents in `unit_value`.
  - The coloured quantity badges in the logs were never checked in dark mode. Theme text colours are tested at 4.5 to 1 (`src/test/themeContrast.test.ts`).
  - A speed target. None is recorded.

### Step 6: launch and roll back

- **Status:** Partly done.
- **Goes in:** a server, a domain with HTTPS, secrets, a backup.
- **Comes out:** a running deployment.
- **How to test:** follow [DEPLOYMENT.md](../DEPLOYMENT.md), then check `/api/health`, sign in, and complete one checkout and return.
- **What is left:** a documented routine for backups and for rolling back.

To roll back today:

1. Before each upgrade, note the running commit and dump the database with the `pg_dump` command in [DEPLOYMENT.md](../DEPLOYMENT.md).
2. If the release fails and it added no migration, check out the noted commit and rebuild.
3. If it added a migration, stop the app, restore the dump, then check out the noted commit and rebuild. Changes made since the dump are lost.

These steps follow from the documented commands. Nobody has recorded a rehearsal.

## Open questions

- Which comes first: the missing screens, the setup wizard or the consumption export?
- Is there a test address, and who runs it?
- What response time and data size should the app handle?
- Who takes backups, how often, and where are they kept?
- Does a release need a version number? `package.json` says `0.1.0` and `SECURITY.md` says there are no release branches.
