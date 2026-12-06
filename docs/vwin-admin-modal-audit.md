# V/Win native Admin and form audit

Reviewed against the retained vendor Admin web navigation on December 6, 2026. Admin page content is rendered by WPF controls and authenticated API calls. It is intercepted before the embedded web workspace; native Admin navigation does not scrape a browser menu. Existing Work Hub and Gate Ops entry points retain their established behavior.

## Navigation inventory

The dropdown order is Work Hub, Gate Ops, Vendor Dashboard, Vendor Profile, Services & Rates, Employees, Mapping, Ticket Tracking, Billing & Payroll, Analytics, Import & Export, Reports, Sign Out. Groups and Subscriptions are embedded under Employees. Flagged Tickets uses the canonical flag endpoint and appears at the bottom of Ticket Tracking. No standalone Visitors, Groups, Subscriptions, Flagged, or Admin Gate Log entry is added.

Platform accounts without an active vendor company receive an authorized company-membership selector. They are not represented as having a vendor context. An account with no vendor memberships receives an explicit context message.

## Native page and form inventory

| Page | Native controls and operations | Owning source |
| --- | --- | --- |
| Vendor Dashboard | Typed ticket/site metrics and navigation actions | `AdminAnalyticsDesk.cs` |
| Vendor Profile | Company/contact/address/tax/brand fields; duplicate-name review for platform admins; image chooser, PNG sizing, logo upload/removal | `AdminDesk.cs`, `WorkHubApi.cs` |
| Services & Rates Catalog | Search, selected services, valid rate units, price/currency/notes, complete selection save | `AdminDesk.cs` |
| Marketplace services | Capability wording preview/create/edit, qualifications/capacity/default price, company and capability service radius, matching demand and partner commercial terms, offer review/decline/accept with version and acceptance idempotency | `AdminMarketplaceDesk.cs` |
| Employees | Native existing roster/profile/access editor, followed by Subscriptions and Manage Groups | `AdminEmployeesDesk.cs`, `StaffingDesk.cs` |
| Subscriptions | Native assigned-employee selector, amount/currency/interval/category/purpose/renewal/status create/edit; versioned update | `AdminEmployeesDesk.cs` |
| Manage Groups | Create/name edit, member/owner roles, add/remove members, archive/delete | `AdminEmployeesDesk.cs` |
| Mapping | Native coverage map entry, site data, managed gate selector, gate create/location/name edit, Windows location, topology/destinations, retirement | `AdminMappingDesk.cs`, existing `GateMap*.cs` |
| Ticket Tracking | Native loaded-ticket search, details/create, assigned site service selection, description/notes, note creation, flags, charges, status-specific decisions; canonical flagged card | `AdminTicketsDesk.cs`, `AdminDesk.cs` |
| Billing & Payroll | Invoice/payroll draft forms, supported invoice actions and outside payments/refunds, payroll approval, grants, explicit higher-impact confirmations, retained uncertain command recovery | `AdminFinanceDesk.cs` |
| Analytics | Period selector, typed metrics, attention record actions, work-stage counts, invoice aging bars, monthly created/closed bars, customer/site/service grouping, delivery evidence | `AdminAnalyticsDesk.cs` |
| Import & Export | Native CSV chooser/parser/mapping/preview/apply, saved import history, export job/status/download and authorized audited datasets | `AdminFinanceDesk.cs` |
| Reports | Native report/date/year selectors, supported previews and official downloads, accounting connection/mapping/item actions and electronic delivery consent | `AdminFinanceDesk.cs` |

## Form treatment

- Native cards have a consistent inset, rounded edge, dark surface, wrapped headings, and vertical scrolling.
- Text fields use the existing `GlassInput` resource with compact padding and a 40-DIP minimum height. Selectors use the existing dark `MapChoice` resource and the same minimum height. Buttons reuse `GlassButton`.
- Every generated text field and selector has an accessible name and visible label. No form relies on placeholder-only labeling.
- Scoped native checkbox styling fixes black text on the dark Admin and Staffing surfaces. This was observed in a rendered native screenshot, corrected, and recaptured.
- Existing `GlassWindow.xaml` edits were preserved. No global replacement of the existing window treatment was performed.
- Close, refresh, and Admin navigation stay outside the scrollable form content. Switching to Calendar, Work Hub, or the Trestle Board clears the native Admin overlay.

## Save and context boundaries

Opening native Admin pages performs reads only. Writes occur through explicit native controls. Preflight checks compare both the server company/account and the captured local session identity before sending a write. Successful 204 responses, including clear-ticket-flag, are accepted without JSON parsing. Finance retains the exact frozen payload and operation ID after an uncertain result and refuses changed commands until the original operation resolves. Server permission/version checks remain authoritative.

Logo uploads use an anonymous HTTPS client for the signed upload URL; the VNDRLY bearer token is not sent to storage. Finalization checks that the local API token did not change during upload. Existing company data and notification holds are not modified by validation.

## Verification evidence

- Full native C# compilation passed using the existing compiler/reference/resource list, including all new partials and the preserved XAML.
- `installer/test-admin-pages-integration.ps1` loads the actual application assembly, builds its real WPF surfaces, and replaces only HTTP transport with an in-memory handler. All 73 checks passed against the packaged `2026.12.06.6` application, including every retained native page, no WebView creation, exact dropdown order, no saves from opening pages, selected-service save shape, subscription draft controls, canonical flagged count, 204 flag clearing, session change before write, retained uncertain payment/refund replay, report format/download contracts, finance role selection, vendor mapping scope, site-service loading, gate administration selection, vendorless company context, and overlay close.
- Native page screenshots were captured under `.local/vwin-admin-check/admin-pages`; the catalog and finance screenshots were visually inspected.
- Additional focused finance/report checks are recorded in `native-admin-finance-audit.md`.
- The full C# and Go worker build, installer/update ZIP packaging, and isolated installer payload/layout checks passed. Final local proof is `.local/vwin-installer-2026.12.06.6/package-proof.json`; source and application hashes are recorded in `.local/vwin-admin-release-evidence.json`.

These checks do not claim live provider authorization, actual payment/provider execution, or exhaustive data-dependent parity for every legacy report and site configuration. External payment/payroll provider limitations remain the same as the server advertises. No validation saves touched the shared database; synthetic transport never opens a network socket.

## Native distribution

The next application/package version is `2026.12.06.6`. Build and package through the existing `artifacts/vwin-desktop/build.ps1` and `installer/build.ps1`. The public `release.json` must continue referencing verified assets until the new installer and update ZIP are published and read back; hashes and URLs must describe those exact files. Packaging does not embed a Git HEAD value. The release coordinator records the final source commit and publishes the matching release/tag, then updates the verified public manifest. A local build is not a published or installed update.

