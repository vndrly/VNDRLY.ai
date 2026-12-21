# Shared service catalog and commercial handshake

**Goal:** Implement John's approved master-catalog, vendor selection/pricing, partner discovery, offer/counteroffer/acceptance flow and repair CompanyGo and MidCon/Flywheel/Warwick service associations.

**Architecture:** Extend the existing canonical services, aliases, versioned mappings, vendor capabilities, scoped prices, marketplace eligibility and immutable job-offer acceptance records. Preserve partner vocabulary, legacy IDs and historical records. Use existing React, Express, PostgreSQL and Drizzle; no new dependencies.

## Constraints
- No release requested for this change. Preserve unrelated local mobile changes and Services & Pricing ordering.
- Shared database: read-only diagnosis first, narrowly scoped transactional repair, before/after invariants and audit. Never replace approved relationships or infer a negotiated rate for Warwick.
- Published default prices are discovery prices. Existing negotiated partner rates take priority. An accepted offer approves only its recorded service/scope/terms, not blanket company compliance.
- Explicit catalog selection can map to the selected canonical concept; uncertain/new AI classifications remain reviewable. Preserve reviewed decisions and wording history.
- Existing dark branded flyouts, compact rows, mini-card action buttons and phone layout.

## Implementation sequence
1. Master catalog search over names/definitions/aliases; saved vendor selections and advertised prices; tests for semantic boundaries and price precedence.
2. Transactional master selection and downstream partner-price association; maintain associations on classified partner catalog imports. Wire vendor and partner catalog screens without build-time hiding.
3. Versioned counteroffers using existing offer snapshot JSON, preserving source rate and history; stale/version/authority/expiry/idempotency tests. Offer acceptance records the agreed revision and creates its ticket.
4. Catalog review UI for proposed/new vocabulary and alias preservation. Compact offer inbox for both parties with negotiated terms and scoped accepted-service records.
5. Review/apply named CompanyGo/MidCon association repair, bootstrap curated generic definitions and explicit lineage mappings; audit unchanged tickets, approvals and negotiated prices.
6. Run focused suites and batched type/locale checks; inspect authenticated served catalog and repair readbacks. Report actual results and remaining limitations.
