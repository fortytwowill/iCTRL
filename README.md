<!-- markdownlint-disable MD033 MD041 -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/ictrl-logo-dark.svg" />
    <img src=".github/assets/ictrl-logo.svg" alt="iCTRL" width="458" />
  </picture>
</p>
<!-- markdownlint-enable MD033 MD041 -->

# InventoryCTRL (iCTRL)

**The open-source, self-hosted inventory platform for teams that want their stock data on their own servers.**
Items, locations and projects, barcode and QR check-in and check-out, stock alerts and a full transaction log, with no user, item or organisation caps.

[Quick start](#quick-start-kiri) · [Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Development](#local-development) · [Contributing](#contributing) · [Docs](docs/README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE) ![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white) ![Mantine](https://img.shields.io/badge/Mantine-9-339AF0) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white) ![Status](https://img.shields.io/badge/Status-Active-green)

---

## What is iCTRL?

iCTRL (InventoryCTRL) is a fully self-hosted inventory management system. You run one Bun process and one PostgreSQL database on your own infrastructure. The app is built with React, TypeScript, Better Auth, Drizzle ORM and Mantine UI.

iCTRL is open source under the MIT licence. **Self-host it, change it, or use it as the stock system for your crews, warehouses or sites.**

## Why iCTRL is different

- **No caps.** There are no limits on users, items or organisations, and no vendor account to create.
- **One process, one database.** A single Express 5 server serves the React single-page app and the JSON API over PostgreSQL. There are no serverless functions and no hosted backend in the request path.
- **Every stock change is logged.** Inputs, outputs, returns and adjustments all land in the transaction logs, so you can answer "who took it, for which project, and when".
- **Authorisation in one place.** Organisation scoping, role checks and the auth surface are enforced by shared guards, not by each handler. Each guard has tests beside it.
- **Field-first.** Scan barcodes and QR codes from the browser camera or type the code in by hand.

## Features

### Inventory

- **Items, categories, vendors, locations and projects.** Manage each list in the app, with a custom label for projects.
- **Transaction logs.** Input (restock), output (checkout to a project), return and adjustment entries, each with its project and category.
- **Dashboard.** Stock warnings, totals and the item table at a glance, in light or dark mode.
- **Excel export.** Download inventory and logs as spreadsheets.

### Scanning

- **Barcode and QR scanning** with `html5-qrcode`, plus manual code entry when the camera is not an option.
- **QR labels** generated in the app for items and locations.

### Alerts

- **Stock alerts by email and SMS.** Email goes through SMTP or Resend. SMS goes through Twilio.
- **Per-event routing.** Pick which stock events send which alert under Configurations.

### Teams and organisations

- **Multi-organisation.** Each organisation has its own items, locations, projects and members.
- **Invitations.** Invite members by email and accept them in the app.
- **Four roles.** See [User roles](#user-roles).
- **Profile and password policy.** Users manage their own profile and password.

### Optional

- **AI assistant.** Configured per organisation by its master admin, using any OpenAI-compatible endpoint, model and key. It answers from a read-only snapshot of the inventory and cannot change anything.
- **Sentry error reporting.** Set up per organisation under Configurations.
- **In-app bug reports.** Users can send a report with a screenshot.
- **Public landing page.** A front page for the organisation.

## Screenshots

| Dashboard | Dashboard, dark mode |
| --- | --- |
| ![Inventory dashboard: stock warnings, totals and the item table](docs/screenshots/dashboard-light.png) | ![The same dashboard in dark mode](docs/screenshots/dashboard-dark.png) |
| **Output logs** | **Locations** |
| ![Output logs: checkout transactions with their project and category](docs/screenshots/logs-output.png) | ![Locations list with three active locations](docs/screenshots/locations.png) |
| **Configurations** | **Landing page** |
| ![Configurations: outbound email and SMS alert settings](docs/screenshots/configurations.png) | ![Public landing page](docs/screenshots/landing.png) |

## User roles

| Role | Manage entities | Scan and restock | View dashboard and logs | Manage users |
| --- | --- | --- | --- | --- |
| `master_admin` | ✅ | ✅ | ✅ | ✅ |
| `admin` | ✅ | ✅ | ✅ | ✅ |
| `user` | ✅ | ✅ | ✅ | ❌ |
| `read_only` | ❌ | ❌ | ✅ | ❌ |

- `master_admin` goes to the organisation creator automatically and cannot be reassigned.
- The server allows writes for every role except `read_only`. Invitation, user, settings and configuration routes add narrower admin or master-admin checks.

## Tech stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 with TypeScript, Vite 8, Mantine 9, TanStack Query, React Router 7, i18next |
| Backend | Express 5 on Bun, Better Auth 1.7 |
| Database | PostgreSQL 19 with Drizzle ORM |
| Email and SMS | Nodemailer over SMTP, Resend, Twilio |
| Tooling | Vitest, `bun test`, Playwright, ESLint, markdownlint |

## Architecture

iCTRL is one deployable process. The browser loads the SPA, which calls the API under `/api`. In production the same Express server serves the built `dist/` folder.

```text
browser ──► Express 5 (server/)
              ├── /api/auth/*     Better Auth + app auth routes
              ├── /api/*          inventory, categories, locations, vendors,
              │                   projects, settings, users, invitations, bug reports
              └── static dist/    the built SPA (production only)
                      │
                      └──► PostgreSQL via Drizzle ORM
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the router table, the authorisation layer and the data flow.

## Quick start (Kiri)

The easiest way to run iCTRL is with [Kiri](https://runkiri.com), a free container runtime for Mac, Windows and Linux. [Install Kiri](https://runkiri.com/download/), then:

Set `POSTGRES_USER`, `POSTGRES_PASSWORD` and a fresh `BETTER_AUTH_SECRET` in `.env` after copying `.env.example` and before the first start. Compose builds its own `DATABASE_URL` from the Postgres values and refuses to start without them. `.env.example` ships placeholders, so change them before the first start, not after.

```bash
git clone https://github.com/fortytwowill/iCTRL.git
cd iCTRL
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD and a fresh BETTER_AUTH_SECRET in .env,
# and delete the SMTP_URL line so mail goes to the bundled Mailpit
kiri compose up -d --wait db
kiri compose up -d
kiri compose exec app bun run db:migrate
```

Open `http://localhost:3101`. Sign up, then open the confirmation link sent by mail (locally, in Mailpit at `http://localhost:8025`). The first sign-in opens a form to create your organisation (name and slug) before the dashboard.

For a server deployment, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Local development

### Prerequisites

- **Bun 1.5.0+**
- **Node.js 24+** (for `bun run test` only)
- **PostgreSQL 19**

### Setup

1. **Install dependencies.**

   ```bash
   bun install
   ```

2. **Configure the environment.** Copy `.env.example` to `.env`, update `DATABASE_URL`, and set a fresh `BETTER_AUTH_SECRET`:

   ```bash
   openssl rand -base64 32
   ```

3. **Run the database migrations.**

   ```bash
   bun run db:migrate
   ```

4. **Start the development servers.**

   ```bash
   bun run dev
   ```

   Web: <http://localhost:8080> · API: <http://localhost:3101>. Sign up and open the confirmation link sent by mail; the first sign-in opens the organisation form.

Full walkthrough: [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md).

### Commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Vite web server and API server together |
| `bun run build` | Production build of the SPA into `dist/` |
| `bun run typecheck` | TypeScript build check across the app and server |
| `bun run lint` | ESLint over the repo |
| `bun run test` | Vitest suite (web and server) |
| `bun run test:bun` | `bun test` suite, run in parallel |
| `bun run db:generate` | Generate a Drizzle migration from schema changes |
| `bun run db:migrate` | Apply committed migrations |
| `bun run db:seed` | Seed development categories |
| `bun run docs:check` | Lint the Markdown docs and check their links |
| `bun run visual` | Playwright visual audit |

## Project structure

```text
iCTRL/
  src/                   # Frontend app (React + Mantine)
  server/                # Backend API (Express 5 + Better Auth)
  server/db/             # Drizzle schema and database client
  server/drizzle/        # Committed database migrations
  server/routes/         # Route handlers, one file per resource
  server/lib/            # Shared guards and helpers
  tests/                 # Playwright specs and visual checks
  scripts/               # Seed, doc-link check, visual audit and brand assets
  public/                # Static assets (favicons)
  docs/                  # Documentation
  compose.yaml           # Local stack: app, PostgreSQL and Mailpit
```

## Documentation

- [docs/README.md](docs/README.md): index of all docs.
- [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md): run iCTRL locally.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): deploy with Kiri or as a plain Bun process.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together.
- [docs/PRD.md](docs/PRD.md): product requirements and feature behaviour.
- [docs/reference/environment-variables.md](docs/reference/environment-variables.md): every variable iCTRL reads.

## Contributing

Contributions are welcome: issues, discussions and pull requests.

1. Fork the repo and create a feature branch.
2. Run `bun install` and follow [Local development](#local-development).
3. Keep changes type-safe and linted: `bun run typecheck`, `bun run lint`, and `bun run docs:check` for doc changes.
4. Add or update tests for the behaviour you change, then run `bun run test`.
5. Open a pull request that describes the change and the workflow it improves.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the full guide and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community standards.

## Security

Report vulnerabilities privately rather than in a public issue. See [SECURITY.md](SECURITY.md) for how to report and what is in scope.

## License

iCTRL is licensed under the **[MIT License](LICENSE)**.

Copyright © 2026 Will Gomes.

---

*Self-host it, extend it, or tell us where it does not match how your team works.*
