# Service catalog and commercial handshake

Vendors select services from **Your services & rates → Service Catalog** and save their advertised prices. Search includes the name, definition, category and alternate names. These selections create capabilities and missing partner associations without replacing negotiated partner rates. Partner-specific catalog names, prices and historical IDs remain intact.

Partners expand a catalog service, select a site and compare matching vendors. Company names open a public business profile with published offerings. The profile projection excludes tax identifiers, billing details, private compliance documents, staff and precise service-base coordinates. Eligibility still checks coverage, capacity, credentials, compliance and explicit relationship restrictions.

The offer freezes its scope, schedule, price, unit, currency and billing rules. Either party can propose a price/conditions counteroffer. A vendor proposal requires partner approval before the vendor can accept. Revisions check current authority, version, expiry, catalog terms and eligibility. Acceptance records the signer/time, creates an immutable service agreement snapshot and a tracking ticket, and notifies the counterparty. The accepted agreement appears in the catalog inbox and vendor Partner Approvals card. This does not grant blanket access or certify company compliance.

## Vocabulary maintenance

Catalog saves/imports classify immediately. Unchanged copies of an already mapped definition reuse its mapping; altered scope is not normalized away. Configured AI matching uses names, definitions, inclusions/exclusions and aliases. Without a calibrated activation threshold, AI results propose reviewable associations rather than silently activating them. Platform administrators use `/admin/service-mappings` to review, create distinct concepts or manage aliases. Renaming a master concept retains its former name as an alias. Approved mappings associate published vendor rates to matching partner demand.

Set `SERVICE_MATCHING_ACTIVATION_THRESHOLD` only after evaluation of the intended vocabulary. `SEMANTIC_SERVICE_MARKETPLACE_ENABLED=true` also opts into scanning historical catalog rows; normal save/import classification works unless explicitly disabled. Explicit organization/site capability flags remain supported; otherwise the completed marketplace is enabled. An explicit `VITE_SEMANTIC_SERVICE_MARKETPLACE_ENABLED=false` hides its web controls.

## CompanyGo and MidCon repair — 2026-10-30

`artifacts/api-server/scripts/repair-catalog-handshake.ts` defaults to a rollback-only dry run. `--apply` performs the approved narrowly scoped repair for MidCon, FieldGo, FleetGo, GateGo and Flywheel, Warwick, GasGo. It preserves existing mapping decisions and aborts on drift; no table reset or historical rewrite is used.

The applied repair created 63 canonical concepts, 68 alternate names, 231 active mappings, 15 vendor capabilities and 19 partner service-price associations. MidCon's $950/day Flywheel rate remains unchanged. Warwick lacked a gatekeeping demand row; the repair added it and linked MidCon's advertised rate, without fabricating a Warwick contract. A verified MidCon service area was derived from its existing geocoded base and operating radius. Unverified sample-company coordinates were not represented as newly verified geocoding.

Protected before/after hashes matched for all tickets, existing legacy prices, company relationships and employee rows. A repeat dry run created no additional concepts, aliases, mappings, capabilities or rates. FleetGo/GasGo's existing `auto_unapproved` compliance state remains unchanged; selecting a service does not approve a company.

No new table/column migration or external dependency is required. Negotiation history is versioned inside the existing job offer commercial snapshot; immutable acceptance snapshots remain the billing source. Do not run shared-database acceptance tests or send real contracts as test fixtures. Unit tests cover negotiation/authority/stale-version rules; actual selection SQL was exercised inside a transaction that was rolled back.
