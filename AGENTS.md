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

See `replit.md` for product/architecture context. Demo credentials are seeded via `POST /api/auth/seed` in development (passwords come from `lib/demo-users.ts` / `artifacts/api-server/src/lib/demo-users.ts`).

### Node.js version (critical)

The API server is built with esbuild and **must run on Node 24** (see `.replit` `nodejs-24`). Cloud VMs often default to Node 22 via `/exec-daemon/node`, which causes runtime failures (`ERR_REQUIRE_CYCLE_MODULE` from `uuid`/`gaxios`).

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

Open `http://localhost:23539/`. Seed demo users once per fresh DB:

```bash
curl -X POST http://localhost:8080/api/auth/seed
```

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
