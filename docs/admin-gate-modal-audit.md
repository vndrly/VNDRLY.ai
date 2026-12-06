# Admin and Gate modal consumer audit — 2026-12-06

This companion audit records source inspection of individual consumers beyond the shared shell audit. The exhaustive source declaration list is [modal-surface-inventory-2026-12-06.md](modal-surface-inventory-2026-12-06.md). That list is a census, not browser evidence. Work Hub consumers are recorded separately in [work-hub-modal-audit.md](work-hub-modal-audit.md).

## Concrete consumer fixes

- Assume Watch previously replaced loading, fetch failure, calendar mismatch, stale-watch, area error, action error, saved discrepancy and pending-outcome content with empty fragments in its web markup. The existing nativeState wording now also appears as readable web status/error panels; retry uses the existing refetch. The editor shell has zero duplicate padding, a padded scrollable summary and a wrapping footer.
- Arrival, visit and historical record details surface fetch failures and loading when their existing `showNotices` flag permits them; linked-run errors are visible. Historical values no longer force dark gray on the dark surface. Explicit definition-list/photo-grid rules support long notes, identifiers and crossing photos on narrow viewports.
- Handoff edit card and textarea had explicit white/pale backgrounds with black text despite dark modal chrome. They now use the approved dark palette with visible keyboard focus.
- Plate/state picker depended on inactive utility strings for its flex layout, search, list rows and dark palette. Its custom popover now has explicit dark command/list controls, 40px choices, 44px close, scroll bounds and selected state. Existing query, ordering, value and focus-restoration handlers remain intact.
- Reports dialogs are explicitly scoped because their content is portaled out of the reports page. Audit JSON, history/detail tables, CSV preview errors and undo overlap warnings receive explicit spacing, horizontal/vertical scrolling, dark surfaces and readable colors; wide dialogs can use their intended desktop maximum widths.
- Pricing used a fixed arbitrary `140px 140px 100px` utility grid with no narrow-screen behavior. Explicit flexible columns now stack below 480px. Vendor AFE row and approval AFE input layouts also have explicit grids and narrow fallback.
- Square-logo crop stage had only an inactive `h-72` class and therefore could have no usable crop area. It now has explicit relative positioning and a 288px/42dvh bounded stage. Notification email preview iframe likewise has an explicit 480px/60dvh height.

## Consumer-by-consumer review

Every named variant below was inspected at its source consumer, including its body control markup, conditional branches, action placement and existing stylesheet/shared primitive route. Shared dialog fixes provide readable palette, title/header, 44px logo, input geometry, bounded body scrolling, footer and menu styling. Those shared fixes are owned by the coordinating agent, not duplicated here.

| Source | Variants checked and disposition |
| --- | --- |
| `pages/admin-service-mappings.tsx` | Confirm service mapping; shared alert shell |
| `pages/admin-vndrly.tsx` | Add VNDRLY Employee; name/email/role form uses shared control rules |
| `pages/bills-to-pay.tsx` | Mark paid; payment method/amount/reference/date/note controls |
| `pages/catalog.tsx` | Add/edit service via nested CatalogForm; CSV import preview/error list; remove item |
| `pages/dashboard.tsx` | Pass direct assignment with reason |
| `pages/field-employee-detail.tsx` | Remove photo; remove employee/open sessions; add note |
| `pages/field-employees.tsx` | Remove employee; EmployeeDialogContent staff creation/edit wrappers |
| `pages/invoice-detail.tsx` | Forget accounting push; send; payment; credit; reminder; shared fields/footer cover each variant |
| `pages/notification-preferences.tsx` | Expiry warning email preview; explicit bounded iframe |
| `pages/partner-detail.tsx` | Add/edit work type/service; edit organization/profile/logo; add/remove/edit company contact; add note |
| `pages/partners.tsx` | Add partner form |
| `pages/portal.tsx` | Check-out confirmation with job details |
| `pages/reports.tsx` | Audit detail and raw JSON/retry chain; OpenAccountant connection; QuickBooks export preview; 1099 backfill confirmation; bulk cleanup; retention edit; bulk mapping apply |
| `pages/reports/bulk-actions-history.tsx` | Filtered history and cleanup audit table; undo overlap confirmation; filtered snapshot details/download/actions |
| `pages/reports/csv-import-preview.tsx` | CSV summary/errors/changes/apply preview; warning colors and scroll containers |
| `pages/site-location-detail.tsx` | Reactivate/deactivate/remove site; expand assignments; add service assignment; direct assignment; cancel assignment; catalog conflict confirmation |
| `pages/site-locations.tsx` | Add location with geocode/map/photo/radius; edit radius |
| `pages/ticket-detail.tsx` | Deny invite; reverse funds; reverse dispersal; cancel job variants; disperse funds/method/reference/note/payment proof; rate and approve; kick back tracking; unlock tracking; mark awaiting payment; find another vendor sheet |
| `pages/tickets.tsx` | Authorize new ticket and vendor selections; reverse funds; bulk reverse |
| `pages/vendor-catalog.tsx` | AFE site list; explicit row layout |
| `pages/vendor-detail.tsx` | Organization edit including logos/contact/address; service pricing edit; explicit responsive pricing row |
| `pages/vendors.tsx` | Add vendor fields |
| `components/account-actions.tsx` | Reset password via EmployeeDialogContent; suspend/reactivate confirmations |
| `components/accounting-export-hub.tsx` | Summary-chip drilldown values |
| `components/assistant-panel.tsx` | Consult V / V window, composer and controls; existing assistant-specific layout preserved |
| `components/bulk-login-upload-dialog.tsx` | CSV/template/preview/result table; existing explicit bulk upload stylesheet |
| `components/certifications-section.tsx` | Add/edit credential, dynamic qualification fields/date/uploads; credential renewal wrapper |
| `components/change-password-modal.tsx` | Required password change/sign-out; shared header/body fix owned by coordinator |
| `components/crew-time-section.tsx` | Add roster member; check-in crew; correct session timestamps/reason |
| `components/dashboard-stat-card.tsx` | Mini-card record drilldown |
| `components/define-staff-roles.tsx` | Add/edit roles flyout; existing role editor rules |
| `components/employee-dialog-content.tsx` | Shared staff/credential wrapper; coordinator owns dark body and shared geometry |
| `components/first-login-language.tsx` | Initial language selection |
| `components/foreman-schedule-pick-dialog.tsx` | Ticket chooser/cards and nested ScheduleTicketDialog |
| `components/gate-arrival-details.tsx` | Run facts, loads, timeline, linked records; details/error fixes above |
| `components/gate-assume-watch-flyout.tsx` | Watch review, handover, discrepancy, pending retry; concrete empty-fragment fixes above |
| `components/gate-coverage-map.tsx` | Manage/create Gate flyout delegates to GateCreateCard; coordinator owns that form |
| `components/gate-daily-billing-panel.tsx` | Ticket review; start/close/invoice period dialogs; nested estimate and existing billing form content |
| `components/gate-handoff-desk.tsx` | Shift note edit; dark card fix |
| `components/gate-history-record-details.tsx` | Gate crossing facts and linked photo viewer; readable values and notices |
| `components/gate-incident-report.tsx` | Branded incident sheet and incident composer |
| `components/gate-log-stat-card.tsx` | Mini-card record list |
| `components/gate-map-pin-flyout.tsx` | Add/edit pin; coordinator fixes error handling |
| `components/gate-profile-notifications.tsx` | Away reply settings; nested WorkHubAwaySettings form |
| `components/gate-ticket-estimate.tsx` | Ticket estimate/terms/service fields; coordinator fixes error handling |
| `components/gate-visit-actions.tsx` | Edit/undo checkout; coordinator fixes error handling |
| `components/gate-visit-details.tsx` | Visit facts/photos/run links; explicit media and error rules |
| `components/hotlist-bid-dialog.tsx` | Place/update/preview bid |
| `components/hotlist-section.tsx` | Post job; direct award; create ticket; Admin post; job particulars; remove job |
| `components/managed-subcontractor-employees-card.tsx` | Remove worker; contractor creation; contracted employee profile |
| `components/map/recent-trip-detail-dialog.tsx` | Trip/GPS/geofence record, shared grid and scroll shell |
| `components/notification-send-to-dialog.tsx` | Recipient picker/search, existing explicit Send To stylesheet |
| `components/notifications-modal.tsx` | Category tabs/notification content/settings; existing popup stylesheet |
| `components/onboarding-account-created-dialog.tsx` | Account creation acknowledgement |
| `components/org-members-card.tsx` | Add member; transfer owner; remove variants; edit staff/role/password |
| `components/partner-vendor-approvals-card.tsx` | Approve vendor/EULA/AFE; catalog diff; revoke; explicit AFE row fix |
| `components/plate-state-picker.tsx` | Custom command popover; concrete styling fix above |
| `components/platform-eula-modal.tsx` | Custom task-dialog content, logo/header/agreement/footer; explicit platform stylesheet |
| `components/poster-preview.tsx` | QR/poster preview and export/share actions |
| `components/profile-catalog-training.tsx` | Credential edit fields via EmployeeDialogContent |
| `components/profile-licenses.tsx` | License editor dynamic fields/date/document via EmployeeDialogContent |
| `components/public-askv.tsx` | Custom public V panel; existing explicit public styles |
| `components/refer-to-vndrly-dialog.tsx` | Referral kind/company/recipient detail form |
| `components/schedule-ticket-dialog.tsx` | Schedule date/duration/crew/presets; conflicting schedule confirmation/list |
| `components/site-safety-reactivate-dialog.tsx` | Safety-event review and mandatory reactivation note |
| `components/square-logo-crop-dialog.tsx` | Image crop/zoom/confirm; explicit stage height fix |
| `components/staff-enrollment-control.tsx` | Enrollment invitation/link flyout |
| `components/staff-profile-dialog.tsx` | Shared staff profile, roles/access/photo; existing explicit editor stylesheet |
| `components/ticket-voice-entry.tsx` | Voice transcription/review/photo input |
| `components/vendor-managed-subcontractors-card.tsx` | Inline worker revoke `alertdialog`; remains inline and preserves confirmation actions |

## Validation boundary

No database changes or mutations were run by this audit. No new dependencies or architecture changes. Work Hub focused regressions passed (3 files/7 tests); final web typecheck, release checks and rendered validation are owned by the coordinating release. This note records source review and concrete changes without claiming every state was opened in a browser.


## Final interactive feedback cross-check

Restored error/status text hidden by empty fragments in the following interactive
consumers: supervisor recovery roster and uncertain recovery; gate entry plate-state
validation; map historical-time validation; map fullscreen/location/pin actions;
gate activate/deactivate confirmation; pin share recipient lookup/send result;
equipment reveal lookup/retry; scheduled-watch confirmation/conflict/contact result;
watch reassignment operator lookup and uncertain result; offline device-log storage
failure; handoff signing/edit/note/photo/save freshness; billing setup/action errors
and invoice lookup; report export/email result (honoring `showNotices`).

Errors use existing translated domain code formatting or contextual friendly
messages. Technical transport exceptions are not shown. Empty count and decorative
loading placeholders were left alone. Existing visibility and notice flags remain.
No tests were started concurrently with the full web run. Relevant suites for the
coordinating rerun: gate-change-over, gatekeeper, gate-handoff-desk,
gate-map-time-control, gate-coverage-map, gate-map-gate-status, gate-map-pin-share,
gate-map-reveal-equipment, gate-my-watch-schedule, gate-watch-summary,
gate-offline-saved, gate-daily-billing-panel, gate-billing-invoice-card and
gate-report-toolbar.


Read failures are also distinguished from empty results in arrivals/departures/
visits, area traffic (honoring `showStatusMessages`), map coverage/activity,
shift-note search and recent notes, coverage contacts, radar and watch timeline.
Recognition crop/photo failures show the existing capture-failed message. These
changes restore existing error conditions only; loading/empty-result placeholders
remain silent. Additional affected suites: gate-arrivals-panel, gate-area-traffic,
gate-map-activity-panel, gate-shift-notes-list, gate-recent-shift-notes,
gate-staffing-contacts, gate-watch-radar, gate-watch-timeline, gate-recognition-photo.

Final stubbed-save smoke follow-up: `pages/gatekeeper.tsx` still discarded the
shared check-in/check-out error through an empty fragment. The existing
`plainGateError` feedback now renders as `role="alert"` with
`data-native-entry-error` in the active entry or activity card. This keeps the
message outside the other card's hidden/inert subtree and inside the fullscreen
card. Check-in drafts and failed checkout visits remain available for retry.
Focused regressions verify sanitized HTTP failures, meaningful refusal reasons,
the native harness marker, visible ancestry in both contexts, no false guide
completion, and no offline save after a server refusal. Gatekeeper, Gatekeeper
voice, and export-pill suites passed: 3 files, 78 tests
(`.local/dec6-gate-save-feedback.log`). No broad suite was rerun for this fix.

Secure-area smoke follow-up: `GateAreaTraffic` owns the routed Gate log's action
handler. Its formerly empty action result now displays sanitized failure alerts
with the native error marker, successful status feedback, and explicit offline
or view-only permission reasons. `showStatusMessages` still suppresses these
notices when requested. A real handler regression verifies HTTP 500 feedback,
retained visitor row, and a successful second checkout attempt; guard and
suppressed-notice tests also pass. No offline-journal behavior was added.
`GateChangeOverPage` now displays friendly load and sanitized action errors in
both dashboard and history contexts; the history offline notice is visible,
while the dashboard retains its existing handoff offline notice.
`GateCreateCard` now distinguishes failed authorized-site and existing-gate
lookups from empty data, and sanitizes its save error. Its existing unauthorized
empty-site behavior is preserved. The final residual fragment scan found only
loading, empty-result, and success-only fragments in the remaining Gate save
consumers. Focused evidence: 131 passing tests in the four unaffected suites in
`.local/dec6-gate-feedback-final-focused.log`, followed by all 42 dashboard tests
passing in `.local/dec6-gate-change-over-feedback.log` after the dashboard-specific
notice adjustment (173 tests total).
Website typecheck also passed (`pnpm --filter @workspace/vndrly typecheck`, `.local/dec6-web-feedback-typecheck.log`).
