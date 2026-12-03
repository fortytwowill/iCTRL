# InventoryCTRL (iCTRL)

![React](https://img.shields.io/badge/React-19.3-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue)
![Vite](https://img.shields.io/badge/Vite-8.3-purple)
![License](https://img.shields.io/badge/License-MIT-green)
![Status](https://img.shields.io/badge/Status-Active-green)

InventoryCTRL is a fully self-hosted, open-source inventory management system built with React, TypeScript, Better Auth, Drizzle ORM, and Mantine UI. It replaces proprietary SaaS dependencies with a transparent, unlimited-use architecture.

## Features

- **Unlimited Scale:** No restrictions on users, items, or organizations.
- **Self-Hosted:** Deploy on your own infrastructure using Docker.
- **Modern Stack:** Powered by Better Auth for security and Drizzle ORM for type-safe database interactions.
- **Mantine UI:** A clean, responsive, and accessible user interface.
- **Advanced Workflows:** Barcode/QR scanning, project allocation, and detailed transaction logs.
- **AI Assistant:** Optional, configured per organisation by its master admin (any OpenAI-compatible endpoint, model and key). It answers questions from a read-only snapshot of the inventory and cannot change anything.
- **Stock Alerts:** Email and Twilio SMS alerts for stock events, chosen per event type under Configurations.

## Quick Start (Docker)

The easiest way to run iCTRL is using Docker Compose:

```bash
git clone https://github.com/fortytwowill/iCTRL.git
cd iCTRL
cp .env.example .env
docker compose up -d
```

Then set `POSTGRES_USER` and `POSTGRES_PASSWORD` in `.env` (compose builds its own `DATABASE_URL` from them and refuses to start without them).

Open `http://localhost:3101` in your browser.

## Local Development

### Prerequisites

- Bun 1.4.5+
- PostgreSQL 19

### Setup

1. **Install dependencies:**

   ```bash
   bun install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env` and update the `DATABASE_URL`.

3. **Run database migrations:**

   ```bash
   bun run db:migrate
   ```

4. **Start the development server:**

   ```bash
   bun run dev

   If the database is empty, apply migrations first: `docker compose exec app bun run db:migrate`.
   ```

   Web: <http://localhost:8080> · API: <http://localhost:3101> · Mailpit: <http://localhost:8025>

## Project Structure

```text
iCTRL/
  src/                   # Frontend application (React + Mantine)
  server/                # Backend API (Express + Better Auth)
  server/drizzle/        # Database schema and migrations
  docs/                  # Documentation
```

## License

MIT License. See [LICENSE](LICENSE) for details.
