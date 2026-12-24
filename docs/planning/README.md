# iCTRL planning documents

Checked against `02c4b84` on 2026-12-23.

These six documents say what iCTRL is, how it is built and what is left. They are written so that a person or an AI can work on the project without guessing. Each was checked against the source code.

| File | Answers |
| --- | --- |
| [PRD.md](PRD.md) | What does it do, for whom, and what is out of scope? |
| [TRD.md](TRD.md) | What is it built with, where does it run, and why? |
| [FLOW.md](FLOW.md) | Which screens exist, and what does each action do? |
| [DESIGN-BRIEF.md](DESIGN-BRIEF.md) | How does it look and behave? |
| [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md) | What is stored, and who can see or change it? |
| [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) | What is built, what is left, and how is it tested? |

## How this relates to the other docs

- Each topic has one home. The six files own theirs, and other documents link here instead of repeating them.
- How-to and reference pages stay separate: [GETTING_STARTED.md](../GETTING_STARTED.md), [DEPLOYMENT.md](../DEPLOYMENT.md), [environment-variables.md](../reference/environment-variables.md), [CONTRIBUTING.md](../../CONTRIBUTING.md) and [SECURITY.md](../../SECURITY.md).
- [AGENTS.md](../../AGENTS.md) holds the commands and the rules for coding agents.
- The former architecture and context pages were merged into [TRD.md](TRD.md), [BACKEND-SCHEMA.md](BACKEND-SCHEMA.md), [DESIGN-BRIEF.md](DESIGN-BRIEF.md) and [AGENTS.md](../../AGENTS.md).
- [MIGRATION_PLAN.md](../archive/MIGRATION_PLAN.md) is an archived record of the fork.

## Consistency check

### Where documents or code disagree

Only what is still unresolved. The planning documents describe what the code does.

| Says | But | Paths |
| --- | --- | --- |
| The landing page says items and vendors can be added "through the inventory screens" | Only locations have such a screen | `src/i18n/locales/areas/public.ts`, `src/App.tsx` |
| The privacy page says iCTRL sends nothing outside the network unless an integration is set up | Every page load requests fonts from Google | `src/i18n/locales/areas/public.ts`, `index.html` |
| The privacy page mentions scheduled reports, purchase orders, serial numbers and batch lots | None of them exists | `src/i18n/locales/areas/public.ts`, `server/db/schema.ts` |
| The remove-user dialog says the person's account is permanently deleted | Only the membership is removed | `src/i18n/locales/areas/ops.ts`, `server/routes/users.ts` |
| The organization form says the slug is used in the organization's address | No route uses it | `src/i18n/locales/areas/public.ts`, `src/App.tsx` |
| The API lets `admin` manage members | The screen allows only `master_admin` | `server/routes/users.ts`, `src/components/UserManagement.tsx` |
| The API lets `user` correct a log's project and time | The screen shows Edit only to administrators | `server/routes/inventory.ts`, `src/components/transactions/LogListPage.tsx` |
| The "Low Stock" total leaves out items at zero | The "Low" filter includes them | `src/pages/Dashboard.tsx` |
| The dashboard compares stock with the exact low level | The Excel export rounds the level up first | `src/types/inventory.ts`, `src/lib/exportExcel.ts` |
| The scanner has code for a custom project name in QR labels | Nothing calls it, and no project label is printed | `src/lib/qrParser.ts` |
| The environment page says it lists every variable | It leaves out `OTEL_SERVICE_NAME`, `VITE_API_URL`, `VITE_PUBLIC_APP_URL` and `VISUAL_AUDIT` | `docs/reference/environment-variables.md`, `server/lib/tracing.ts`, `src/lib/api.ts`, `src/lib/authUrls.ts`, `server/src/auth/index.ts` |
| The security policy accepts a risk in `elliptic` through a polyfill plugin | The plugin was removed | `SECURITY.md`, `vite.config.ts` |
| The security policy gives the `minimatch` pin as `^11.0.1` | It is `11.0.12` | `SECURITY.md`, `package.json` |
| The pre-deploy script checks `/health` | The route is `/api/health` | `scripts/ci/run.sh`, `server/index.ts` |
| The pull request template asks about Edge Function secrets | There are no edge functions | `.github/pull_request_template.md`, `server/index.ts` |
| Four components use Mantine colour variables | The library and `src/theme.ts` do not define them; [DESIGN-BRIEF.md](DESIGN-BRIEF.md) lists them | `src/pages/LandingPage.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Scanner.tsx`, `src/components/scanner/ScannedItemsList.tsx` |
| A migration comment points to `MIGRATION_PLAN.md` at the root | The file is now in `docs/archive/` | `server/drizzle/0005_petite_morph.sql` |
| The landing page footer names Capybara Corporation | The licence names Will Gomes | `src/i18n/locales/areas/public.ts`, `LICENSE` |

### What is missing to build without guessing

- Where the screens for items, projects, restocking, categories and vendors go, and what they show.
- File limits, duplicate handling and error rules for the setup wizard.
- The layout of the project consumption export.
- Whether values can have cents, and in which currency.
- How lists should behave past 1,000 rows.

### What is still open for the owner

- The order of the remaining work.
- Whether there is an official test or public address.
- The backup and rollback routine, and who runs it.
- The three design words, the reference apps and the contrast goal.
- Whether members can switch organizations, and what happens when a master admin leaves.
- How long data is kept, and who reads bug reports.

Each document ends with its full list of open questions.

## Maintenance rule

When the app changes, update the matching document in the same pull request. Then update the "Checked against" line of that file.
