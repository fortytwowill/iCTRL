# InventoryCTRL (iCTRL)

![React](https://img.shields.io/badge/React-19.3-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue)
![Vite](https://img.shields.io/badge/Vite-8.4-purple)
![License](https://img.shields.io/badge/License-MIT-green)
![Status](https://img.shields.io/badge/Status-Active-green)

iCTRL is a fully self-hosted, open-source inventory management system built with React, TypeScript, Better Auth, Drizzle ORM, and Mantine UI. It replaces proprietary SaaS dependencies with a transparent, unlimited-use architecture.

## Screenshots

| Dashboard | Dashboard, dark mode |
| --- | --- |
| ![Inventory dashboard: stock warnings, totals and the item table](docs/screenshots/dashboard-light.png) | ![The same dashboard in dark mode](docs/screenshots/dashboard-dark.png) |
| **Output logs** | **Locations** |
| ![Output logs: checkout transactions with their project and category](docs/screenshots/logs-output.png) | ![Locations list with three active locations](docs/screenshots/locations.png) |
| **Configurations** | **Landing page** |
| ![Configurations: outbound email and SMS alert settings](docs/screenshots/configurations.png) | ![Public landing page](docs/screenshots/landing.png) |

## Features

- **Unlimited Scale:** No restrictions on users, items, or organizations.
- **Self-Hosted:** Deploy on your own infrastructure with [Kiri](https://runkiri.com).
- **Modern Stack:** Powered by Better Auth for security and Drizzle ORM for type-safe database interactions.
- **Mantine UI:** A clean, responsive, and accessible user interface.
- **Advanced Workflows:** Barcode/QR scanning, project allocation, and detailed transaction logs.
- **AI Assistant:** Optional, configured per organisation by its master admin (any OpenAI-compatible endpoint, model and key). It answers questions from a read-only snapshot of the inventory and cannot change anything.
- **Stock Alerts:** Email and Twilio SMS alerts for stock events, chosen per event type under Configurations.

## Quick Start (Kiri)

The easiest way to run iCTRL is with [Kiri](https://runkiri.com), a free container runtime for Mac, Windows and Linux. [Install Kiri](https://runkiri.com/download/), then:

Set `POSTGRES_USER`, `POSTGRES_PASSWORD` and a fresh `BETTER_AUTH_SECRET` in `.env` after copying `.env.example` and before the first start (compose builds its own `DATABASE_URL` from the Postgres values and refuses to start without them; `.env.example` ships placeholders, so change them before the first start, not after).

```bash
git clone https://github.com/fortytwowill/iCTRL.git
cd iCTRL
cp .env.example .env
# set POSTGRES_USER, POSTGRES_PASSWORD and a fresh BETTER_AUTH_SECRET in .env
kiri compose up -d --wait db
kiri compose up -d
kiri compose exec app bun run db:migrate
```

Open `http://localhost:3101` in your browser. Sign up; the first sign-in opens a form to create your organisation (name and slug) before the dashboard.

## Local Development

### Prerequisites

- Bun 1.5.0+
- Node.js 24+ (for `bun run test` only)
- PostgreSQL 19

### Setup

1. **Install dependencies:**

   ```bash
   bun install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env`, update the `DATABASE_URL`, and set a fresh `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).

3. **Run database migrations:**

   ```bash
   bun run db:migrate
   ```

4. **Start the development server:**

   ```bash
   bun run dev
   ```

   Web: <http://localhost:8080> · API: <http://localhost:3101>. Sign up; the first sign-in opens a form to create your organisation before the dashboard.

## Project Structure

```text
iCTRL/
  src/                   # Frontend application (React + Mantine)
  server/                # Backend API (Express + Better Auth)
  server/db/             # Drizzle schema and database client
  server/drizzle/        # Committed database migrations
  docs/                  # Documentation
```

## License

MIT License. See [LICENSE](LICENSE) for details.
