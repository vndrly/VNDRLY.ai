# Operator source collection

Research date: 2026-10-30 (America/Chicago). No application or production data changed.

## Preserved service sources

- Aramco, Drilling & Workover supplier opportunities: 11 explicit published service groups. This is explicitly non-exhaustive.
- Bharat Petroleum Corporation Limited (BPCL), Category for Registration - Refinery: all 112 activity rows from the official Word document.
- BPCL, Categories of Works for Registration (Other Than Refinery): 167 description activities across the source's category tables. Broad category headings remain context rather than extra service records.

BPCL is Bharat Petroleum Corporation Limited, not BP plc. These documents are genuine operator procurement service/category lists, not priced AFE service masters. None supplies AFE account mappings, rates or verified billing units; none establishes a 5,000-service count.

The original DOC and HTML bytes are preserved unchanged in originals/. sources.json records URLs, SHA-256 hashes, byte counts and UTC retrieval timestamps. The original BPCL supplier page also remains in originals/bpcl-vendors.html and contains links to both documents. DOC text and table-row JSON files are derived extraction aids. Original documents retain publisher rights; public accessibility does not assert a redistribution license.

## Extraction and normalization

extracted-services.csv holds 290 exact source activity labels with original document and locator. Source codes are blank because these lists did not provide codes. The row indexes used by normalization.json and verification.json are zero-based data indexes, excluding the CSV header.

normalization.json explicitly includes 270 source records and holds 20 ambiguous/catch-all records. There are 253 distinct generic labels within this operator subset after synonym consolidation; the parent master must still deduplicate against other source sets. Bundles remain bundles. Narrow and broad scopes are not assumed equivalent. Maintenance/AMC labels receive the equipment/system context from their source table headings. Vehicle-brand examples are removed from generic names while the original wording remains preserved.

verification.json documents ten spread checks against reopened original DOC table rows and preserved original HTML; all passed. This is sample extraction verification, not proof of semantic completeness of every row.

## Named-operator research boundaries

ExxonMobil's official supplier guide confirms a catalog download workflow for agreement service numbers (SMCs), but no public agreement catalog was acquired. Direct PDF retrieval failed; the web-search guide evidence from the parent conversation is not represented as a preserved original catalog. Shell's official sourcing page was preserved but is not a service catalog. BP's supplier-resources download failed. These leads are recorded in research-leads.json and contribute no fabricated master rows.

ONGC's public vendor registration portal advertised detailed published service categories, but direct retrieval failed certificate verification. No bypass was attempted and no ONGC rows were added.

No claim is made that a complete ExxonMobil, Shell, BP, Aramco or BPCL internal catalog was obtained.
