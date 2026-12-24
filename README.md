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
Items, locations and projects, barcode and QR check-in and check-out, stock alerts and a full transaction log, with no paid tiers.

[Quick start](#quick-start-kiri) · [Features](#features) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Development](#local-development) · [Contributing](#contributing) · [Docs](docs/README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE) ![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white) ![Mantine](https://img.shields.io/badge/Mantine-9-339AF0) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169E1?logo=postgresql&logoColor=white) ![Status](https://img.shields.io/badge/Status-Active-green)

---

## What is iCTRL?

iCTRL (InventoryCTRL) is a fully self-hosted inventory management system. You run one Bun process and one PostgreSQL database on your own infrastructure. The app is built with React, TypeScript, Better Auth, Drizzle ORM and Mantine UI.

iCTRL is open source under the MIT licence. **Self-host it, change it, or use it as the stock system for your crews, warehouses or sites.**

## Why iCTRL is different

- **No paid tiers.** No licence limits the number of users or items, and there is no vendor account to create. Technical limits, such as 20 organisations per owner, are listed in the [product requirements](docs/planning/PRD.md#limits).
- **One process, one database.** A single Express 5 server serves the React single-page app and the JSON API over PostgreSQL. There are no serverless functions and no hosted backend in the request path.
- **Every stock change is logged.** Inputs, outputs, returns and adjustments all land in the transaction logs, so you can answer "who took it, for which project, and when".
- **Authorisation in one place.** Organisation scoping, role checks and the auth surface are enforced by shared guards, not by each handler. Tests cover allowed and refused requests.
- **Field-first.** Scan barcodes and QR codes from the browser camera or type the code in by hand.

## Features

### Inventory

- **Items, categories, vendors, locations and projects.** Locations have their own screen, and projects can have a custom label. Not every list can be edited on screen: see the [implementation plan](docs/planning/IMPLEMENTATION-PLAN.md) for what needs the API.
- **Transaction logs.** Input (restock), output (checkout to a project), return and adjustment entries, each with its project and category.
- **Dashboard.** Stock warnings, totals and the item table at a glance, in light or dark mode.
- **Excel export.** Download inventory and logs as spreadsheets.

### Scanning

- **Barcode and QR scanning** with `html5-qrcode`, plus manual code entry when the camera is not an option.
- **QR labels** generated in the app for items.

### Alerts

- **Stock alerts by email and SMS.** Email goes through SMTP or Resend. SMS goes through Twilio.
- **Per-event routing.** Pick which stock events send which alert under Configurations.

### Teams and organisations

- **Multi-organisation.** Each organisation has its own items, locations, projects and members.
- **Invitations.** Invite members by email and accept them in the app.
- **Four roles.** `master_admin`, `admin`, `user` and `read_only`. See [who can do what](docs/planning/BACKEND-SCHEMA.md#who-can-view-create-edit-and-delete).
- **Profile and password policy.** Users manage their own profile and password.

### Optional

- **AI assistant.** Configured per organisation by its master admin, using any OpenAI-compatible endpoint, model and key. It answers from a read-only snapshot of the inventory and cannot change anything.
- **Sentry error reporting.** Set up per organisation under Configurations.
- **In-app bug reports.** Users can send a report with a screenshot.
- **Public landing page.** A front page that presents iCTRL to signed-out visitors.

## Screenshots

| Dashboard | Dashboard, dark mode |
| --- | --- |
| ![Inventory dashboard: stock warnings, totals and the item table](docs/screenshots/dashboard-light.png) | ![The same dashboard in dark mode](docs/screenshots/dashboard-dark.png) |
| **Output logs** | **Locations** |
| ![Output logs: checkout transactions with their project and category](docs/screenshots/logs-output.png) | ![Locations list with three active locations](docs/screenshots/locations.png) |
| **Configurations** | **Landing page** |
| ![Configurations: outbound email and SMS alert settings](docs/screenshots/configurations.png) | ![Public landing page](docs/screenshots/landing.png) |

## Architecture

iCTRL is one deployable process. An Express 5 server on Bun serves the React and Mantine app and the JSON API, over PostgreSQL 19 with Drizzle ORM. Better Auth handles sign-in.

Read the [technical requirements](docs/planning/TRD.md) for the stack, the routes and the authorisation layer, and the [implementation plan](docs/planning/IMPLEMENTATION-PLAN.md) for what is built.

## Quick start (Kiri)

The easiest way to run iCTRL is with [Kiri](https://runkiri.com), a free container runtime for Mac, Windows and Linux. [Install Kiri](https://runkiri.com/download/), then:

Set `POSTGRES_USER`, `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` and a fresh `BETTER_AUTH_SECRET` in `.env` after copying `.env.example` and before the first start. Compose builds its own connection strings from these values and refuses to start without them. `.env.example` ships placeholders, so change them before the first start, not after.

```bash
git clone https://github.com/fortytwowill/iCTRL.git
cd iCTRL
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD, APP_DB_PASSWORD and a fresh BETTER_AUTH_SECRET in .env
kiri compose up -d --wait db
kiri compose run --rm --build migrate
kiri compose up -d --build
```

Open `http://localhost:3101`. Sign up, then open the confirmation link sent by mail (locally, in Mailpit at `http://localhost:8025`). The first sign-in opens a form to create your organisation (name and slug) before the dashboard.

For a server deployment, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Local development

You need Bun 1.5.0 or newer, PostgreSQL 19, and Node.js 24 or newer for `bun run test`.

```bash
bun install
cp .env.example .env
# set DATABASE_URL, MIGRATION_DATABASE_URL, a fresh BETTER_AUTH_SECRET and SMTP_URL in .env
bun run db:migrate
bun run dev
```

Web: <http://localhost:8080> · API: <http://localhost:3101>. Sign up and open the confirmation link sent by mail; the first sign-in opens the organisation form.

The full walkthrough is in [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md), and every command is in [AGENTS.md](AGENTS.md#commands).

## Documentation

- [docs/README.md](docs/README.md): index of all docs.
- [docs/GETTING_STARTED.md](docs/GETTING_STARTED.md): run iCTRL locally.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): deploy with Kiri or as a plain Bun process.
- [docs/planning/](docs/planning/README.md): requirements, architecture, screens, design, database and build status.
- [AGENTS.md](AGENTS.md): commands and rules for coding agents.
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
