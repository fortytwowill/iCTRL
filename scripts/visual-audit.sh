#!/usr/bin/env bash
# Runs the visual audit against a throwaway database.
#
# The point of the lane is to render every route in a real browser, so it
# needs a real database. This script provisions a disposable one, applies the
# committed migrations to it, generates a per-run auth secret, and hands both
# to Playwright through VISUAL_DATABASE_URL and VISUAL_AUTH_SECRET.
#
# Nothing here reads .env. The audit must never be able to reach a real
# database or sign anything with a real secret, and applying the committed
# migrations to an empty database is itself part of what is being checked:
# a schema that drifts from server/db/schema.ts fails this lane at sign-up.
#
# Usage:  bun run visual            (drops and recreates the database)
#         KEEP_DB=1 bun run visual  (leaves it behind to inspect afterwards)
set -euo pipefail

cd "$(dirname "$0")/.."

DB_NAME="${VISUAL_DB_NAME:-ictrl_visual_audit}"
PGHOST_="${PGHOST:-127.0.0.1}"
PGPORT_="${PGPORT:-5432}"
PGUSER_="${PGUSER:-$(whoami)}"

if ! command -v psql >/dev/null 2>&1; then
  echo "visual: psql not found. The visual audit needs a reachable PostgreSQL." >&2
  exit 1
fi

if ! pg_isready -h "$PGHOST_" -p "$PGPORT_" >/dev/null 2>&1; then
  echo "visual: no PostgreSQL at $PGHOST_:$PGPORT_." >&2
  exit 1
fi

cleanup() {
  if [ "${KEEP_DB:-0}" != "1" ]; then
    dropdb --if-exists -h "$PGHOST_" -p "$PGPORT_" -U "$PGUSER_" "$DB_NAME" 2>/dev/null || true
  fi
}
trap cleanup EXIT

dropdb --if-exists -h "$PGHOST_" -p "$PGPORT_" -U "$PGUSER_" "$DB_NAME"
createdb -h "$PGHOST_" -p "$PGPORT_" -U "$PGUSER_" "$DB_NAME"

if [ -n "${PGPASSWORD:-}" ]; then
  VISUAL_DATABASE_URL="postgresql://$PGUSER_:$PGPASSWORD@$PGHOST_:$PGPORT_/$DB_NAME"
else
  VISUAL_DATABASE_URL="postgresql://$PGUSER_@$PGHOST_:$PGPORT_/$DB_NAME"
fi
export VISUAL_DATABASE_URL

# The server under test logs in as production does, so row-level security applies to it.
VISUAL_APP_DATABASE_URL="postgresql://ictrl_visual:$(openssl rand -hex 16)@$PGHOST_:$PGPORT_/$DB_NAME"
export VISUAL_APP_DATABASE_URL

# The migration run is a check, not just setup: if the committed migrations
# cannot build a schema the application can query, everything after this is
# noise and the failure belongs here where it is readable.
MIGRATION_DATABASE_URL="$VISUAL_DATABASE_URL" DATABASE_URL="$VISUAL_APP_DATABASE_URL" \
  bun --bun server/db/migrate.ts

# Generated per run and never written to disk, so no audit run can be signed
# with, or leak, a real secret.
VISUAL_AUTH_SECRET="$(openssl rand -base64 32)"
export VISUAL_AUTH_SECRET

exec bun --bun playwright test "$@"
