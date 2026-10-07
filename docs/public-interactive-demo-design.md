# Public interactive VNDRLY demo — proposed design

## Outcome

The public website offers Demo as Vendor and Demo as Partner. Visitors enter immediately, without credentials, and can freely explore and perform fictional work through the normal interface and Ask V. One fictional vendor and one fictional partner form the reusable baseline. Each visitor receives an isolated session copy; the baseline is permanent, visitor changes are temporary.

This is a proposed new subsystem, not a deployed feature or a change to canonical demo credentials. Existing internal demo accounts and real customer organizations are excluded.

## Session boundary

Use a dedicated demo environment with a versioned fixture and per-session organization namespace. Resolve the authenticated demo session to that namespace on every request. Never derive access from a client-supplied organization identifier. Normal role checks still apply. Session role switching is limited to fixture identities inside that namespace. Demo sessions cannot access production tenants, platform administration, real accounting connections, or existing private ChatGPT grants.

Create a fresh session on first entry. Resume the same session on refresh. Provide Start over and End demo. End demo immediately revokes access; inactivity and absolute expiry also revoke it. Discard only that session's changes through a separately scoped retention process. Never reset, restore over, or reseed the live database. Closing a tab is unreliable, so expiry must not depend on a browser unload event.

## Complete fictional baseline

- Fictional partner and vendor branding, profiles, service catalog, prices, approved relationship, non-binding demo agreement, compliant fictional documents, and explicit Gate contractor assignments.
- Sites, gates, stations, maps, visitors, authorized personnel, active visits, shift history, handoffs, notes, coverage, and qualified backup staff.
- Administrator, office/accounting, field employee, foreman, gatekeeper, and gate supervisor identities with coherent memberships and selected-site access. Role switching illustrates access differences without granting platform-admin authority.
- Tickets across acceptance, travel, arrival, on-site work, review, submission, approval, awaiting payment, paid, kickback, denial, and cancellation. Field lifecycle and office status remain coherent. Include parts, labor, fictional wages, photos, proof, and audit trails.
- Work Hub channels, messages, crews, tasks, calendar, schedules, meetings, meeting history, sample transcripts, files, forms, approvals, and attention items.
- Inventory availability, custody, overdue equipment, condition, transfers, maintenance, and fictional history. Fleet is labeled according to its actual backend availability; prerecorded motion is explicitly simulated.
- Fictional invoices, expenses, reports, payment records, Hotlist opportunities, bids, staffing, certifications, onboarding examples, and exceptions ready for evaluation.

Dates are relative to session start so schedules, upcoming meetings and overdue work remain meaningful. Fixture validation must detect expired compliance, missing relationships, inconsistent ticket states, broken references, and unusable role assignments before publishing a fixture version.

## Ask V and external effects

Reuse normal tools against the demo namespace. Scheduling a fake meeting and creating a fake ticket must produce saved demo records and readback. Retain ordinary confirmations and audit behavior. Replace outbound SMS, email, calls, payment transfers, accounting synchronization, and notifications to external recipients with a visible simulated outbox. Seeded audio/transcripts, camera feeds and GPS are labeled sample data. Do not claim real recording, tracking, money movement, or delivery.

Use per-session limits on AI requests, uploads, storage and concurrent work. Retain free navigation when the AI allowance is exhausted. No real personal information is required; warn against uploading it and expire any visitor uploads with the session.

## Entry and evaluation

Keep Request a guided demo as a separate public option. Inside the interactive demo, offer optional examples such as create and complete a ticket, check a vehicle in and out, schedule a meeting, review payment, and locate overdue equipment. A persistent Demo label explains that changes are fictional. Signup preserves an optional exploration summary, never silently promotes fictional records into a real organization.

## Required verification

Two concurrent visitors cannot see or change each other's records. Vendor/Partner switching stays within the same session. Cross-session and production record IDs are rejected. Refresh resumes the session; start over creates fresh baseline state; expired sessions cannot execute tools. Ask V saves and reads back ticket, Gate, meeting and inventory changes. External-effect traps prove no real delivery or transfer occurred. Background compliance checks keep a complete valid fixture approved, including Gate-only operational staff. Anonymous creation and AI use are rate-limited and observable. Verify actual public entry, navigation and workflows before calling the demo launched.
