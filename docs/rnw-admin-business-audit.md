# RNW selected-company Admin business pages — 2026-12-06

Scope: selected-company Admin/Vendor Portal, rendered with core React Native for Windows components in the retained V/Win shell. Global VNDRLY platform administration is outside this port. Work Hub, Gate, Ask V, media and the iOS Admin stand-in are unchanged by these business page files. No new UI dependencies were added.

## Source census and page structure

| Page | Native cards and workflows ported from current web |
| --- | --- |
| Vendor Dashboard | Onboarding, Workday, direct work offers, grouped ticket journeys/detail/history/approvals/invoices, safety, Hotlist bid review and recent activity. Profile shortcuts use canonical selected-company routes; ticket/invoice links use canonical numeric detail routes. Retained Work Hub destinations delegate to the existing host. |
| Vendor Profile | Actual company/square logo Images, bordered company details and multiline About Us, business/tax/address fields, operating area, ratings/reviews, transcription policy, current/former partner approvals and grouped services/pricing. Edit, server match confirmation, uploaded/cropped branding, EULA, Teams/Slack OAuth/disconnect native dialogs, partner details and remove-company confirmation. |
| Services & Rates Catalog | Grouped catalog/search/partner filter, selected services and editable exact-decimal prices/units/currency/notes, recommended services, missing-price warnings, per-site AFE, enabled semantic marketplace capabilities, coverage, matching demand, partner rates, offer review/accept/decline and accepted-job shift tickets. |
| Employees | Compliance/roles card grouping; finance role assignments; Administrative Team and ownership/access confirmations; Staff Positions, Field Crew, Drivers and Gate teams; profile/access/account enrollment/login, certification/license/training evidence forms, bulk CSV login and subcontractor hours actions. Subscriptions remain above Manage Groups at the bottom of this page. |
| Ticket Detail | Canonical tracking detail linked from Admin, status/lifecycle/facts, selected submitted proof revisions and Proof-to-Pay packet, recorded labor finalization, field/Gate evidence, site visit GPS/mileage map, notes/attachments, line items/tax, crew roster/sessions/labor/tasks, scheduling/qualifications/weather, comments/mentions/history, flags/nudges, transitions/unlocks, lifecycle/review/payment confirmations and structured native print. |

Source references: current web vendor-dashboard.tsx/vendor-detail.tsx/vendor-catalog.tsx/field-employees.tsx/ticket-detail.tsx and owning web components, canonical API routes/schemas, and pure shared proof/tax/exact-decimal helpers. This census records implemented workflows; it is not a claim of pixel-identical Windows rendering or of every action having been exercised against a real account.

## Safety and refresh behavior

Staff profile, ticket finance/labor and marketplace operations preserve original reviewed bodies and operation IDs in company-scoped secure host storage. Stable recovery keys include API origin, actor, company and membership; transient host context nonces remain transport guards. Restart tests use a new nonce with the same recovery key, and verify different-company isolation. Uncertain results keep immutable retry bodies and locked sensitive fields. File selections have explicit replacement/discard/close/completed-pipeline release, without releasing bytes needed for unresolved operations.

Ticket reads poll every 30 seconds only while mounted and without busy/uncertain/draft-sensitive actions. All registered detail reads refresh together without unmounting forms. Access/rate-limit responses (401/403/429) stop automatic reads until manual refresh; polling performs no writes.

Subscription review correction: only exact HTTP400 `subscription.invalid_fields` and HTTP409 `subscription.version_conflict` clear the frozen rejected request. The API parses invalid fields before service execution; version conflicts precede INSERT/UPDATE and the service rolls back. Version conflicts fetch and display the canonical record for a new review. Network/server failures and operation conflicts retain the original request. Regression tests verify invalid renewal date rejection restores editing/Cancel, canonical version2 is used after conflict, and unknown-result retry remains unchanged.

Ticket print review correction: printing now explicitly supplies the host-supported `heading`, `subtitle`, `paragraphs`, `columns`, `rows`, `totals` and `footer` schema. Output contains ticket facts, proof completeness, labeled selected submission revision/digest/evidence counts, submitted/current notes, effective line amounts and calculated subtotal/tax/total. No raw nested ticket object or HTML is sent to the printer.

## Observed verification

Focused component suite: **30/30 passed**, `.local/rnw-business-functional-tests.log` (15:01 local). Own business TypeScript check passed, `.local/rnw-business-typecheck.log`. Component tests mount actual page modules using mocked core-native/shared controls and in-memory API/secure-store/host seams. They verify card grouping/order, canonical catalog/login/certification payloads, role/permission boundaries, explicit confirmation, proof revision headers, immutable retries and restart recovery, canonical receipt-before-write handling, file lease ordering, polling/draft guards and the three review regressions above. They do not prove Windows/Fabric layout, actual OS printer output, speech, OAuth provider completion, camera/GPS hardware or production transactions.

Runtime probe input prepared: `.local/rnw-business-api-fixtures.json` (duplicate alias `.local/rnw-business-probe-fixtures.json`) contains **74 exact GET paths** with synthetic vendor2000000003/user2000000001/membership2000000002, representative company/partner/service/employee/subscription/group/ticket/proof/social records. Preparing these files performed no HTTP requests. Actual Fabric probe execution and installer/publication evidence belong to the host/release owner.

Residual verification: inspect actual Windows page/modal formatting, images/crop interactions, scrolling and keyboard behavior using the host probe; inspect physical printer dialog/output and provider callbacks only in explicitly appropriate test environments. No real business API writes, provider emails or speech-provider calls were performed for this component validation.

## Release verification follow-up

The coordinator inspected all ten native Admin pages and linked ticket, invoice, site, crew and camera detail views using the isolated Windows fixture host. `.local/rnw-native-visual-census.json` records the page-by-page observations and limitations. Representative Profile, Staff and Invoice forms were opened without business saves. Source12 compact ticket rows and inline filters were inspected, including expanding a status row. Its narrow Profile dialog exposed a stale-window-dimensions issue; source13 replaces that sizing input with the measured Admin pane. Final host/package evidence is maintained in the linked native host audit.

After the shared layout corrections, the business suite passed30/30 again (`.local/rnw-viewport-business-tests.log`). These observations supplement the source/workflow audit; they do not assert that every data-dependent form branch or live provider transaction was exercised.
