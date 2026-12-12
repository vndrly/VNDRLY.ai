# iOS, web and V/Win parity review — December 12, 2026

Scope: iOS changes since December 6 (`c3971a15^`), including the nine files
subsequently saved in `3a2baf89`. Git history and the current source were used
instead of an assumed changelog. Publication evidence belongs in the release
ledger; this document describes the source comparison, not release completion.

| Changed area | Web and V/Win counterpart | Result |
| --- | --- | --- |
| Workhub Dashboard, compact task rows, task creation | `work-hub/home.tsx`, `dashboard-tasks.tsx`, existing task flyout; V/Win hosts this web workspace | Removed the old Today/Shifts arrangement, retained Communications and Tasks, added the manager task trigger and refreshed summary counts after saves. |
| Site Security, embedded map, shift history and Site Log | `pages/gatekeeper.tsx`, shared map, history and note components; V/Win hosts the Site Security web workspace | Added the missing embedded sections and log expansion/close controls, with the selected post retained. |
| Gate Dashboard and watch/handoff relocation | `pages/gate-change-over.tsx`; V/Win Site Security workspace | Dashboard retains workday/site selection and supervisor recovery. Watch and handoff controls are available at Site Security. The V/Win top shortcut is labeled Site Security and opens `/site-security`; the old `/gate` and `/gate/change-over` URLs redirect there. Existing reviewed assumption and signing handlers are reused. |
| Site Activity, watch roster, On Call, radar and notes | `gate-map-activity-panel.tsx`, `gate-watch-summary.tsx`, `gate-activity-card.tsx`; V/Win shared Site Map | Ported the activity arrangement, app-presence counters, working roster, contacts and note access. Replaced native placeholders with functional existing components. V/Win native map now has a Site Activity action opening the same shared activity workspace; its existing native map controls remain available. |
| Map time and fullscreen controls | Shared web Gate map and native Windows map/time controls | Existing time, selection, map layers and fullscreen capabilities retained; web now rejects future historical times like iOS. |
| Ticket status/actions, tracking details, proof, GPS/CSV, audit, log and attachments | Web ticket components and native RNW `TicketPage*`, `ticketProof`, `ticketSocial`; Windows visit map | These changes already have corresponding controls from the week's ticket releases. No replacement ticket workflow added. |
| Employees, vendor profile, services/rates and tracking Admin pages | Web Admin pages and RNW `Employees`, `VendorProfile`, `ServicesRates`, ticket components | Existing role, catalog, coverage, credential, group and subscription capabilities retained. Fixed authentication isolation in the new iOS Admin cache. RNW already scopes its cache to its Admin context. |
| Search type menu, dates and record destinations | Web Work Hub search; V/Win Work Hub search | Existing web dropdown and date filters already match the iOS capabilities. |
| Communications search, unread/attention, conversation actions | Web communications workspace; V/Win native communications and shared conversation tools | Existing search, attention, history and conversation tools retained. |
| VNDRLY/U cards, personal/company scope, progress and resume | Shared web training/library pages; V/Win hosts those pages | Matching updates already landed in `65e64ffc`; retained instead of duplicating them. |
| Header Ask V, page spacing and navigation | Web portal/page chrome and Windows shell Ask V | Kept each platform's existing chrome and the shared workspace destinations. Phone-specific keyboard, picker and microphone implementations remain native. |

Code review fixes:

- Replaced the redundant, unscoped iOS Admin memory cache with React Query keys
  bound to the authentication generation. Same-session reopening remains cached;
  another sign-in cannot inherit the previous session's results.
- Reused the reviewed watch-assumption flow, including its operation receipt
  recovery, instead of the new shortcut's untracked write. Watch errors are shown
  and pending operations disable another assumption.
- Removed hardcoded watch/on-call zeroes and empty Assign, radar and note content
  from the new native Site Activity rows.
- Require an explicit null operation receipt before retrying an uncertain watch
  assignment on web and iOS. A missing receipt remains unknown.
- Matched the consolidated Site Security destination and slim iOS navigation. Product Gate/Gatekeeping labels become Site Security; physical gates, roles, station names and machine identifiers remain gates. Removed panels stay removed; persistence boundaries remain tested through existing authenticated APIs. Site Security deep links validate site and station against authorized options.
- Reproduced late initial map framing overriding an explicitly selected person; automatic framing now preserves an existing camera command, with a late-coverage regression check.
- Fixed the iOS profile company-switch destination from the removed change-over route to Site Security.
- Preserved V crossing, watch and scheduling tools and the crossing-specific system instructions on canonical web/mobile Site Security routes; existing role filters remain in place.
- Updated matching plugin guidance to use Work Hub Calendar for future schedule responses instead of the retired My Watch panel.
- Invalidated task summary queries after creation and removed obsolete dashboard
  reads after relocating its cards.

Focused checks cover cache isolation and late responses, actual roster/contact
and note records, assignment commands, existing uncertain-watch recovery,
check-in/out behavior, map behavior and dashboard task creation. Full ordered
pre-ship checks and save-stubbed browser smoke are recorded separately. Physical
iPhone and employer-device visual acceptance are not claimed by source tests.

V/Win uses the existing Windows CSS for its embedded Site Security and Work Hub documents, including shared cards, fields, actions and flyouts. Host document flags are scoped to the V/Win WebView; normal browser and iOS styling remains platform-specific.

Consistency rule: the existing Windows stylesheet loads once from the application entry point and applies to every host-marked V/Win document, including deep links and client-side route changes. Pages no longer opt into Windows styling via a route allowlist. Old installed hosts carrying only the existing embedded flag receive the same stylesheet.

John selected the Daily market bulletin as the final V/Win card reference: exact WindowControlsBackground/CompanyBrandBrush, 1px border, 12px corner radius, 16px padding, 18px semibold card heading and compact 30px controls. Native Admin and hosted shared cards use this same treatment; the host supplies its actual brushes rather than a separately invented gradient.

The canonical web/Windows destination is `/site-security`; `/gate`, `/gate/change-over` and `/work-hub/site-security` preserve query/hash and redirect to it. The main Site Security navigation and heading use the eye icon. Voice entry/review and public offline-shell scopes include the new destination. Physical gate map/log record URLs and server identifiers remain compatible.
