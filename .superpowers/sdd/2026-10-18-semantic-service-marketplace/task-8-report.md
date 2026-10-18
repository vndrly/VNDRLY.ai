# Task 8 — transactional job offers

Status: implementation complete; local fixture/pure/UI verification passed. Real PostgreSQL concurrency and final integration remain the Task 12 gate. No live/shared database, deployment, push, or credentials were used.

## Delivered

- Exact Task 7 draft input, strict server validation, no caller-supplied prices/eligibility/authority. Authoritative discovery and eligibility run in the same serializable transaction as acceptance.
- Draft/send/review/withdraw/decline/expire/accept domain service and HTTP/OpenAPI/generated clients. Partner/admin and vendor-admin authority checked against current user/session/membership even for replay/readback. Unsent drafts, including withdrawn drafts, stay private.
- Create idempotency, canonical JSONB-stable fingerprints, offer row locks, shared capability locks, overlapping capacity reservations, serializable conflict retries, and immutable acceptance snapshots. Replayed acceptance returns the original canonical ticket; failed ticket creation rolls back snapshot, relationship, and state.
- Existing ticket creation extracted into a shared history/lifecycle helper. Accepted ticket retains original partner workTypeId and all marketplace lineage, starts initiated/pending_arrival, and creates notifications only after commit. Expiry worker is flag-gated, idempotent, and does not touch tickets.
- No prior approved partner/vendor relationship required. Acceptance inserts pending_review engagement (existing approval preserved), never fabricates catalog/EULA approval. Narrow canonical accepted-ticket/site authorization grants make it readable/actionable; unrelated partner sites and competitor assignments/tickets remain excluded. Field portal reads retain assignment/crew identity scope.
- Server-saved confirmation before partner send and vendor accept. Canonical readback, version-bound confirmation, busy guards, stale-state refresh, vendor inbox, decline/withdraw, and returned-ticket navigation. English/Spanish copy included.
- Shared immutable commercial-rate resolver used by auto-labor, crew labor summary, invoice generation, and ticket detail. No marketplace fallback to mutable catalog/employee/assignment rates. Billing thresholds and multiplier are frozen too. All units/currencies/components are retained in accepted terms. Nonhour/nonUSD/complex-component billing explicitly returns manual_billing_required, preserves manual lines, and permits closing without guessed automatic charges. Confirmation and accepted offer/ticket responses expose this mode.

## Verification evidence

- TDD red: initial domain import missing; HTTP routes returned 404; UI inbox missing. Implemented then green. Commercial resolver test also failed missing implementation first. Field accepted-ticket mutation regression initially failed work_type_not_allowed, then passed with narrow grant.
- Latest focused API command: 14 files passed, 113 tests passed; 2 files/15 tests skipped (11 newly authored PostgreSQL cases and 4 preexisting DB-dependent site cases). Includes domain, HTTP, immutable commercial billing, existing pure invoice engine, field assignment action, ticket detail/list/check-in/phone intake, crew guards/notifications, and site cases.
- Latest focused web: 3 files, 38 tests passed (offer flow, partner catalog, vendor catalog).
- Full web earlier in this task: 224 files passed, 1,418 tests passed, 1 skipped. Followed by focused reruns for final commercial-summary changes; full web was not rerun after those narrow changes.
- Root pnpm run typecheck passed after regenerated libraries (all eight artifact/script projects). Final ticket-only portal scope edit additionally checked with API typecheck before commit.
- pnpm lint:i18n passed: web 5,046 keys/locale; mobile 2,310 keys/locale.
- Codegen: pnpm --filter @workspace/api-spec run codegen passed. Root pnpm generate does not exist here. An initial standalone artifact typecheck used stale built generated libraries; root typecheck rebuilt them. A new UI assertion initially used unavailable jest-dom matcher; corrected to this suite's existing matcher style and reran green.
- Self-review: authorization/replay, transactional rollback, lock ordering/retries, snapshot consumption, no broad relationship approval, private drafts, scoped portal data, generated contract, and legacy ticket behavior reviewed. No destructive/shared DB operations performed.

## Task 12 required final gate / concerns

Run job-offers.database.test.ts under the repository fresh-local isolated DB wrapper only (VNDRLY_TEST_DB_MODE=fresh-local and verified VNDRLY_ISOLATED_TEST_DB=1). It checks database identity before fixtures. Eleven authored tests cover simultaneous same-offer accepts, cross-offer capacity races, rollback, current membership revocation, changed compliance/coverage/capacity/rate/mapping/authorization/credentials, pending-review engagement visibility, and post-accept rate edits. They were NOT executed here; in-memory serialization is not PostgreSQL concurrency evidence.

Automatic labor/accounting remains hourly USD with simple base-rate terms. Other terms require manual billing; this is explicit in the API/UI, not silently coerced. Existing manual accounting workflows are retained, not a new multicurrency accounting engine. Task 9 should complete route/worker flag-gating integration, and Task 12 should run full mandatory API/e2e gates plus real browser workflow verification. No browser-live or end-to-end release claims are made.
