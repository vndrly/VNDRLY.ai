# AGENTS.md

**Canonical repository:** `https://github.com/vndrly/Field-Operations-Manager`  
**Org contact:** `v@vndrly.ai` — do not use personal fork aliases in docs, remotes, or metadata.

## Cursor Cloud specific instructions

### Stack overview

VNDRLY Field Operations Manager is a **pnpm monorepo** (`artifacts/*` apps, `lib/*` shared packages). Primary dev surfaces:

| Service | Package | Port (local e2e) | Command |
|---------|---------|------------------|---------|
| PostgreSQL | — | from `DATABASE_URL` | Must be running before API/tests |
| API server | `@workspace/api-server` | **8080** | See below |
| Web app | `@workspace/vndrly` | **23539** | See below |

See `PRODUCT.md` for product/architecture context. Demo credentials are seeded via `POST /api/auth/seed` in development (passwords come from `lib/demo-users.ts` / `artifacts/api-server/src/lib/demo-users.ts`).

### Node.js version (critical)

The API server is built with esbuild and **must run on Node 24**. Cloud VMs often default to Node 22 via `/exec-daemon/node`, which causes runtime failures (`ERR_REQUIRE_CYCLE_MODULE` from `uuid`/`gaxios`).

Before starting the API (and for `pnpm test:api`), activate Node 24 and prepend it to `PATH`:

```bash
export NVM_DIR="$HOME/.nvm" && . "$NVM_DIR/nvm.sh" && nvm use 24
export PATH="$HOME/.nvm/versions/node/v24.15.0/bin:$PATH"
```

Verify with `node -v` (expect v24.x).

### Required environment variables

Minimum for API + web dev:

- `DATABASE_URL` — PostgreSQL connection string
- `SESSION_SECRET` — session signing secret
- `PORT` — per process (8080 API, 23539 web)
- `APP_BASE_URL` — canonical web app URL for emails, PDFs, and deep links (falls back to `http://localhost:23539`)
- `BASE_PATH` — web/commercial apps (use `/` for standalone dev)

- `AI_INTEGRATIONS_ANTHROPIC_API_KEY` and `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` — required at API import time

For web dev with Vite proxying `/api` to the API server:

- `VITE_API_PROXY_TARGET=http://localhost:8080`

### Starting services (two terminals / tmux sessions)

**API** (after Node 24 + env vars):

```bash
PORT=8080 NODE_ENV=development pnpm --filter @workspace/api-server run dev
```

**Web**:

```bash
PORT=23539 BASE_PATH=/ VITE_API_PROXY_TARGET=http://localhost:8080 pnpm --filter @workspace/vndrly run dev
```

Open `http://localhost:23539/`. For a **fresh DB**, run the full demo seed (below) — `POST /api/auth/seed` alone is not enough for tickets/metrics AskV needs.

### Full demo / prod-style seed (required for AskV numbers + Tracking data)

`pnpm dev:bootstrap` + `seed-permian-basin` alone leaves vendor #3 named "Baker Hughes" and **zero tickets**. The demo contract uses **Winchester = vendor id 3**, **Baker Hughes Field Svcs = id 2**, **Precision Drilling = id 1**, plus 13 lifecycle tickets from `demo-prod-seed-data.ts`.

One command (after Postgres + `pnpm dev:bootstrap`, with API running):

```bash
export ENABLE_DEMO_PROD_SEED=1   # required — mounts POST /api/demo/seed-prod-demo
PORT=8080 NODE_ENV=development pnpm --filter @workspace/api-server run dev

# separate terminal:
export DATABASE_URL=postgresql://vndrly:vndrly_dev@localhost:5432/vndrly_dev
bash scripts/dev-demo-seed.sh
```

The script runs `seed:permian-realdata`, renames demo vendors, inserts work-type + vendor_people stubs, calls `POST /api/demo/seed-prod-demo`, then `POST /api/auth/seed`. Passwords: `winchester2` for demo accounts (see `docs/canonical-credentials.md`).

Verify Winchester:

```bash
psql "$DATABASE_URL" -c "SELECT id, name FROM vendors WHERE id = 3;"
psql "$DATABASE_URL" -c "SELECT COUNT(*) FROM tickets WHERE vendor_id = 3;"
```

Use **`psql "$DATABASE_URL" -c "..."`** for SQL — do not paste SQL into bash directly.

### Database bootstrap

After pull/branch switch, sync deps + schema:

```bash
pnpm dev:bootstrap
```

(`scripts/dev-bootstrap.sh` — frozen install, Drizzle `push-force`, schema drift check.)

### Lint / test commands

| Task | Command |
|------|---------|
| i18n parity lint | `pnpm run lint:i18n` |
| Lib typecheck | `pnpm run typecheck:libs` |
| Full typecheck | `pnpm run typecheck` |
| Web unit tests | `pnpm --filter @workspace/vndrly run test` |
| API tests | `pnpm run test:api` (needs Node 24 + Postgres) |
| E2E | `pnpm run test:e2e` (auto-starts API + web; Playwright Chromium install: `pnpm --filter @workspace/e2e run test:install`) |

### Gotchas

- **`pnpm approve-builds` is interactive** — do not run it in Cloud Agents. Ignored native build scripts (`@sentry/cli`, etc.) are usually fine for web/API dev.
- **API `dev` rebuilds on every start** (`build` then `start`); allow ~30–60s cold start.
- **CORS**: browser requests from `http://localhost:23539` must be allowed in `artifacts/api-server/src/app.ts` `allowedOrigins` when hitting the API directly (not an issue when using the Vite `/api` proxy).
- **Health check path** is `/api/healthz`, not `/api/health`.
- Background workers start inside the API process (no separate worker service).
