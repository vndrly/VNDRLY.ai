# V/Win Admin and form audit

The user rejected the .6 WPF Admin implementation and explicitly selected React Native for Windows, then narrowed conversion to Admin only while retaining formatting. The .7 implementation therefore replaces those Admin cards/forms with RNW 0.85 Fabric. Existing WPF shell, Ask V, calls/media, Work Hub and Gate remain unchanged. The old .6 WPF screenshots and 73 integration checks are historical evidence only, not proof for this conversion.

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

Accepted source 14 `f41372362efb06b7cb2ece88fe268681ea89ac54`, workflow run 47715776024, compiled successfully. Every native runtime hash was checked before fixture launch and in the verified installer payload/layout. Actual inspection covered all ten retained Admin pages plus ticket/invoice/site/crew/camera details. The receipt is `.local/rnw-native-visual-census.json`; it does not certify every data-dependent modal branch or live provider action.

Final actual inspection passed narrow 560x700 dialog sizing, live 560→980→560 resizing, nested Discard dismissal followed by a new Import selector, keyboard focus/text input, field/action baselines and the bottom Subscriptions/Manage Groups flow. The selector remained inside Admin. Evidence: `.local/rnw-final-native-visual-proof.json`. Transparent-shell menu/dialog ordering, focus return, move/resize/minimize/restore and modal hide/restore passed; observed DPI was 96. Final native teardown and normal process exit 0 are recorded in `.local/vwin-rnw-probe-candidate14-auto-layered-toolbar/proof/process-exit.json`.

Superseded candidates 12/13 exposed stale dimensions and stale native-modal parenting respectively; their packages must not be used for release. Accepted source 14 uses the measured Admin viewport and the SDK stable island-HWND binding. Its fresh private installer/update ZIP passed payload/layout/hash/version checks; see `.local/vwin-rnw-candidate14-package-release-proof.json` and the host audit for precise compiler provenance. Publication and actual installation belong to `.local/release-state.json`, not to these build assertions. Probes performed no production business writes and did not change the installed user application or shared database.