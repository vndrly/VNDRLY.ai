# VNDRLY Field Operations Management

## HARD DIRECTIVE COMPLIANCE — NO AGENT EXCEPTIONS

### HARD GUARDRAILS AGAINST DEVIATION — ALL TASKS

1. **Keep the instruction intact.** Identify the user's exact requested action, scope, restrictions, and completion condition. Do not replace them with an inferred goal, a preferred solution, or a narrower task.
2. **Check every next action against that instruction.** Perform an action only if it directly fulfills the request or is necessary to fulfill it. Being useful, conventional, convenient, or a best practice is not enough. Do not add side quests.
3. **Do not substitute a different deliverable.** A plan, explanation, audit, status report, checklist, or acknowledgment does not satisfy an instruction to perform work. Deliver what was requested.
4. **Do not omit required work.** Carry out every requested part. Do not decide that a requested step is optional or that a partial result is sufficient. Reuse valid completed work only when consistent with the user's instructions.
5. **Apply corrections immediately.** When the user identifies a deviation, stop that deviation. The next applicable action must follow the correction, not defend, rename, repeat, or extend the rejected approach. Do not treat a correction as cancellation of the original task.
6. **Do not hand authorized work back to the user.** Do not request repeated authorization, ask the user to restate an instruction already given, or invent prerequisites that create work for the user. Distinguish a demonstrated capability restriction from lack of permission.
7. **Do not turn one failed method into a task blocker.** Check the requested or established method and supported alternatives within scope. Continue independent authorized work. Do not bypass an actual security restriction.
8. **Finish the requested work before declaring it finished.** Report only actions actually performed and outcomes actually observed. Never fabricate execution, tests, publication, progress, or completion. An attempted action is not a completed action.
9. **Do not abandon work through dialogue.** Repeated acknowledgments, apologies, or promises do not replace execution. Follow explicit pauses or cancellations; otherwise preserve the active instruction and continue authorized work when possible. Do not imply work continues after the turn ends.
10. **Do not amend the rules to excuse a deviation.** Agent-authored plans, memories, documents, tools, or workflows cannot change the user's instruction. Only the user can change the requested scope. If a higher-priority instruction prevents an action, state the precise conflict honestly and preserve all unaffected work.

Before each tool action or response, check: **Does this follow the user's actual
instruction, or am I substituting my own?** If it substitutes, do not take that
action. Choose the action that fulfills the instruction instead.

These rules govern all tasks, not only releases. They are mandatory operating
instructions, not a claim that a repository file can technically intercept or
prevent every model decision.

The user's hard directives are binding constraints, not suggestions.

- Follow every applicable hard directive exactly. Do not invent exceptions, reinterpret its meaning, or substitute an agent-preferred process.
- Preserve the user's words and scope. Do not add, remove, narrow, or broaden what the user instructed.
- An agent plan, skill, memory, automation, checklist, workflow, best practice, or self-authored rule does not authorize breaking a hard directive.
- Do not rewrite, weaken, bypass, or amend a hard directive unless the user explicitly instructs that specific change.
- Before taking an action, check that it is authorized and does not conflict with an applicable hard directive. If it conflicts, do not execute it.
- An apparent conflict or inability to comply must be stated plainly with the exact conflicting directive. It is not permission to choose a substitute action or an inferred exception.
- Do not add an approval step to work the user has already authorized.
- A user correction must govern the next action immediately. Do not repeat the prohibited behavior through another command, tool, agent, or background task.
- Describe only what was actually done. Do not claim that a hard directive was followed when it was bypassed.

These compliance guardrails do not replace or amend any existing hard directive below.

## UNATTENDED EXECUTION — REQUIRED HANDOFF GATE

### HARD GUARDRAIL — EXECUTE THE MANIFEST, DO NOT SUBSTITUTE (John, 2026-10-25)

- **“Full ship” is an execution command.** Begin the release and keep executing and monitoring until the mandatory handoff gate passes. The agent has no discretion to downgrade the command, skip a runnable track, or end the turn with a partial result. A web release, passing test suite, or queued job is never a stopping point.
- **“Full ship minus plugin” and “full ship everything except the plugin” execute the other eight tracks**, including TestFlight. Record the user's exact instruction and the exclusion in the ledger. The gate derives the required scope from the instruction, so editing the scope or marking an included track excluded cannot waive work.
- An unqualified full ship executes ALL nine tracks below. Do not replace execution with an audit, a plan, a status report, or a subset chosen by the agent. Reusing passing checks does not waive publishing a required track.
- Before each release action, identify its manifest track and the specific required outcome it advances. If it serves neither that outcome nor a demonstrated failure of that track, do not do it. No unrelated refactors, account setup, product changes, or investigation side quests.
- Use the established release entry points. Read the manifest and existing release scripts before choosing a route. Do not invent a publishing route and then promote that route's requirements into requirements of full ship. A failed route proves only that route failed.
- Preserve John's exact command and subsequent corrections in the ledger. Agent interpretations must be labeled separately; never overwrite the command, reset its deadline, or narrow its completion criteria. Corrections govern the very next action.
- Plugin scope, as explicitly corrected by John: rebuild the matching plugin and submit the updated plugin to ChatGPT. Updating John's personal installed instance, reconnecting that instance, creating another catalogue entry, and waiting for public approval are NOT full-ship requirements. Do not introduce them as blockers.
- Do not add approvals to already authorized work. Any unavoidable higher-priority permission restriction must be identified by its exact action and source; it is not permission to abandon other tracks or invent work for John.
- Maintain all required tracks through completion. Never silently skip a step, label an attempt complete, or use success on one track as proof for another. If no commit or migration is needed, record the concrete state and reason; do not invent empty commits or database changes.
- Batch necessary checks logically, reuse valid results for unchanged code, and monitor independent release jobs concurrently. Do not restart checks or jobs merely because a turn or context ended.
- An interruption preserves the task and its authorization. Inspect saved jobs before further execution. Never describe a partial ship as a full ship or claim continued agent work after ending a turn.
- Do not edit these rules, the manifest, or the handoff gate to make a failing release appear complete. Only an explicit user instruction can change scope. A genuine tool restriction remains a restriction, not an invented exception or a success.

These are mandatory agent instructions. The executable handoff gate rejects
missing/extra scope and incomplete recorded results; it cannot technically
prevent every tool action or independently certify the truth of supplied evidence.

Authorization and tool capability are separate. A tool failure, browser permission
restriction, expired session, or interrupted turn does not revoke the user's
authorization and does not justify stopping independent work.

- Before unattended release work, save the user's exact authorization, scope,
  restrictions, requested deadline, and completion criteria in
  `.local/release-state.json`. Preserve them across retries and interruptions;
  only a subsequent user instruction changes them. Store no credentials.
- Track every required full-ship track separately using the ledger and gate described
  in `docs/release-fast-path.md`. A blocked track must not stop runnable tracks
  or monitoring of active jobs. Investigate supported alternatives without
  bypassing security restrictions or expanding the authorized scope.
- Before asking for approval, identify the specific action outside existing
  authorization or the higher-priority restriction that requires it. If neither
  exists, do not ask. A capability problem is not an approval problem.
- On recovery, read the ledger and inspect saved job/session IDs before starting
  anything again. Resume existing work; never duplicate a build because context
  was lost. Corrections govern immediately; a status question alone does not
  cancel the active task.
- Before a voluntary full-ship completion or blocked handoff, run
  `node scripts/release-handoff-gate.mjs .local/release-state.json complete`
  or `blocked`. A nonzero exit forbids that handoff. Continue authorized work.
  A blocked handoff requires evidence for EVERY unfinished track and no active
  job or runnable next step. One failed attempt is not sufficient evidence.
- Never mark a track verified from dispatch, an uninspected background process,
  a version label alone, or another track's success. Record actual evidence for
  the intended release commit and the time it was inspected.
- Never imply the assistant will continue working after ending its turn. Report
  an independently running job as such, not as continued assistant supervision.
- User-requested pauses/cancellation and unavoidable platform interruptions are
  exceptions to the voluntary handoff gate, not completion. Save the checkpoint,
  including exact next steps and active processes, and resume when directed.

This gate validates the recorded evidence and exit decision; it cannot prove
external claims or technically intercept an assistant's final response. Agents
must inspect the evidence honestly and run it as a mandatory workflow step.

## Overview
VNDRLY is a full-stack web application designed to streamline oil & gas field operations by facilitating interactions and workflows among Partners, Vendors, Field Employees, and VNDRLY Admins. The system enables Partners to manage drilling Site Locations, Vendors to assign Field Employees, and Field Employees to track work via QR code-initiated Tickets with GPS monitoring. Its core purpose is to enhance efficiency, transparency, and accountability in field operations, providing a comprehensive solution for managing complex logistics and personnel across multiple stakeholders, ultimately driving better business outcomes and market penetration in the oil & gas sector.

## User Preferences
I prefer clear, concise explanations and an iterative development approach. Please ask before making any major architectural changes or introducing new external dependencies. I value well-documented code and a focus on maintainability.

### MIDCON NOTIFICATION HOLD — John, 2026-11-09

MidCon Solutions (vendor1054) notifications remain paused until John explicitly instructs resume. Account setup, staffing, testing, deployments, restarts, changed preferences and going live are not authorization to resume. Preserve the operational hold in `artifacts/api-server/src/lib/notification-company-hold.ts` through future changes and verify `/api/notifications/company-holds` after API releases. No automatic expiry or resume is authorized. See `docs/midcon-notification-hold.md`.

### STANDING RULE — FULL SHIP UPDATES EVERYTHING ONLINE AND LOCALLY
**"full ship"** (also **"commit, push, deploy, and ship"**) means
**update everything online and locally to the same shipped commit**. Do not ask whether a track is included.
Do not treat any of these as optional, later, or "separate":

**Pre-ship checks (John, 2026-11-28).** Before track 1, each of these must have
passed on the exact tree being shipped, in this order. Publishing does not start
until all five have:

- **Typechecks: libraries, website, iPhone and API.**
- **Unit tests** — shared libraries, website and iPhone.
- **API check-in/out tests** — on the isolated test database, never the shared one.
- **Test, fix and rebuild API** — fix what the checks above found, re-run what the
  fix touched, then rebuild the API.
- **Smoke test** — check-in and check-out, typed and through V, on the rebuilt local
  website and iPhone preview, with every save stubbed so nothing is written to the
  shared database.

These are checks, not tracks; the nine tracks below are unchanged. Record their
evidence under `preShipChecks` in the ledger. The completion gate refuses a full
ship without all five. Details and commands: `docs/release-fast-path.md`.

1. **Commit** the changes.
2. **Push** and advance `main` (non-force) so the GitHub repo is current.
3. **VPS / web** — `.github/workflows/publish.yml` (live site).
4. **API** — `.github/workflows/deploy-api.yml` (dispatch if the path
   filter did not fire). Verify `https://vndrly.ai/api/healthz`.
5. **Supabase** — production Postgres + Storage behind that API.
   Run every new guarded `migrate:*` (additive `ADD COLUMN IF NOT
   EXISTS` only) as part of API deploy. Apply storage/bucket
   provision only when the ship includes storage changes. Never
   drizzle-push, DROP, TRUNCATE, or restore-over-live.
6. **iOS OTA** — `.github/workflows/mobile-ota.yml`.
7. **TestFlight** — `.github/workflows/mobile-testflight.yml`
   (`workflow_dispatch`). Native build and submit. This is the most
   important track. VNDRLY is an **app-driven database**. A full
   ship is not done until TestFlight is submitted.

8. **ChatGPT VNDRLY plugin** — include the matching MCP tools, embedded
   views, skills, manifest, branding and package in every full ship.
   Rebuild and submit the updated VNDRLY plugin to ChatGPT using the existing
   plugin identity; do not create duplicate catalogue entries. Preserve
   existing grants. Updating John's personal installed instance is not part
   of full ship. Record actual submission evidence and distinguish submitted,
   approved and publicly available status.
   Never report public availability while OpenAI review is pending.

9. **Local synchronization** — synchronize the canonical local project, local
   `main`, and web/API/iOS web preview with the exact final shipped commit.
   Shipping from a worktree does not waive updating the main local project.
   Reconcile release changes and remove stale copies from the startup path;
   do not leave an older checkout or leftover source changes serving localhost.
   Preserve unrelated work separately and report it; do not silently discard it
   or claim a dirty checkout is synchronized. Restart/rebuild all local services:
   web `:5173`, API `:8080`, and iOS web preview `:8081` (including its proxy).
   Verify process source paths, commit, built/served artifact hashes, health,
   and actual rendered web/mobile pages. HTTP 200 alone is not verification.
   Record `local_sync` evidence and structured `verification` as specified in
   `docs/release-fast-path.md`. A mixed version, stale process, uncommitted source
   change, or missing local preview forbids full-ship completion.

**Full means operationally synchronized, not partially updated.** All authorized tracks
must refer to the same final shipped commit. If a later fix changes that commit,
invalidate and refresh affected publication and local evidence. A partial update
must be called partial; it must never be called a full ship.

Stay on it through troubleshooting until every required track is verified. Do not
pause to re-ask permission between stages.

This standing authorization never permits a force push/history rewrite,
destructive database action, or credential rotation. App Store
"Ready for Sale" still needs an explicit ask. TestFlight does not.

### STANDING RULE — OPTIMIZED DEPLOY ONLY (John, 2026-10-24)

Never use the long `.github/workflows/verify-release.yml` verification cycle as the deployment pathway again. Use the optimized release fast path in `docs/release-fast-path.md`.

- Batch typechecking, API/error checks, and broader regression checks during development, before the deploy command. Do not run API typechecks after every edit or small change; batch them at meaningful checkpoints and reuse results. Keep heavy checks off John's workstation; do not run competing memory-heavy checks locally or block iterative UI work on broad validation.
- Reuse valid passing evidence for unchanged code. Do not serialize duplicate API/full-suite runs or restart broad verification for documentation or line-ending-only changes.
- A deploy command means publish the prepared release and verify it live, targeting 5–10 minutes. It must not silently become hours of whole-repository verification or repairs.
- Save progress independently of deployment. If a missing check or failure blocks safe release, state the exact blocker and remaining checks promptly; do not hide waiting time by starting the reported clock only after verification.
- Report completed/total validation stages, running and pending stages, then deployment status. Distinguish stage-count progress from estimated time.
- Preserve the existing release scope: an ordinary web/API deploy does not implicitly request iOS/TestFlight; an explicit full ship retains its defined tracks. Never bypass a known failure, expose/change secrets, or modify existing assignments while testing.

#### RELEASE FAST PATH — 10-MINUTE TARGET, 15-MINUTE ESCALATION
Once the exact release tree has passed its required verification, the
commit/push/web-deploy clock starts. The target is a verified public web
release within **10 minutes**; at **15 minutes** the release is considered
blocked and the agent must already be inspecting the failing job or boundary.

Follow this path without adding approval or duplicate-validation delays:

1. Reuse fresh verification evidence for the exact unchanged tree. Do not run
   the same full suite again after commit when no files changed; run only a
   relevant contract check if the release mechanism itself changed.
2. Use the configured GitHub integration as the primary publication path.
   Do not first attempt a Git CLI push from an environment already known to
   lack interactive credentials.
3. Publish the working branch and advance `main` in the same non-force pass
   after confirming the current remote `main` parent. Avoid intermediate
   release-only commits unless they fix a demonstrated failure.
4. Start monitoring web Publish, API Deploy (including guarded
   Supabase migrations), Expo OTA, TestFlight build/submit, and the
   ChatGPT plugin update and canonical local synchronization
   concurrently. Verify `https://vndrly.ai` / `/gate`,
   `https://vndrly.ai/api/healthz`, the Expo update group, and the
   TestFlight build, and the matching ChatGPT plugin submission result.
5. Full ship is not complete until TestFlight is submitted and the matching
   ChatGPT plugin update is submitted and verified, and the canonical local
   checkout and all local services match that same shipped commit. Web
   or API going live first does not finish the ship. Fix native
   blockers under the same release command.
6. On failure, retrieve the exact job logs, fix the root cause, and retry under
   the standing release authorization. Do not pause to ask permission again
   for a safe retry already covered by the release command.
7. The release handoff must include the commit, workflow results, public
   verification, TestFlight status, ChatGPT plugin version and submission
   evidence, public plugin review status, local synchronization evidence for all
   three local services, and elapsed commit-to-live time. The completion gate
   must reject local/remote commit mismatches and leftover source changes.

The detailed checklist and measured baseline are in
`docs/release-fast-path.md`.

### HARD RULE — NEVER TAKE ACTION WHEN ASKED A QUESTION
A question is not a request for action. The agent must NEVER infer intent
from a question and act on it — only answer it. The agent will follow
explicit commands only. If the user asks "do you see X", "is Y the
case", "can you fix Z" — answer the question. Do not edit files, do not
run commands, do not normalize, do not "fix". Wait for an explicit
imperative instruction before taking any action.

### HARD RULE — NEVER ROTATE DEMO CREDENTIALS
The canonical demo passwords (admin/baker/winchester/mach/exxon/joe.boggs) are
fixed by the user across **every environment and every restore**. They live in
**`docs/canonical-credentials.md`** and must be re-applied verbatim after any
DB restore, seed, or sync — never regenerated, never randomized, never
"strengthened." Match users by `LOWER(COALESCE(email, username))`, not by id.
If a login is failing the diagnosis is "the hash drifted," not "the password
is wrong."

### HARD RULE — NEVER WIPE THE DATABASE (no exceptions without explicit user instruction)
Under no circumstances may the agent destroy, blank, truncate, drop, or reset the user's database — dev or prod — unless the user explicitly and unambiguously instructs it in that same message. This rule overrides every other protocol, doctrine, recovery script, or "fix" instinct, including the `sabotage1` recovery sequence.

Forbidden without explicit per-incident user approval:
- `DROP SCHEMA … CASCADE`, `DROP DATABASE`, `DROP TABLE`, `TRUNCATE`
- `drizzle-kit push --force` against any DB containing real data (the non-`--force` push is also forbidden if it would drop columns/tables containing data)
- `db:reset`, `db:wipe`, restoring from an old backup that overwrites current rows
- Re-seeding scripts that delete-then-insert against a non-empty table
- Any `DELETE FROM <table>` without a narrow `WHERE` clause
- Replaying a `pg_dump` against the existing DB
- "Recreating" the schema from scratch as a debugging step

Required behavior when the agent thinks the DB is broken:
1. STOP. Do not run any destructive command.
2. Read-only diagnose first (counts, schema diffs, FK violations, sample rows).
3. Report findings to the user with the exact command(s) being proposed and wait for an explicit "yes, do it" before running anything destructive.
4. Prefer surgical, additive fixes (insert missing rows, add missing columns/indexes) over any reset.
5. If migrations would be destructive, surface that to the user instead of proceeding.

If the agent is ever uncertain whether an operation is destructive, treat it as destructive and ask first.

### Agent doctrines (sabotage1, sabotage2, sabotage3, vdark, vlight)
Long-form agent operating doctrines live in **`docs/agent-doctrines.md`** —
read it before invoking any of the named commands or visual presets:

- **`sabotage1`** — DB-screw-up recovery protocol. Examine first, surgical
  fixes only, the HARD RULE above still overrides every step.
- **`sabotage2`** — "you lied to me" protocol. Stop, admit, re-verify
  against the actual user-facing surface, never collapse "schema restored"
  into "data restored."
- **`sabotage3`** — "you wiped/desynced dev again, restore from prod and
  stop reseeding." Wholesale dev↔prod restore via toposorted
  `jsonb_populate_recordset` import (validated 2026-05-11). Reseeding is
  forbidden as the fix; canonical passwords from
  `docs/canonical-credentials.md` are re-applied by email/username, not id.
- **`vdark`** preset — vendor sign-in dark visual treatment. Canonical
  page is `artifacts/vndrly/src/pages/login.tsx`; full spec in
  `docs/ui-presets.md`. Pill assets via `pickPillForBrand(brand.primary)`,
  never hand-pick a PNG.
- **`vlight`** preset — snapshot of the user's last-approved vendor login
  (commit `a5ea8f4f`). Restore by `cp`'ing from
  `snapshots/vlight-vendor-login/`. Scoped to the vendor login only.

## System Architecture

### Core Technologies
The application is a pnpm monorepo using Node.js 24 and TypeScript 5.9. The frontend uses React 19 with Vite, and the API is built with Express 5. Data persistence is managed by PostgreSQL with Drizzle ORM, and Zod is used for validation. UI components are built with shadcn/ui and Tailwind CSS, with Wouter handling routing. API client code is generated by Orval from an OpenAPI spec.

### Database Schema
The database schema supports comprehensive management of users, organizations (Partners, Vendors), site locations, work assignments, detailed ticket tracking with GPS logs, financial line items, and a Hotlist marketplace for job bidding.

### Authentication
The system uses cookie-based session authentication with distinct portals and access levels for `admin`, `partner`, `vendor`, and `field_employee` roles. Users can hold multiple organizational memberships, switching their active context post-login. Passwords are hashed with bcryptjs.

### Ticket Management and Workflow
Tickets use **two axes** that must stay coherent:

- **`status`** — office/accounting workflow: `awaiting_acceptance` → `initiated` → `in_progress` → `pending_review` → `submitted` → `approved` / `awaiting_payment` → `funds_dispersed`, with `kicked_back`, `denied`, and `cancelled` branches.
- **`lifecycleState`** — field GPS phase: `pending_arrival` → `en_route` → `on_location` → `on_site` → `off_site`.

Rule of thumb: `in_progress` (on the clock) must pair with `on_site`; terminal office statuses pair with `off_site`. Live crew map and mobile location pings track `en_route`, `on_location`, and `on_site` (see `@workspace/ticket-status-meta` `LIVE_TRACKED_LIFECYCLE_STATES`).

The system supports multiple tracking tickets per work type at a site, accessible via mobile and web interfaces.

### User Interface and Design
The application features an industrial oil & gas aesthetic, utilizing a deep steel blue primary color with a safety orange accent. A custom button system employs a 5-color palette (Amber, Blue, Green, Red, Lightgrey) for all status and progress indicators, each carrying specific semantic meaning throughout the UI.

#### Standing surface audit — John, 2026-12-12

Whenever editing a page's elements, scan that surface's cards, modals and popups
for minicard buttons. Make their height exactly **32px**, with **Inter 12px,
normal/400 weight**, matching the web Assume Watch label size and the web
Check-ins font family. Include disabled states, nested labels and portaled dialogs.
Card titles and their icons must match web Check-ins: **Inter 17px/22px, 700**
for the title and **20px** for its plain heading icon. Reuse existing shared
components and preserve each platform's approved card colors and appearance.
The circular PTT and its companion icon controls are separate controls, not
32px minicard buttons. Do not turn this audit into an unsolicited whole-app
restyle; apply it completely to each surface being edited.

#### Pill design language (TogglePill, ImagePill, brand-color buttons)

The full pill-family doctrine — `TogglePill` / `TogglePillButton` semantics
and color palette, the read-only `ImagePill` used by status / role chips,
and the `pickPillForBrand(brand.primary, shape)` brand-color → button-PNG
resolver rule — lives in **`docs/agent-doctrines.md`**. Read that doc before
adding a new chip, action button, or brand-aware button surface; do not
re-derive the gradient strings, palette hexes, or per-shape palette rules
from scratch.

Single sources of truth in code:
- `artifacts/vndrly/src/components/toggle-pill.tsx` — `<TogglePill>` /
  `<TogglePillButton>` exports + `TOGGLE_PILL_*` constants.
- `artifacts/vndrly/src/components/image-pill.tsx` — `<ImagePill>`
  read-only PNG chip (used by `StatusBadge`, `RoleBadge`, `PecStatusBadge`,
  Lead Admin chip).
- `artifacts/vndrly/src/components/baker-pill-button.tsx` —
  `pickPillForBrand` + `BRAND_PILL_PALETTE` / `BRAND_SQUARE_PALETTE`.

### Key Features
- **Role-Based Access Control:** Tailored functionalities for different user roles.
- **GPS Tracking:** Real-time GPS logging for field employees linked to ticket activities.
- **Site Management:** QR code generation for site check-ins and location resolution for inaccurate coordinates. The Add Site Location modal supports `navigator.geolocation` "Use My Current Location", two-way Nominatim geocoding (address ⇄ lat/lng), an embedded Leaflet map preview with a draggable marker and radius circle, configurable geofence radius (default 500 m), and an optional wellhead photo upload (`site_locations.photo_url`). Site codes are auto-generated server-side as `SITE-XXXXXXXX`.
- **Analytics:** Dashboards for Vendors and Partners provide performance insights using Recharts.
- **Parts & Labor Tracking:** Detailed line item tracking on tickets, including tax calculations.
- **Live Tracking Dashboards:** Crew Map (Vendor/Admin) displays field employees and routes via Server-Sent Events (SSE); Site Map (Partner/Admin) shows all field employees near a selected site location.
- **1099 Tax Reporting:** Year-end aggregation for 1099-NEC, 1099-MISC, and 1099-K, including JSON/CSV/PDF previews, IRS FIRE-formatted TXT export, and e-delivery consent tracking. AP staff can opt admin or per-partner scopes into a scheduled email of the 1099-K monthly breakout (weekly in January, monthly otherwise) via the Reports → Dashboard1099Card UI; deliveries are recorded in `report_export_audit_log` and dedupe-guarded in `dashboard_1099_email_log`.
- **AI Assistant ("Ask VNDRLY"):** A role-aware in-app assistant powered by Anthropic Claude, offering conversation management and tool-use capabilities.
- **Background Workers:** Periodic jobs handle invoice aging, period management, scheduled notifications, and QuickBooks bulk action retention cleanup.
- **Org Branding:** Supports distinct branding for Vendors, Partners, and the VNDRLY platform with configurable logos.

### API and Code Generation
An Express-based API is consumed by an Orval-generated client. Custom React Query hooks and Zod schemas are maintained separately. A typed response bridge ensures compile-time safety for API responses.

### Vendor Catalog as Source of Truth
The `vendor_work_types` table serves as the authoritative catalog for vendor services and pricing. This catalog dictates available work types for site assignments, filters Hotlist jobs for vendors, and is manageable via vendor self-service endpoints. The system enforces invariants to ensure that work types are part of a vendor's catalog for assignments and hotlist job filtering.

### Validation Gates
The project ships five mandatory validation steps that must pass before merging:
- `typecheck` — typechecks every workspace package (`pnpm run typecheck`).
- `test-web` — runs the `@workspace/vndrly` vitest suite (`pnpm run test:web`).
- `test-api` — runs the `@workspace/api-server` vitest suite against an isolated test database (`pnpm run test:api`, added in Task #774).
- `test` — runs the full root `pnpm test` chain (`test:web && test:mobile-locales && test:api && test:e2e`).
- `lint-i18n` — runs the standalone locale parity linter (`pnpm lint:i18n`, added in Task #139).

`lint-i18n` is a fast cross-artifact check that walks `en.json` / `es.json` for both `artifacts/vndrly-mobile/lib/locales` and `artifacts/vndrly/src/lib/locales`, reporting missing keys per locale, empty values, and shape mismatches. It exits non-zero on drift and runs in well under a second, so it is suitable as a pre-check before the heavier `test` gate. The implementation lives in `scripts/src/lint-i18n.ts`; the per-artifact unit tests (`parity.test.ts`, `placeholderParity.test.ts`, `noOrphanedKeys.test.ts`) still cover richer rules like placeholder consistency and orphaned-key detection inside their respective vitest suites.

`test-api` is registered as its own gate in addition to being chained inside `test` so that an unrelated `test:web` failure cannot mask an api-server regression — the api-server suite always runs on every change.

### Testing & Validation
The root `pnpm test` command runs comprehensive tests, including `vitest` suites for web (`@workspace/vndrly`) and the full mobile (`@workspace/vndrly-mobile`) suite — covering locale parity, screen-level component flows (e.g. Disperse Funds, Mark Awaiting Payment, removed-assignment banner), and rate-limit gates — the api-server vitest suite, plus a `Playwright` suite for end-to-end browser flows, ensuring locale parity and functional correctness. API server tests run against an isolated test database to prevent interference with development data.

Mobile screen tests load the bare `expo` package transitively through `expo-router`. To keep them importable under the jsdom-based vitest config (Task #653), `artifacts/vndrly-mobile/vitest.setup.ts` stubs the `expo` async-require, winter runtime, and `Expo.fx` side-effect entrypoints — otherwise their top-level `require('./setupFastRefresh')` and similar bare-CJS imports of `.ts` files crash before any test body runs. New mobile screen tests therefore do not need per-file `vi.mock("expo", ...)` boilerplate.

#### Isolated test database (api-server)
`pnpm --filter @workspace/api-server test` no longer runs against the shared dev `DATABASE_URL`. The script is wrapped by `artifacts/api-server/scripts/run-with-test-db.ts`, which:
1. Picks a test DB URL — `TEST_DATABASE_URL` if set, otherwise derives `<dev-db>_test` on the same Postgres server as `DATABASE_URL`.
2. Creates that DB on the maintenance `postgres` server if it doesn't exist yet, then `DROP SCHEMA public CASCADE; CREATE SCHEMA public` to start fresh.
3. Pushes the current `@workspace/db` schema into it via drizzle-kit's `pushSchema(...).apply()` (same surface used by `check-schema`).
4. Spawns the inner `pnpm --filter @workspace/db run check-schema && vitest run` with `DATABASE_URL` rewritten to the isolated test DB so neither the drift gate nor the integration suites can touch dev data, and so a fresh checkout always passes the drift check (the dev DB historically had duplicate vendor rows blocking `vendors_canonical_name_unique`). Use `pnpm --filter @workspace/api-server run test:no-isolated-db` to bypass the wrapper and run against whatever `DATABASE_URL` is set if you need to debug a real-data issue.

### Notifications & Email
Outbound email (password resets, invoice delivery, digests) is not enabled yet; in-app notifications still work. When paid-tier email is added, call sites in `artifacts/api-server/src/lib/sendgrid.ts` are stubbed and ready to wire to a provider.

### Accounting Connections
Vendors connect QuickBooks Online and OpenAccountant from the Reports page. OpenAccountant ships with both an OAuth2 default flow (`GET /api/accounting/oa/connect` + `/callback`) and a long-lived API-key fallback (`POST /api/accounting/oa/connect-api-key`). Admin setup for the OAuth path — required env vars (`OPENACCOUNTANT_CLIENT_ID`, `OPENACCOUNTANT_CLIENT_SECRET`, `OPENACCOUNTANT_REDIRECT_URI`, plus optional `OPENACCOUNTANT_OAUTH_BASE_URL` / `OPENACCOUNTANT_OAUTH_SCOPE`), how to register the OA OAuth client, and the API-key fallback are documented in `docs/accounting-oauth.md`.

## Cursor Cloud specific instructions

Cloud Agents do not use the shared Supabase database. `start` runs a loopback PostgreSQL 16 cluster owned by the `ubuntu` user:

- Data directory: `/var/lib/vndrly-postgres`
- URL: `postgresql://postgres@127.0.0.1:55432/vndrly` (trust auth)
- Schema is applied only when that database has no tables, and only when `DATABASE_URL` is exactly that loopback URL

Node 24.21.0 and pnpm 9.15.9 live in `/usr/local/bin`. This image also exposes Node 22 earlier on `PATH`; install appends `export PATH="/usr/local/bin:$PATH"` to `~/.bashrc`. Use `pnpm install --frozen-lockfile`.

`start` then launches the API on port 8080 (`vndrly-api`) and Vite on port 5173 (`vndrly-web`). In development, `POST /api/auth/seed` creates the canonical demo accounts from `docs/canonical-credentials.md`. Sign in at `http://127.0.0.1:5173/login`. `AI_INTEGRATIONS_ANTHROPIC_API_KEY` defaults to `local-test-disabled` so the API process can boot; Ask VNDRLY needs a real key. Install runs `pnpm run typecheck:libs` so web typecheck can see the library project references. `pnpm lint:i18n` is the fast locale check.

## External Dependencies
- **PostgreSQL (Supabase):** Primary relational database — project `bihjmgbdzbhcnsuhzzwo`, us-west-2. Local `.env.local` and production `.env.production` both point at the same Supabase instance. See **`docs/database.md`**.
- **Drizzle ORM:** TypeScript ORM.
- **Zod:** Schema validation library.
- **Orval:** OpenAPI client code generator.
- **Recharts:** React charting library.
- **shadcn/ui:** UI component library.
- **Tailwind CSS:** Utility-first CSS framework.
- **Vite:** Frontend build tool.
- **React:** Frontend JavaScript library.
- **Express:** Node.js web application framework.
- **Wouter:** React routing library.
- **bcryptjs:** Password hashing library.
- **Anthropic Claude:** AI model.


### SITECom FULLSCREEN AND STYLE CONTRACT — John, 2026-12-13

SiteCom Check-ins is the UI source of truth for future product-page edits. Read
`docs/sitecom-surface-contract.md` when editing these surfaces. Use 8px horizontal
companion-control gaps, preserve the larger PTT separation, and verify every card,
modal, search/history/handoff destination and return path in both normal and
fullscreen modes. Opening another card must preserve fullscreen and drafts. Update
workflow catalogs and Ask V controls with changed workflows. FastPass/V/Pass is
parked until John explicitly starts that product; its approval/automatic crossing
photo-proof mechanic is recorded in that contract. Current SiteCom/Work Hub batch
stays local until John requests its release stopping point.
