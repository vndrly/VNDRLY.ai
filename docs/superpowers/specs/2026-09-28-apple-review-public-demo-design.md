# Apple Review and Public Demo Isolation Design

**Date:** 2026-09-28  
**Status:** Proposed for user review  
**Scope:** Public Ask V availability, private Apple App Review access, and the public homepage demo experience

## Purpose

VNDRLY needs three related outcomes:

1. Public Ask V must answer approved product questions without requiring a signed-in account.
2. Apple App Review must receive stable credentials and a complete synthetic VNDRLY environment without any access to real organizations or operational data.
3. The public `Request a demo` action must open a safe, self-service VNDRLY demonstration that visitors can explore without exposing real partner or vendor information.

The Apple and public demonstrations will share one versioned synthetic-data template, but they will never share credentials or mutable runtime data. A fresh login starts a fresh copy of the template. Logout and expiry remove only the current demo workspace.

## Non-negotiable boundaries

- No real partner, vendor, employee, customer, site, ticket, Work Hub, location, invoice, file, rating, or analytics row may be returned to a demo identity.
- The server derives demo scope from the authenticated principal. A browser cannot request, remove, or change its demo scope.
- Existing canonical demo credentials remain unchanged.
- Provisioning and cleanup are additive or narrowly scoped by an exact demo-workspace identifier. No database reset, table truncation, broad delete, or destructive schema operation is permitted.
- Public Ask V remains a curated product guide. It receives no session authority, account access, operational tools, or internal Ask V history.
- Demo screens identify their data as synthetic. The demo is not represented as live field activity.

## Architecture

### 1. Demo workspace boundary

Add a `demo_workspaces` table with an immutable UUID, audience (`public` or `apple_review`), template version, lifecycle status, timestamps, and expiry. Demo-owned users, partners, and vendors receive a nullable `demo_workspace_id`. A null value means normal VNDRLY production data.

All authenticated request context includes a server-derived demo scope:

- Normal identity: may access only rows whose owning organization has no demo workspace.
- Demo identity: may access only rows owned by its exact demo workspace.
- Cross-network features such as Hotlist, vendor discovery, ratings, service catalogs, reporting, notifications, and Work Hub search apply the same scope predicate before returning candidates.

Dependent rows remain connected through their synthetic partner/vendor/site/ticket relationships. Routes that query globally or accept arbitrary IDs must explicitly join or validate the owning workspace. A reusable authorization helper supplies the predicate and rejects any demo-to-production or production-to-demo reference.

### 2. Immutable synthetic template

Create one versioned, code-reviewed template containing fictional data only:

- A fictional Oklahoma operating partner and vendor
- A fictional well site, geofence, QR code, and well
- Partner and vendor office users
- Field employees with current and expired certification examples
- Tickets covering awaiting acceptance, dispatched, en route, on site, pending review, approved, and awaiting payment states
- Parts, labor, mileage, hours, photos represented by VNDRLY-owned synthetic assets, approval records, invoices, and audit events
- Hotlist opportunities, bids, ratings, and vendor catalog entries
- Gate shifts, visits, passes, notes, and change-over history
- Work Hub single/group conversations, announcements, tasks, calendar events, forms, files, and meeting records
- Notifications, dashboard history, and analytics
- Synthetic GPS/site-presence history clearly marked as demonstration data

The template contains no third-party names, trademarks, copied messages, real coordinates tied to a customer site, or customer-supplied files.

An idempotent provisioner creates a workspace from this template inside one transaction. It returns the generated organization and user IDs rather than depending on hard-coded database IDs.

### 3. Public self-service demo

Every `Request a demo` link points to `/demo`. The page explains that all information is synthetic and offers Partner and Vendor entry paths.

Starting a public demo calls a rate-limited public endpoint that:

1. Creates a unique, short-lived demo workspace.
2. Provisions the selected synthetic view from the immutable template.
3. Creates an ephemeral demo principal and normal signed session restricted to that workspace.
4. Redirects into the real VNDRLY application.

Public visitors may use normal functionality within their own synthetic workspace. They cannot invite external recipients, send email/SMS/push notifications outside the workspace, connect accounting providers, upload executable or unbounded files, initiate payments, or access privileged VNDRLY administration. Those actions show a clear demonstration-only explanation.

Explicit logout deletes only rows belonging to that exact workspace, using dependency-ordered, workspace-qualified deletes inside a transaction. Abandoned sessions expire and are cleaned by a scheduled worker. A new demo login always provisions the original baseline; visitors never inherit another visitor's changes.

Creation is protected by IP/session rate limits, a maximum number of live public workspaces, size limits, and automatic expiry. Cleanup is retryable and audited.

### 4. Apple App Review demo

Apple receives stable, non-expiring private credentials stored outside source control and entered in App Store Connect:

- A primary account with synthetic Partner and Vendor memberships and normal context switching
- A Field Employee account for the mobile ticket, geofence, certification, time, mileage, and completion experience

These accounts never appear in the public demo page or development demo-account picker. A fresh Apple demo login rebuilds the private review workspace from the same immutable baseline before issuing the session. Logging out and back in therefore restores the original state, as requested.

The review workspace includes a sample QR code and pre-populated synthetic location history so reviewers can inspect location-dependent features without traveling to a physical well. Review notes disclose that the data is fictional and give a short walkthrough for each role. No capability is secretly enabled only for Apple; the reviewer uses production code and ordinary permission checks against synthetic data.

To avoid one role resetting another during a single review walkthrough, the first Apple login creates a review-run generation. The second supplied account joins that active generation. The generation resets after all review sessions log out, after expiry, or when the primary account begins a new review run. This permits the Partner/Vendor and Field Employee accounts to inspect the same synthetic tickets while preserving the clean-login guarantee.

### 5. Public Ask V repair

Add only `POST /api/public/askv` to the centralized unauthenticated allowlist. The route retains its existing request validation, no-store response, curated answer source, and per-IP rate limit. It does not receive an authenticated user or access to internal Ask V tools.

A regression test must exercise the real global authentication middleware and prove:

- An unauthenticated valid request reaches the public Ask V handler.
- An unrelated API route remains `401`.
- Invalid and rate-limited public Ask V requests retain their existing responses.

### 6. Data-leak prevention

Before any demo release, automated isolation tests create one production tenant and two demo workspaces, then verify:

- Each demo can see only its own synthetic records.
- Demo IDs cannot be used to fetch or mutate production records.
- Production users cannot see synthetic demo organizations in normal discovery or reporting.
- Two simultaneous public demos cannot see or alter each other.
- Work Hub search, files, chat, calendars, Hotlist, vendor discovery, tickets, GPS, analytics, exports, and Ask V honor the same boundary.
- Notifications and integrations cannot leave a demo workspace.
- Cleanup removes the targeted workspace and leaves production counts and checksums unchanged.

The application will fail closed if demo scope cannot be resolved.

## User experience

- The existing VNDRLY visual language remains unchanged.
- `/demo` uses the same dark-gray, amber, card, and pill treatments as the approved public homepage.
- A persistent `Synthetic demo` indicator appears inside the authenticated shell.
- Demo-only restrictions explain why an action is unavailable instead of failing silently.
- Logout returns public visitors to `/demo`; a new entry starts clean.
- Apple review credentials follow the same production login screen and role-switching experience used by customers.

## Database and lifecycle safety

Schema changes are additive: nullable workspace foreign keys, indexes, and the new workspace metadata table. The guarded migration uses `CREATE TABLE IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS` patterns. It does not rewrite existing rows.

Workspace cleanup requires an exact UUID and first verifies that every targeted organization is marked demo-owned. It refuses to run for a null, unknown, mixed, or production-owned scope. Cleanup audit records retain counts, reason, and template version without retaining the deleted synthetic content.

## Verification

Implementation follows test-driven development and includes:

- Public Ask V authentication regression tests
- Provisioner idempotency and synthetic-only fixture tests
- API authorization and cross-workspace isolation tests
- Login, logout, reset-generation, expiry, and cleanup tests
- Integration suppression tests for notifications, accounting, payments, and external delivery
- Web tests for `/demo`, role selection, labeling, restrictions, and homepage links
- Mobile tests for the synthetic indicator, Apple role access, and review workflows
- Locale parity checks
- Targeted browser validation for public Ask V and two concurrent demo sessions
- iPhone/TestFlight walkthrough using both Apple review accounts before submission

## Release and App Store handoff

The implementation is not considered ready for Apple until the exact release build has:

- Stable App Review credentials provisioned in production
- A live, reachable backend throughout review
- App Review notes with both accounts, role-switching instructions, sample QR code, location explanation, and synthetic-data disclosure
- A verified privacy policy and accurate App Privacy answers
- An in-app account-deletion path if the submitted app permits account creation
- A TestFlight build tested with the same credentials and dataset Apple will receive

Publication remains a separate release action unless the user explicitly requests full ship or deployment.

