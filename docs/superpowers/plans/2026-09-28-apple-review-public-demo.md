# Apple Review and Public Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore public Ask V and deliver isolated, resettable synthetic VNDRLY workspaces for Apple App Review and public homepage demos without exposing production tenant data.

**Architecture:** A new demo-workspace boundary marks synthetic users and organizations and is carried in signed sessions. A versioned provisioner builds fictional Partner, Vendor, Field, ticket, gate, Work Hub, and reporting data; server-side scope helpers prevent cross-workspace access, while public sessions and private Apple review runs have separate lifecycle policies.

**Tech Stack:** Node.js 24, TypeScript 5.9, Express 5, PostgreSQL/Supabase, Drizzle ORM, React 19, Vite, Expo, Vitest, Supertest, Playwright.

**Spec:** `docs/superpowers/specs/2026-09-28-apple-review-public-demo-design.md`

## Global Constraints

- Existing canonical demo usernames and passwords in `docs/canonical-credentials.md` must not change.
- Demo scope is derived and signed by the server; no client-supplied workspace ID is trusted.
- Normal production identities may access only production-owned rows; demo identities may access only their exact demo workspace.
- Database changes are additive and guarded; no broad `DELETE`, `DROP`, `TRUNCATE`, restore-over-live, or reseed of production data.
- Demo cleanup requires one exact UUID, verifies demo ownership, and records an audit before deleting only that workspace.
- Public Ask V remains curated, rate-limited, unauthenticated product help with no operational tools.
- Public demo identities cannot deliver external notifications, connect accounting providers, initiate payments, or access platform administration.
- All synthetic people, organizations, sites, tickets, messages, files, and location records must be fictional and visibly labeled.
- No new external dependency is introduced.

## Review Focus

- A forged `demoWorkspaceId` in a request body, query, header, or cookie must never alter server-derived scope; covered in Task 3 authorization tests.
- Concurrent public demos must never see or reset one another; covered in Task 7 browser/API tests.
- Starting the second Apple role must join the active review generation rather than erase the first role's work; covered in Task 8 login tests.
- A failed or partial template provision must roll back without leaving discoverable organizations or users; covered in Task 4 transaction tests.
- Cleanup given a null, unknown, mixed, or production-owned workspace must fail closed without changing production counts; covered in Task 5 database tests.

---

### Task 1: Restore Public Ask V Through the Global Authentication Boundary

**Files:**
- Modify: `artifacts/api-server/src/lib/publicApiAllowlist.ts`
- Modify: `artifacts/api-server/src/lib/publicApiAllowlist.test.ts`
- Create: `artifacts/api-server/src/routes/publicAskV.authentication.test.ts`

**Interfaces:**
- Consumes: existing `PUBLIC_UNAUTHENTICATED_ALLOWLIST`, Express app middleware, and `POST /api/public/askv`.
- Produces: an allowlisted public Ask V endpoint with unchanged validation and rate limiting.

- [ ] **Step 1: Write failing allowlist and integration tests**

Add tests named `allows only POST /api/public/askv without a staff session`, `rejects an unrelated API route without a session`, and `preserves public Ask V invalid-input and rate-limit responses`. Assert valid public Ask V is not `401`, unrelated routes remain `401`, invalid input is `400`, and the thirteenth same-IP request is `429`.

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/lib/publicApiAllowlist.test.ts src/routes/publicAskV.authentication.test.ts`

Expected: the valid public Ask V request fails with `401 auth.unauthenticated` because its route is missing from the centralized allowlist.

- [ ] **Step 3: Add the exact allowlist rule**

Add `{ method: "POST", pattern: /^\/api\/public\/askv\/?$/ }` to `PUBLIC_UNAUTHENTICATED_ALLOWLIST`. Do not widen the rule or change the handler.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run the Step 2 command. Expected: all tests pass with no unhandled warnings.

- [ ] **Step 5: Commit the Ask V repair**

Commit message: `fix: restore public ask v access`

### Task 2: Add the Additive Demo Workspace Schema and Guarded Migration

**Files:**
- Create: `lib/db/src/schema/demoWorkspaces.ts`
- Modify: `lib/db/src/schema/users.ts`
- Modify: `lib/db/src/schema/partners.ts`
- Modify: `lib/db/src/schema/vendors.ts`
- Modify: `lib/db/src/schema/index.ts`
- Create: `lib/db/drizzle/apple_public_demo_workspaces.sql`
- Create: `artifacts/api-server/scripts/apply-apple-public-demo-migration.mjs`
- Modify: `artifacts/api-server/package.json`
- Create: `scripts/tests/apple-public-demo-migration.test.mjs`
- Modify: `.github/workflows/deploy-api.yml`

**Interfaces:**
- Produces: `demoWorkspacesTable`, `demoWorkspaceSessionsTable`, `demoWorkspaceCleanupAuditTable`, nullable `demoWorkspaceId` columns on users/partners/vendors, and `migrate:apple-public-demo`.

- [ ] **Step 1: Write failing schema and migration contract tests**

Assert the migration creates `demo_workspaces` and `demo_workspace_sessions`, creates a cleanup audit table without a cascading foreign key to the workspace, adds nullable workspace FKs and indexes to users/partners/vendors, contains only additive `CREATE ... IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` operations, is idempotent, and is invoked before the API service restart.

- [ ] **Step 2: Run the migration tests and verify RED**

Run: `node --test scripts/tests/apple-public-demo-migration.test.mjs`

Expected: fail because the migration and deployment command do not exist.

- [ ] **Step 3: Define the Drizzle schema**

Define `DemoAudience = "public" | "apple_review"` and `DemoWorkspaceStatus = "provisioning" | "active" | "cleaning" | "expired" | "failed"`. `demoWorkspacesTable` contains UUID `id`, audience, integer `templateVersion`, integer `generation`, status, optional owner key hash, `expiresAt`, `lastResetAt`, and timestamps. `demoWorkspaceSessionsTable` contains UUID `id`, workspace/user references, status, `expiresAt`, `endedAt`, and timestamps so Apple roles can safely share one generation. `demoWorkspaceCleanupAuditTable` contains the workspace UUID as a retained value, audience, generation, reason, JSON row counts, result, and timestamp.

- [ ] **Step 4: Implement and register the guarded migration**

Add nullable workspace references to users, partners, and vendors; add partial/indexed lookup support; add the migration runner and package command; add the deploy workflow command before restart.

- [ ] **Step 5: Run migration tests and DB schema checks**

Run: `node --test scripts/tests/apple-public-demo-migration.test.mjs`

Run: `pnpm --filter @workspace/db run check-schema`

Expected: both pass against the isolated test database.

- [ ] **Step 6: Commit the schema slice**

Commit message: `feat: add isolated demo workspace schema`

### Task 3: Carry Server-Derived Demo Scope Through Authentication

**Files:**
- Modify: `artifacts/api-server/src/lib/session.ts`
- Create: `artifacts/api-server/src/lib/demo-scope.ts`
- Create: `artifacts/api-server/src/lib/demo-scope.test.ts`
- Modify: `artifacts/api-server/src/routes/auth.ts`
- Modify: `artifacts/api-server/src/test-utils/session.ts`
- Create: `artifacts/api-server/src/routes/auth-demo-scope.test.ts`

**Interfaces:**
- Produces: `DemoScope`, `resolveDemoScopeForUser(userId: number): Promise<DemoScope | null>`, `requireMatchingDemoWorkspace(scope, resourceWorkspaceId): void`, and signed `SessionPayload.demoWorkspaceId`, `demoAudience`, `demoGeneration`, and `demoSessionId` claims.
- Consumes: Task 2 schema.

- [ ] **Step 1: Write failing scope and forged-input tests**

Test production users resolve to null scope; demo users resolve only their stored workspace; session signing includes server values; `/auth/me` re-resolves workspace and demo-session state; a forged body/query/header/cookie workspace ID is ignored; a stale generation or ended demo session invalidates the session.

- [ ] **Step 2: Run focused authentication tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/lib/demo-scope.test.ts src/routes/auth-demo-scope.test.ts`

Expected: fail because demo claims and helpers are absent.

- [ ] **Step 3: Implement demo scope resolution and signing**

Use only `users.demoWorkspaceId` joined to `demo_workspaces`. Extend the signed session type and the existing login, `/auth/me`, switch-context, and session-version paths. Reject inactive, expired, failed, or generation-mismatched workspaces with `401 demo.session_expired`.

- [ ] **Step 4: Add fail-closed resource helpers**

Implement `workspaceVisibilityCondition(column, scope)` returning `isNull(column)` for production scope and `eq(column, scope.workspaceId)` for demo scope. `requireMatchingDemoWorkspace` rejects null/mismatched resources for demo callers and demo-owned resources for production callers.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run the Step 2 command. Expected: all tests pass.

- [ ] **Step 6: Commit the session boundary**

Commit message: `feat: sign and enforce demo workspace scope`

### Task 4: Build the Versioned Synthetic Template and Transactional Provisioner

**Files:**
- Create: `artifacts/api-server/src/demo/demo-template.ts`
- Create: `artifacts/api-server/src/demo/demo-template.test.ts`
- Create: `artifacts/api-server/src/demo/demo-workspace-store.ts`
- Create: `artifacts/api-server/src/demo/demo-workspace-provisioner.ts`
- Create: `artifacts/api-server/src/demo/demo-workspace-provisioner.database.test.ts`
- Add synthetic assets under: `artifacts/vndrly/public/demo/apple-review/`

**Interfaces:**
- Produces: `DEMO_TEMPLATE_VERSION`, `DemoTemplate`, `provisionDemoWorkspace(args: { audience: DemoAudience; expiresAt: Date; ownerKeyHash?: string }): Promise<ProvisionedDemoWorkspace>`, and `ProvisionedDemoWorkspace` IDs for partner, vendor, primary user, field user, site, tickets, and QR code.
- Consumes: Task 2 schema and Task 3 scope types.

- [ ] **Step 1: Write failing template-content tests**

Assert the template contains fictional organization/person/site names; at least one current and one expired certification; tickets in every required lifecycle stage; Hotlist, gate, Work Hub, invoice, notification, rating, GPS, analytics, and sample QR content; and no prohibited real customer/vendor names from a denylist fixture.

- [ ] **Step 2: Run template tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/demo/demo-template.test.ts src/demo/demo-workspace-provisioner.database.test.ts`

Expected: fail because the template and provisioner are absent.

- [ ] **Step 3: Implement the immutable template**

Use fixed logical keys rather than database IDs. Store only fictional Oklahoma coordinates and VNDRLY-owned synthetic assets. Label visible organization and site names with `Demo`.

- [ ] **Step 4: Implement one-transaction provisioning**

Create the workspace in `provisioning`, insert all related rows while resolving logical keys to returned IDs, create users/memberships with workspace IDs, and mark the workspace `active` only after every insert succeeds. A failure rolls back all workspace data.

- [ ] **Step 5: Prove rollback and repeatability**

Database tests inject a mid-provision failure and assert zero discoverable workspace rows, then provision two workspaces and assert distinct IDs with equivalent baseline content.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run the Step 2 command. Expected: all tests pass.

- [ ] **Step 7: Commit the synthetic template**

Commit message: `feat: provision synthetic demo workspaces`

### Task 5: Implement Reset, Logout Cleanup, Expiry, and Apple Review Generations

**Files:**
- Create: `artifacts/api-server/src/demo/demo-workspace-lifecycle.ts`
- Create: `artifacts/api-server/src/demo/demo-workspace-lifecycle.database.test.ts`
- Modify: `artifacts/api-server/src/routes/auth.ts`
- Modify: `artifacts/api-server/src/workers.ts`

**Interfaces:**
- Produces: `cleanupDemoWorkspace(workspaceId: string, reason: DemoCleanupReason): Promise<CleanupResult>`, `resetAppleReviewRun(accountKey: string): Promise<ProvisionedDemoWorkspace>`, `joinActiveAppleReviewRun(accountKey: string): Promise<ProvisionedDemoWorkspace>`, and `expireDemoWorkspaces(now: Date): Promise<number>`.
- Consumes: Task 4 provisioner.

- [ ] **Step 1: Write failing lifecycle safety tests**

Test exact-UUID cleanup, null/unknown/mixed/production refusal, production row-count/checksum preservation, public logout cleanup, abandoned-session expiry, a clean baseline on relogin, and retry-safe cleanup audit entries.

- [ ] **Step 2: Write failing Apple generation tests**

Test that primary login creates a generation, field login joins it, both roles see the same synthetic ticket IDs, logout of one role does not reset the other, and the next fresh primary login after all sessions end creates a clean incremented generation.

- [ ] **Step 3: Run lifecycle tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/demo/demo-workspace-lifecycle.database.test.ts`

Expected: fail because lifecycle functions are absent.

- [ ] **Step 4: Implement dependency-ordered, workspace-qualified cleanup**

Resolve every target through demo-owned organizations/users first, transition workspace state to `cleaning`, delete only rows joined to the exact workspace, write retained audit counts, and remove workspace metadata last. Refuse cleanup unless all ownership checks pass.

- [ ] **Step 5: Connect logout, expiry worker, and Apple run generation**

Public logout invokes cleanup after invalidating the session. Worker cleanup handles expired public workspaces. Apple logout tracks active review sessions; a new primary review login resets only when no review session remains or the run expired.

- [ ] **Step 6: Run lifecycle tests and verify GREEN**

Run the Step 3 command. Expected: all tests pass and production sentinel rows remain unchanged.

- [ ] **Step 7: Commit the reset lifecycle**

Commit message: `feat: reset demo workspaces on fresh login`

### Task 6: Enforce Demo Isolation Across Discovery, Operations, Files, Ask V, and Outbound Integrations

**Files:**
- Create: `artifacts/api-server/src/demo/demo-isolation.database.test.ts`
- Create: `artifacts/api-server/src/demo/demo-outbound-policy.ts`
- Create: `artifacts/api-server/src/demo/demo-outbound-policy.test.ts`
- Modify scoped query/authorization entry points in:
  - `artifacts/api-server/src/routes/vendors.ts`
  - `artifacts/api-server/src/routes/hotlist.ts`
  - `artifacts/api-server/src/routes/tickets.ts`
  - `artifacts/api-server/src/routes/siteLocations.ts`
  - `artifacts/api-server/src/routes/analytics.ts`
  - `artifacts/api-server/src/routes/dashboard.ts`
  - `artifacts/api-server/src/routes/notifications.ts`
  - `artifacts/api-server/src/routes/assistant.ts`
  - `artifacts/api-server/src/routes/workHubChannels.ts`
  - `artifacts/api-server/src/routes/workHubCollaboration.ts`
  - `artifacts/api-server/src/routes/workHubEvents.ts`
  - `artifacts/api-server/src/routes/workHubExports.ts`
  - `artifacts/api-server/src/routes/workHubFileLibrary.ts`
  - `artifacts/api-server/src/routes/workHubFinance.ts`
  - `artifacts/api-server/src/routes/workHubMeetings.ts`
  - `artifacts/api-server/src/routes/workHubOperations.ts`
  - `artifacts/api-server/src/routes/workHubScheduling.ts`
  - `artifacts/api-server/src/routes/workHubSearchPolicy.ts`
  - `artifacts/api-server/src/lib/sendgrid.ts`
  - `artifacts/api-server/src/lib/twilio.ts`
  - `artifacts/api-server/src/routes/accountingConnections.ts`
  - `artifacts/api-server/src/lib/accounting/oa.ts`
  - `artifacts/api-server/src/lib/accounting/qbo.ts`

**Interfaces:**
- Produces: `assertDemoActionAllowed(scope: DemoScope | null, action: DemoExternalAction): void` and query paths that apply Task 3 workspace predicates.
- Consumes: Task 3 scope helpers.

- [ ] **Step 1: Write the cross-workspace isolation matrix before modifying routes**

Create one production tenant and two demo workspaces. For vendor discovery, Hotlist, tickets, sites/GPS, dashboard/analytics, notifications, Work Hub chats/files/calendars/forms/meetings, exports, and authenticated Ask V tools, assert production sees no demo rows, demo A sees no production or demo B rows, and guessed IDs return `403` or `404` without mutation.

- [ ] **Step 2: Write failing outbound-action tests**

Assert demo attempts to send external email/SMS/push, create payment/accounting connections, invite external recipients, or access VNDRLY administration return `403 demo.action_unavailable` before calling a provider.

- [ ] **Step 3: Run the isolation matrix and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/demo/demo-isolation.database.test.ts src/demo/demo-outbound-policy.test.ts`

Expected: at least one global discovery/query path exposes another scope and outbound policy functions are absent.

- [ ] **Step 4: Apply the reusable scope predicates at query boundaries**

Patch only the route/service entry points identified by the failing matrix. For ID-based operations, resolve the owning partner/vendor workspace and call `requireMatchingDemoWorkspace` before reads or writes.

- [ ] **Step 5: Enforce outbound restrictions before provider calls**

Return stable `demo.action_unavailable` responses with a user-facing explanation. Internal synthetic notifications may remain within the same workspace.

- [ ] **Step 6: Run the isolation matrix and verify GREEN**

Run the Step 3 command. Expected: all matrix and provider-spy assertions pass.

- [ ] **Step 7: Commit the isolation boundary**

Commit message: `feat: isolate demo data across vndrly operations`

### Task 7: Add the Public `/demo` Entry and Per-Visitor Workspace Creation

**Files:**
- Create: `artifacts/api-server/src/routes/publicDemo.ts`
- Create: `artifacts/api-server/src/routes/publicDemo.test.ts`
- Modify: `artifacts/api-server/src/routes/index.ts`
- Modify: `artifacts/api-server/src/lib/publicApiAllowlist.ts`
- Create: `artifacts/vndrly/src/pages/public-demo.tsx`
- Create: `artifacts/vndrly/src/pages/public-demo.test.tsx`
- Modify: `artifacts/vndrly/src/App.tsx`
- Modify: `artifacts/vndrly/src/lib/marketing-content.ts`
- Modify: `artifacts/vndrly/src/pages/marketing-home.test.tsx`
- Modify: `artifacts/vndrly/src/lib/locales/en.json`
- Modify: `artifacts/vndrly/src/lib/locales/es.json`

**Interfaces:**
- Produces: `POST /api/public/demo/start` accepting `{ persona: "partner" | "vendor", locale: "en" | "es" }`, `/demo`, and homepage CTAs targeting `/demo`.
- Consumes: Task 4 provisioner and Task 5 cleanup.

- [ ] **Step 1: Write failing API tests**

Assert persona validation, IP/session rate limiting, live-workspace capacity, unique workspace per simultaneous request, signed restricted session creation, redirect payload, and no Apple credential exposure.

- [ ] **Step 2: Write failing web tests**

Assert the page labels all data synthetic, offers Partner/Vendor choices, starts the selected persona, shows capacity/rate-limit errors, and every `Request a demo` homepage/footer CTA points to `/demo`.

- [ ] **Step 3: Run focused tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/routes/publicDemo.test.ts`

Run: `pnpm --filter @workspace/vndrly exec vitest run src/pages/public-demo.test.tsx src/pages/marketing-home.test.tsx`

Expected: fail because route/page are absent and existing CTAs do not target `/demo`.

- [ ] **Step 4: Implement the public endpoint and page**

Allowlist only `POST /api/public/demo/start`. Create a unique workspace and ephemeral principal, issue the normal signed cookie with demo claims, and return the role-appropriate destination. Build `/demo` with the approved VNDRLY dark-gray, amber, card, and pill language.

- [ ] **Step 5: Add concurrent-session browser coverage**

Create a Playwright test that starts Partner and Vendor demos in isolated browser contexts, mutates each synthetic workspace, proves no cross-visibility, logs out one, and proves the other remains intact.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run both Step 3 commands and the new Playwright spec. Expected: all pass.

- [ ] **Step 7: Commit public demo access**

Commit message: `feat: add isolated public demo experience`

### Task 8: Provision Stable Apple Review Accounts and Resettable Shared Review Runs

**Files:**
- Create: `artifacts/api-server/src/demo/apple-review-accounts.ts`
- Create: `artifacts/api-server/src/demo/apple-review-accounts.test.ts`
- Create: `artifacts/api-server/scripts/provision-apple-review-accounts.ts`
- Modify: `artifacts/api-server/src/routes/auth.ts`
- Modify: `artifacts/api-server/package.json`
- Modify: `.github/workflows/deploy-api.yml`
- Create: `docs/app-store-review.md`
- Add generated sample QR asset under: `docs/app-store-review-assets/`

**Interfaces:**
- Produces: `isAppleReviewIdentity(loginKey: string): boolean`, `prepareAppleReviewLogin(userId: number): Promise<ProvisionedDemoWorkspace>`, and `provision:apple-review-accounts` using `APPLE_REVIEW_PRIMARY_USERNAME`, `APPLE_REVIEW_PRIMARY_PASSWORD_HASH`, `APPLE_REVIEW_FIELD_USERNAME`, and `APPLE_REVIEW_FIELD_PASSWORD_HASH`.
- Consumes: Task 5 review-generation lifecycle.

- [ ] **Step 1: Write failing account and secret-handling tests**

Assert credentials are read only from deployment secrets, never returned by public endpoints or demo pickers, usernames are stable, passwords are not logged, primary login resets/starts a run, and field login joins the current generation.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `pnpm --filter @workspace/api-server exec vitest run src/demo/apple-review-accounts.test.ts`

Expected: fail because account provisioning and login preparation do not exist.

- [ ] **Step 3: Implement guarded account provisioning**

Match stable review users by normalized username/email, never numeric ID. Insert missing accounts or verify existing password hashes without rotating canonical demo credentials. Add memberships only to the current Apple review workspace.

- [ ] **Step 4: Integrate review login preparation**

After credentials validate but before session signing, prepare or join the Apple review generation and resolve its memberships. Keep the ordinary login response and role-switching behavior.

- [ ] **Step 5: Write the App Review handoff**

Document credential-field placement, Partner/Vendor context switching, Field account flow, synthetic disclosure, sample QR instructions, location explanation, backend availability, account deletion status, and the required reviewer contact fields. Do not place passwords in the repository.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run the Step 2 command. Expected: all tests pass.

- [ ] **Step 7: Commit Apple review access**

Commit message: `feat: add resettable apple review accounts`

### Task 9: Surface Synthetic-Demo State Consistently on Web and Mobile

**Files:**
- Create: `artifacts/vndrly/src/components/synthetic-demo-indicator.tsx`
- Create: `artifacts/vndrly/src/components/synthetic-demo-indicator.test.tsx`
- Modify: `artifacts/vndrly/src/components/layout.tsx`
- Modify: `artifacts/vndrly/src/hooks/use-auth.tsx`
- Modify: `artifacts/vndrly/src/lib/locales/en.json`
- Modify: `artifacts/vndrly/src/lib/locales/es.json`
- Create: `artifacts/vndrly-mobile/components/SyntheticDemoIndicator.tsx`
- Create: `artifacts/vndrly-mobile/components/SyntheticDemoIndicator.test.tsx`
- Modify: `artifacts/vndrly-mobile/components/AdaptiveNavigationShell.tsx`
- Modify: `artifacts/vndrly-mobile/hooks/use-auth.tsx`
- Modify: `artifacts/vndrly-mobile/lib/auth.ts`
- Modify: `artifacts/vndrly-mobile/lib/api.ts`
- Modify: `artifacts/vndrly-mobile/lib/locales/en.json`
- Modify: `artifacts/vndrly-mobile/lib/locales/es.json`

**Interfaces:**
- Produces: a persistent `Synthetic demo` indicator and consistent `demo.action_unavailable` explanations when `demoWorkspaceId` is present.
- Consumes: Task 3 auth response claims.

- [ ] **Step 1: Write failing web and mobile indicator tests**

Assert the indicator renders for public and Apple demo sessions, never renders for production users, survives organization switches, is accessible, and displays localized restriction messages.

- [ ] **Step 2: Run focused UI tests and verify RED**

Run: `pnpm --filter @workspace/vndrly exec vitest run src/components/synthetic-demo-indicator.test.tsx`

Run: `pnpm --filter @workspace/vndrly-mobile exec vitest run components/SyntheticDemoIndicator.test.tsx`

Expected: fail because components and user claims are absent.

- [ ] **Step 3: Implement indicators using existing VNDRLY styling**

Use the existing amber pill/card system rather than introducing new Tailwind-derived treatments. Add claims to auth state and render the indicator in the authenticated web/mobile shells.

- [ ] **Step 4: Run focused tests and locale parity**

Run both Step 2 commands.

Run: `pnpm lint:i18n`

Expected: all pass.

- [ ] **Step 5: Commit the demo UX**

Commit message: `feat: label synthetic demo sessions`

### Task 10: End-to-End Verification, Security Review, and Release Readiness

**Files:**
- Create: `lib/e2e/tests/public-demo-isolation.spec.ts`
- Create: `lib/e2e/tests/apple-review-demo.spec.ts`
- Modify: `docs/app-store-review.md`
- Modify: `docs/release-fast-path.md` only if the new migration/provision steps require a checklist entry

**Interfaces:**
- Consumes: all prior tasks.
- Produces: evidence that the exact release candidate satisfies the specification.

- [ ] **Step 1: Add end-to-end reviewer journeys**

Public journey: homepage → `/demo` → Partner demo → navigate synthetic tickets/Work Hub → mutate → logout → restart → baseline restored. Apple journey: primary login → Partner/Vendor switch → inspect shared ticket → field login → advance same ticket → logout all → primary relogin → baseline restored.

- [ ] **Step 2: Add explicit real-data leakage assertions**

Use unique production sentinel names and IDs and assert they never appear in DOM, API responses, exports, Ask V tool results, search, or network payloads during demo journeys.

- [ ] **Step 3: Run focused feature verification**

Run all new API, web, mobile, migration, and Playwright tests from Tasks 1–9. Expected: zero failures.

- [ ] **Step 4: Run mandatory project gates**

Run: `pnpm lint:i18n`

Run: `pnpm run typecheck`

Run: `pnpm run test:web`

Run: `pnpm run test:api`

Run: `pnpm test`

Expected: zero failures. Any unrelated baseline failure is reported by exact test name rather than hidden.

- [ ] **Step 5: Perform browser and device review**

Verify public Ask V live behavior against a local release build, two concurrent public demo sessions, desktop/mobile `/demo`, Apple primary/field login, reset behavior, and all demo labels. Complete a real iPhone/TestFlight walkthrough before App Store submission.

- [ ] **Step 6: Run a final diff and risk review**

Confirm every schema operation is additive, cleanup is exact-workspace qualified, no secret or real customer name entered source control, existing canonical credentials are unchanged, and unrelated working-tree files are absent.

- [ ] **Step 7: Commit final evidence and documentation**

Commit message: `test: verify apple and public demo isolation`

- [ ] **Step 8: Stop at the publication boundary**

Report the verified commit and remaining provisioning fields. Do not deploy or submit to TestFlight unless the user explicitly requests deployment or full ship.
