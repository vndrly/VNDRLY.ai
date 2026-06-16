#!/usr/bin/env bash
# Full demo/prod-style seed for local dev (Cloud VM or laptop).
#
# Brings a fresh Postgres (after pnpm dev:bootstrap + permian-realdata)
# up to the same demo state the product team uses: Winchester vendor #3,
# Baker Hughes Field Svcs #2, Precision Drilling #1, 13 lifecycle tickets,
# demo logins via /api/auth/seed, and canonical winchester2 passwords.
#
# Prerequisites:
#   - PostgreSQL running, DATABASE_URL set
#   - Node 24 + pnpm deps (pnpm dev:bootstrap)
#   - API server running with ENABLE_DEMO_PROD_SEED=1 for step 4
#
# Usage:
#   bash scripts/dev-demo-seed.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

: "${DATABASE_URL:?Set DATABASE_URL}"

echo "→ permian-realdata (partners, vendors, sites, branding)…"
pnpm --filter @workspace/api-server run seed:permian-realdata

echo "→ demo org names + work types + vendor_people FK stubs…"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
UPDATE vendors SET name = 'Precision Drilling' WHERE id = 1;
UPDATE vendors SET name = 'Baker Hughes Field Svcs' WHERE id = 2;
UPDATE vendors SET name = 'Winchester' WHERE id = 3;

INSERT INTO work_types (id, name, category)
SELECT v.id, v.name, v.category
FROM (VALUES
  (4,  'Roustabout', 'Labor'),
  (5,  'Wireline', 'Services'),
  (6,  'Coiled Tubing', 'Services'),
  (9,  'Frac Crew', 'Services'),
  (11, 'Well Testing', 'Services'),
  (13, 'Snubbing', 'Services'),
  (19, 'Hot Work', 'Services'),
  (39, 'Catering', 'Services'),
  (41, 'Vacuum Truck', 'Services')
) AS v(id, name, category)
WHERE NOT EXISTS (SELECT 1 FROM work_types wt WHERE wt.id = v.id);
SELECT setval(pg_get_serial_sequence('work_types', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM work_types), 1), 41));

INSERT INTO vendor_people (id, vendor_id, vendor_role, roles, first_name, last_name, email)
SELECT v.id, v.vendor_id, 'field', ARRAY['field_employee']::text[], v.first_name, v.last_name, v.email
FROM (VALUES
  (3,  2, 'Demo', 'Employee 3', 'demo.fe3@winchester.example.com'),
  (4,  3, 'Joe', 'Boggs', 'joe.boggs@winchester.com'),
  (5,  3, 'Matt', 'Demo', 'matt@elerick.com'),
  (11, 2, 'Daniel', 'Ortiz', 'daniel@demo.example.com'),
  (12, 2, 'Crew', 'Member 12', 'crew12@baker.example.com')
) AS v(id, vendor_id, first_name, last_name, email)
WHERE NOT EXISTS (SELECT 1 FROM vendor_people vp WHERE vp.id = v.id);
SELECT setval(pg_get_serial_sequence('vendor_people', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM vendor_people), 1), 12));
SQL

API="${VITE_API_PROXY_TARGET:-http://localhost:8080}"
TOKEN="vndrly-demo-2026-04-30-prod-seed-once-9F2X"

echo "→ POST /api/demo/seed-prod-demo (needs API with ENABLE_DEMO_PROD_SEED=1)…"
if ! curl -sf "$API/api/healthz" >/dev/null; then
  echo "ERROR: API not reachable at $API — start it with ENABLE_DEMO_PROD_SEED=1" >&2
  exit 1
fi
curl -sf -X POST "$API/api/demo/seed-prod-demo?token=$TOKEN" | tee /tmp/vndrly-demo-seed.json
echo

echo "→ POST /api/auth/seed (demo logins + memberships)…"
curl -sf -X POST "$API/api/auth/seed" | tee /tmp/vndrly-auth-seed.json
echo

echo "→ mach membership → Mach Natural Resources partner row…"
MACH_PARTNER_ID="$(psql "$DATABASE_URL" -t -A -c "SELECT id FROM partners WHERE lower(name) LIKE '%mach natural%' LIMIT 1")"
if [[ -n "$MACH_PARTNER_ID" ]]; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "
    UPDATE user_org_memberships m SET partner_id = $MACH_PARTNER_ID, vendor_id = NULL, org_type = 'partner'
    FROM users u WHERE u.id = m.user_id AND lower(u.username) = 'mach' AND m.org_type = 'partner';
  "
fi

echo "→ verify Winchester…"
psql "$DATABASE_URL" -c "SELECT id, name FROM vendors WHERE id = 3;"
psql "$DATABASE_URL" -c "SELECT COUNT(*) AS total_tickets FROM tickets;"
psql "$DATABASE_URL" -c "SELECT COUNT(*) AS winchester_tickets FROM tickets WHERE vendor_id = 3;"

echo "Done. Demo logins: admin/winchester2, winchester/winchester2, exxon/winchester2 (see docs/canonical-credentials.md)."
