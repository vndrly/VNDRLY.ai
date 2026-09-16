# Dashboard Workload Authority Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure Tracking Status Breakdown and Site Workload Snapshot use complete, organization-scoped server aggregates and that the site card has an accurate name.

**Architecture:** Introduce a shared dashboard-session scope resolver that permits platform totals only for VNDRLY administrators and supplies explicit partner/vendor predicates for organization views. Add a server-side site workload aggregate endpoint so the browser no longer derives totals from a capped ticket list, expose it through the generated API client, and render the existing card from that response.

**Tech Stack:** Express 5, Drizzle ORM, PostgreSQL, OpenAPI, Orval, React 19, React Query, Vitest.

**Spec:** Approved realtime requirements in the current task: harden both dashboard data paths and rename Site Location Snapshot to Site Workload Snapshot.

## Global Constraints

- No destructive database changes or production-data writes.
- Platform-wide totals are available only to VNDRLY administrators.
- Vendor and partner results are strictly scoped to their active organization.
- Unsupported roles receive an authorization response instead of platform totals.
- Dashboard totals come from complete server aggregates, never a capped browser ticket list.
- English and Spanish locale keys remain in parity.

---

### Task 1: Dashboard scope boundary

**Files:**
- Create: `artifacts/api-server/src/lib/dashboard-scope.ts`
- Create: `artifacts/api-server/src/lib/dashboard-scope.test.ts`
- Modify: `artifacts/api-server/src/routes/dashboard.ts`

**Interfaces:**
- Produces: `resolveDashboardScope(session)` returning `admin`, `partner`, `vendor`, or `null`.
- Consumes: authenticated session role and organization identifiers.

- [ ] Write a failing test proving field employees and malformed partner/vendor sessions do not receive an admin scope.
- [ ] Run the focused test and verify the expected failure.
- [ ] Implement the minimal resolver.
- [ ] Use the resolver in `GET /dashboard/ticket-stats`; return 403 for unsupported scopes.
- [ ] Run the focused test and route tests.

### Task 2: Authoritative site workload aggregate

**Files:**
- Create: `artifacts/api-server/src/lib/dashboard-site-workload.ts`
- Create: `artifacts/api-server/src/lib/dashboard-site-workload.test.ts`
- Modify: `artifacts/api-server/src/routes/dashboard.ts`
- Modify: `lib/api-spec/openapi.yaml`
- Regenerate: `lib/api-zod/src/generated/api.ts`
- Regenerate: `lib/api-client-react/src/generated/api.ts`
- Regenerate: `lib/api-client-react/src/generated/api.schemas.ts`

**Interfaces:**
- Produces: `GET /api/dashboard/site-workload` returning site id/name, total count, active count, pending-review count, awaiting-payment count, distinct vendor count, and last activity timestamp.
- Consumes: the explicit dashboard scope from Task 1.

- [ ] Write failing tests for vendor, partner, admin, and unsupported-role scope behavior and aggregate row mapping.
- [ ] Run the focused tests and verify the expected failures.
- [ ] Implement grouped server queries without pagination limits.
- [ ] Add the route and OpenAPI response schema.
- [ ] Regenerate API clients and run focused tests.

### Task 3: Web card migration and label

**Files:**
- Modify: `artifacts/vndrly/src/pages/dashboard.tsx`
- Modify: `artifacts/vndrly/src/lib/locales/en.json`
- Modify: `artifacts/vndrly/src/lib/locales/es.json`
- Create or modify: focused dashboard component tests under `artifacts/vndrly/src/pages`.

**Interfaces:**
- Consumes: generated `useGetSiteWorkload` hook from Task 2.
- Produces: complete server-backed `SiteWorkloadRow[]` rendering with the title “Site Workload Snapshot”.

- [ ] Write a failing test proving the dashboard uses the server workload response and the new label.
- [ ] Run the focused test and verify the expected failure.
- [ ] Replace the capped ticket-derived workload calculation with the generated hook.
- [ ] Update English and Spanish labels.
- [ ] Run focused web tests and locale parity.

### Task 4: Verification

**Files:**
- No production file changes expected.

**Interfaces:**
- Consumes: exact unchanged implementation tree from Tasks 1-3.
- Produces: verification evidence for API scope, aggregate completeness, web rendering, types, and locale parity.

- [ ] Run focused API and web tests.
- [ ] Run `pnpm run typecheck`.
- [ ] Run `pnpm lint:i18n`.
- [ ] Review the final diff and confirm unrelated user files remain untouched.

