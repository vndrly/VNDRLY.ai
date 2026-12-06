# V/Win Admin and form audit

The user rejected the .6 WPF Admin implementation and explicitly selected React Native for Windows, then narrowed conversion to Admin only while retaining formatting. The .7 implementation therefore replaces those Admin cards/forms with RNW 0.85 Fabric. Existing WPF shell, Ask V, calls/media, Work Hub and Gate remain unchanged. The old .6 WPF screenshots and73 integration checks are historical evidence only, not proof for this conversion.

## Retained navigation and pages

Dropdown order: Work Hub, Gate Ops, Vendor Dashboard, Vendor Profile, Services & Rates, Employees, Mapping, Ticket Tracking, Billing & Payroll, Analytics, Import & Export, Reports, Sign Out. Employees contains Subscriptions and Manage Groups. Ticket Tracking ends with Flagged Tickets. Separate Visitors, Groups, Subscriptions, Flagged and Admin Gate Log entries are removed. Legacy links are explicitly aliased or delegated to their existing destination rather than silently rendering Profile.

| Native Admin surface | Owning RN source and companion audit |
| --- | --- |
| Vendor Dashboard | `src/admin/business/VendorDashboard.tsx` |
| Vendor Profile, logo/About/ratings, company and provider forms | `src/admin/business/VendorProfile.tsx`, business companion files |
| Services & Rates Catalog and marketplace workflows | `src/admin/business/ServicesRates.tsx`, business companion files |
| Employees, Subscriptions and Manage Groups | `src/admin/business/Employees.tsx`, business companion files |
| Mapping, site/crew/camera drilldowns | `src/admin/operations/Mapping.tsx`, operations companion files |
| Ticket Tracking, Flagged Tickets and full Ticket Detail | operations tracking and business detail files |
| Billing & Payroll; canonical invoice list/detail | operations billing and invoice files |
| Analytics | `src/admin/operations/Analytics.tsx` |
| Import & Export | `src/admin/operations/ImportExport.tsx` |
| Reports | `src/admin/operations/Reports.tsx` |

Paths above are relative to `artifacts/vwin-admin-native`. Detailed feature/API coverage and synthetic checks are maintained in [business audit](rnw-admin-business-audit.md) and [operations audit](rnw-admin-operations-audit.md). The title remains “Services & Rates Catalog”; Analytics has its plain title without an added description. Platform accounts without a selected vendor receive a company-context message, rather than incorrect vendor content.

## Form treatment and host

Shared RN primitives render dark cards, labels, inputs, selectors, status pills, icons and actual RNW Modal controls. The company logo is an actual native Image, with protected image resolution performed in WPF. Profile formatting follows the web logo/About/ratings layout instead of raw property rows. Existing provider artwork is reused. Business and finance actions retain server permission/version rules, confirmation and uncertain-command recovery. No Admin HTML or WebView is used.

The native DLL runs on the WPF owning UI thread through public ContentIsland APIs. The ordinary host uses a child window; the actual transparent glass shell uses an anchored owned native pane. The private authenticated bridge retains the encrypted desktop session in WPF. See [native host architecture and evidence](vwin-react-native-admin-host.md) for lifecycle, packaging and transport boundaries.

## Actual verification checkpoint

Candidate10 `aa2e7bf1ec1e7551d88f680eed836ba755ccd7bd`, workflow47710755218, compiled successfully. Every runtime file hash was verified before fixture launch. Actual inspection confirmed Vendor Profile cards and its Edit modal; fixture requests performed no network/business writes. An in-process dispose/reopen cycle succeeded with fresh native HWNDs and repeated fixture reads; resize and hide behavior passed for the ordinary host. The existing managed WebView wrapper type still loads after native Admin initialization.

All ten pages, detail routes and modal formatting are undergoing actual transparent-shell visual census. Profile logo alignment and modal viewport sizing refinements were found and are pending the next bundle. Final popup/modal ordering, cross-monitor DPI, installer and publication checks remain outstanding; this document does not claim completion. The user’s running .6 app and shared database have not been changed by these probes.