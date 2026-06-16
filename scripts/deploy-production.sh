#!/usr/bin/env bash
# Production deploy for vndrly.ai (nginx + Node 24 API on Ubuntu).
#
# Run ON THE PRODUCTION HOST after git pull:
#   bash scripts/deploy-production.sh
#
# Prerequisites on the server:
#   - Node 24, pnpm, PostgreSQL reachable via DATABASE_URL
#   - Env: DATABASE_URL, SESSION_SECRET, APP_BASE_URL=https://vndrly.ai
#   - Env: SENDGRID_API_KEY, SENDGRID_FROM_EMAIL, GCS/ object-storage vars
#   - nginx serving artifacts/vndrly/dist/public and proxying /api → :8080
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

: "${DATABASE_URL:?Set DATABASE_URL}"
: "${SESSION_SECRET:?Set SESSION_SECRET}"
: "${APP_BASE_URL:?Set APP_BASE_URL (e.g. https://vndrly.ai)}"

echo "→ pnpm install (frozen)…"
pnpm install --frozen-lockfile

echo "→ schema sync…"
pnpm --filter @workspace/db run push-force

echo "→ build web…"
BASE_PATH=/ pnpm --filter @workspace/vndrly run build

echo "→ build API…"
pnpm --filter @workspace/api-server run build

echo "→ restart API (systemd unit: vndrly-api — adjust if your unit name differs)…"
if systemctl is-active --quiet vndrly-api 2>/dev/null; then
  sudo systemctl restart vndrly-api
elif systemctl is-active --quiet api-server 2>/dev/null; then
  sudo systemctl restart api-server
else
  echo "WARN: no vndrly-api/api-server systemd unit found — restart the API process manually."
fi

echo "→ reload nginx…"
if command -v nginx >/dev/null 2>&1; then
  sudo nginx -t && sudo systemctl reload nginx
fi

echo "✓ Deploy complete. Web static: artifacts/vndrly/dist/public"
echo "  Health: curl -s ${APP_BASE_URL}/api/healthz"
