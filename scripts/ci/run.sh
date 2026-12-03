#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

echo "=== iCTRL Pre-deploy Verification Harness ==="

FAIL=0
step() { echo; echo "=== $1 ==="; }
ok() { echo "PASS: $1"; }
bad() { echo "FAIL: $1"; FAIL=1; }

step "1. Dependency Check"
if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  bun install --frozen-lockfile && ok "install" || bad "install"
else
  ok "node_modules present"
fi

step "2. Lint"
bun run lint && ok "lint" || bad "lint"

step "3. Typecheck"
bun run typecheck && ok "typecheck" || bad "typecheck"

step "4. Unit Tests"
bun run test && ok "tests" || bad "tests"

step "5. Build"
bun run build && ok "build" || bad "build"

step "6. Database Push"
bun --bun drizzle-kit push && ok "drizzle push" || bad "drizzle push"

step "7. Server Smoke Test"
PORT=${PORT:-3001}
bun server/index.ts &
SRV_PID=$!
sleep 3
if curl -sf "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
  ok "server health"
else
  bad "server health"
fi
kill $SRV_PID 2>/dev/null || true

step "8. Frontend Artifact Check"
if [ -f "dist/index.html" ]; then
  ok "dist/index.html"
else
  bad "dist/index.html"
fi

echo
if [ $FAIL -eq 0 ]; then
  echo "ALL CHECKS PASSED"
  exit 0
else
  echo "FAILURES PRESENT"
  exit 1
fi