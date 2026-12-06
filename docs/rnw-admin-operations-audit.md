# Native Admin operations parity audit — 2026-12-06

Scope: React Native for Windows Admin pages only. Existing WPF Work Hub, Gate,
Ask V, media, and the iOS stand-in are outside this implementation. These pages
use React Native primitives and the shared native Admin controls; no HTML,
WebView, WPF property renderer, or arbitrary object dump renders these pages.

## Source references and native structures

| Native page | Current web source inspected | Native cards / controls |
| --- | --- | --- |
| Mapping | `pages/gate-locations.tsx`, `gate-locations.css`, `components/gate-coverage-map.tsx`, `map-layer-controls.tsx`, `gate-create-card.tsx`, `gate-link-fields.tsx`, `pages/site-locations.tsx` | Existing Mapbox dark/satellite background rendered by native Image; projected selectable gate/staff/equipment/site markers; pan/zoom, fit, center on device, coverage search/filter, layer controls, historical time, selected-record cards, On Watch / On Call / Everyone else groups, site location cards, administrative Gate Details / Location / relationship / Site-Spur / configured destination cards, native removal confirmation. Native site drilldown retains information/QR/visitor/Fleet-policy/assignment/activity cards; crew day replay includes accessible playback scrubber, path segments/direction arrows, and exact ping CSV; Camera Center retains gateway/device/channel cards and uses the context-bound native camera player. |
| Ticket Tracking | `pages/tickets.tsx`, `tickets.css`, `components/dashboard-ticket-journeys.tsx`, `dashboard-ticket-panels.tsx`, `flagged-tickets-card.tsx`, `lib/ticket-journey.ts` | Ticket Status category cards and expanded actual journey history / approvals / invoices; newest-first history cards with search, site/status filters, 25-record server pagination; real Start New modal with assigned-site/catalog service filtering and eligible optional employee picker; Flagged Tickets remains the last card. Full ticket detail belongs to the business-page owner, not a minimal readback fallback. |
| Billing & Payroll | `pages/billing-payroll.tsx`, `components/work-hub/finance.tsx`, `finance.css`, `finance-administration.css`, `compact-forms.css` | Provider/fee information; Ticket billing; Manual customer invoice; Invoice delivery & outside payments; each manual invoice/payment history; US W-2 gross-pay payroll drafts. Finance role assignments retain their current Employees placement (business-page owner). Actual native fields/selectors and permission-gated actions; CSV native save, structured native print, authenticated share/download. |
| Analytics | `pages/vendor-operating-analytics.tsx` and `.css` | Analytics heading without description; period selector and refresh; four metric tiles; Needs attention now; Where work stands; Invoice collection aging; monthly arriving/closing bars; Customers, sites & services tabs/table; Delivery evidence; How complete is the picture. Missing evidence remains unknown rather than a perfect score. |
| Import & Export | `components/work-hub/import-export.tsx`, `csv-import.tsx`, `pages/office-report-pages.css` | Company export jobs/formats/expiry/download; authorized workforce/inventory/safety export scope; native CSV picker with UTF-8 parsing/column mapping/sample table; server preview with ready/duplicate/invalid rows and separate confirmation; saved import previews/history and imported-record links. |
| Reports | `pages/reports.tsx`, `components/accounting-export-hub.tsx`, `pages/office-report-pages.css`, `lib/release-features.ts` | Accounting export period controls and six summary-detail tiles; exact CSV/QuickBooks ZIP/IIF/OpenAccountant download routes; crew cost/margin table/period/preview/export. Accounting/tax sections honor the web build flags (false by default); no hidden feature is silently enabled. |
| Invoices | `pages/invoices.tsx`, `pages/invoice-detail.tsx`, invoice API routes, shared `@workspace/form1099` | Canonical invoice list with status/sync/number/date/overpaid filters and explicit columns; native invoice totals/summary/late-fee rule; draft bulk category and undo; ticket/AFE grouped line cards and native editing; shared category warnings / exact 1099 routing summary; payments/credits ledger and void confirmation; provider sync/re-sync history; delivery history; send/remind/payment/credit dialogs and authenticated PDF save. |

## API contract and write safety

- Staff markers distinguish current, explicit last-known, and sample locations.
  A stale coordinate is not labeled current solely because an older response
  carried a freshness flag. Finance/invoice writes remain disabled while their
  permission read is pending or failed. An authority rejection during replay
  does not discard an earlier unresolved financial save.
- Reads and writes use the host's context-bound Admin API; the host validates
  the captured identity/membership before dispatch. Lists are keyed by
  `contextKey`; changing company clears page drafts and pending displays.
- Work Hub finance uses the full existing command envelope: owner,
  organization context, payload version 1, expected version null, operation ID,
  and payload. The exact unresolved envelope is securely retained **before**
  dispatch; fields remain locked and retry reuses the same envelope. It survives
  native page navigation and recovery. Definitive client rejections retain the
  form values and allow correction; uncertain results retain the original write.
- Canonical invoice payment/credit routes currently do **not** deduplicate an
  Idempotency-Key. They retain the original request and baseline ledger IDs in
  secure storage. An uncertain response offers ledger readback, never a blind
  second POST. A matching new ledger record resolves the pending display.
  Vendor/admin payment permission follows the actual backend (partners cannot
  self-report canonical payments).
- Gate location/name/retirement commands preserve expected versions and operation
  IDs. Gate topology uses its strict existing schema. Unknown create/link
  results require readback; they are not automatically replayed.
- CSV preview uploads only mapped work fields. Apply is a separate explicit
  server-preview confirmation; source/private unmapped columns are excluded.
  Existing import external-ID deduplication is retained.
- Financial and import tests use mocked API/host calls only. No provider
  transaction or shared-database business save was performed for validation.

## Verification and boundaries

`pnpm exec vitest run --config artifacts/vwin-admin-native/tests/operations.vitest.config.ts`
passed 15 focused behavior tests (`.local/dec6-rnw-operations-nav-tests.log`): exact
frozen financial replay, cross-context isolation, CSV mapping / preview-before-
apply, Analytics card order / uncertainty, bottom-positioned Flagged Tickets,
CSV/money/UTF-8/map/period invariants, and canonical invoice uncertain-payment
ledger readback without duplicate writes, vendor site-detail readonly card order, camera UUID/online eligibility routing, crew replay controls/actual exported ping rows, unresolved finance retention after authority revocation, and preservation of edited late-fee values after a failed save/server refresh.

These tests deliberately mock native controls to exercise page behavior. They
are **not** evidence of actual Windows rendering. Actual RNW bundle/native host
compile, installed Windows UI inspection, branding/fonts/spacing, and native
picker/print/save dialogs require the coordinating host/runtime verification.

Full ticket detail is assigned to the business-page owner. Mapping dispatches
native site-detail, camera and recorded-crew-route components; the coordinating
owner owns the outer App/host route allowlist. No generic detail placeholder is
claimed as parity. The map uses the already-established Mapbox static raster
provider and native marker/control overlays, rather than adding another map
dependency. Camera playback is delegated by UUID to the context-bound host,
which obtains a fresh authorized HLS descriptor and uses the existing FFmpeg
native frame player; signed playback URLs are not passed to JavaScript.
Actual stream playback remains a runtime verification item. QR print sends the
actual image data URI to native structured-document printing, rather than an
HTML document or a text-only substitute.


## Durable recovery scope correction

Financial recovery storage uses the shared stable `useAdmin().recoveryKey`
(API origin, user, vendor/partner, and active membership scope). It does not use
`contextKey`, whose per-process nonce correctly guards stale requests but cannot
identify a journal after restart. Billing's in-memory attempts map uses the same
stable scope. Request guards, cache keys, and transient cleanup retain
`contextKey`; async writes capture their original stable journal key before
awaiting host calls.

The two actual operations secure-storage consumers are `BillingPayroll.tsx`
and `Invoices.tsx`; all get/set/remove calls were checked. A changed account
scope clears the displayed pending operation without deleting or reusing the
previous company's journal. A new process nonce with the same stable scope
restores the exact original financial payload/operation ID, or canonical invoice
readback protection. The restart regression reloads the Billing module so its
in-memory map is empty, proving recovery comes from durable storage.

Focused recovery run: 14 tests passed, including process-nonce changes and
company isolation (`.local/dec6-rnw-operations-recovery-tests.log`). No external
business writes were used.


## Operations file-selection lifecycle

The only operations picker consumer is the local CSV reader in
`ImportExport.tsx`. It copies/parses selected UTF-8 bytes into the preview rows,
then releases the native selection in `finally`, including cancellation after a
selection, read errors, parse errors, and context changes. A cancelled picker
without a selection has no handle to release. Replacement/discard/application
use only the copied rows, so no native bytes remain pinned between CSV stages.
No operations upload/finalization retry depends on the released local CSV handle.
The picker is synchronously locked during a read to prevent overlapping picks.

The existing preview/apply test asserts release after successful CSV copying.
A small failure-path regression performs 17 replacement selections against a
mock of the host's 16-concurrent-handle limit and verifies every handle is
released, no capacity accumulates, and no API write is sent. The focused suite
passed all 15 tests (`.local/dec6-rnw-operations-file-lifecycle-tests.log`).


## Selected visitor navigation

Mapping preserves the canonical web `/visits/:id` saved-visit detail route,
which the host now delegates through its narrow numeric-visit allowlist.
It does not substitute Gate history's current-shift/station-filtered record
lookup for older saved visits. Full visitors log uses the supported retained
`/gate/history?siteId=:id` workspace directly. The Site-detail regression opens
an older saved visit and asserts its exact ID, the site's full-log destination,
and no mutation. Latest focused run: 15/15 passed
(`.local/dec6-rnw-operations-nav-tests.log`).

## Release verification follow-up

The coordinator inspected all ten native pages and linked detail views in the isolated Windows host; see `.local/rnw-native-visual-census.json`. Source12 corrected report metric clipping/duplicate labels, compacted ticket status rows and restored inline filter controls. Actual native inspection confirmed full report amounts, status-row expansion, and paired Billing fields that stack at560px. The operations behavior suite passed15/15 after the final shared layout edits (`.local/rnw-viewport-operations-tests.log`). Physical provider transactions and cross-monitor scaling were not tested; final host/package observations are maintained in the native host audit.
