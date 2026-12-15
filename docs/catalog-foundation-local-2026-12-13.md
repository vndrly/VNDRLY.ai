# Catalog foundation: local implementation checkpoint

User steering: product/service catalog first; Field Ops and improved ticket lifecycles after; MidCon integration later. All work remains local. No shared catalog records were imported, deleted or remapped. No publication was requested for this batch.

## Implemented

- The existing partner CSV importer accepts both our headings and the documented supplier-template headings. OpenContract's Part # / Description / Units layout is accepted too. Spreadsheet sheets must currently be exported to UTF-8 CSV for product upload; direct XLSX ingestion is not implemented.
- All source bytes, hash, original cells, source row and resulting record IDs remain in the existing transactional import audit. Identifier columns remain separate. Supplier codes are not automatically assigned as buyer codes. Leading zeros and punctuation remain strings.
- Reused buyer/supplier codes with different names, conflicting source headings, conflicting scope and accounting-sheet headers are rejected or flagged for review. Existing records are not overwritten. Same-title multi-SKU/unit variants currently require review; the importer does not silently merge them or invent alternate names.
- Vendor import creates vendor capabilities rather than buyer work types. Original supplier identifiers and units persist on the capability's catalog-source evidence. No price, offer, job or invoice is fabricated. Vendor source downloads/history use current vendor-admin authorization and company scope.
- Partner import creates partner-owned work types. Source units and other identifiers remain in the import audit; the existing work-type schema does not have dedicated unit/item-master columns. This remains an explicit integration gap before those values can be treated as operational billing defaults.
- Supplier imports call the existing capability classifier; partner imports use the existing saved-work-type classification path. Existing active canonical mapping/eligibility rules still govern matching. An imported code does not itself authorize a match, assignment or job award.
- Shared import UI shows descriptions, units, distinct identifiers and conflict reasons. Fullscreen retains the same local report/draft. Source buttons measure 32px, title measures Inter 17px/22px, bold; actual served fullscreen inspected after correcting global style overrides.

## Sources opened

Two public Enverus-linked XLSX files were decoded cell-by-cell into `.local/operator-catalog-research/*.rows.json`. Original files and hashes are retained there. They are Courser accounting and Enercapita subfeature references, not complete supplier inventories and not Flywheel/Warwick data. The source-backed distinctions are in `field-ops-operator-catalog-research-2026-12-13.md`.

## Validation evidence

- 67 distinct focused API/service-matching tests passed across final runs, including vendor source isolation and route authorization.
- Two real PostgreSQL tests passed in newly created, retained database `vndrly_7d4d1b9a07e94a7eb74b62b2e520f5de_test`: concurrent supplier import retry and non-mutating partner preview/code collision.
- Two import UI tests passed: source preservation, detailed preview, fullscreen state retention and supplier endpoint selection.
- EN/ES locale parity passed. Final website and API typechecks passed. API build and canonical local service refresh passed. The rebuilt API preview was exercised through the actual served page with example data: zero created records and one expected code conflict. Final evidence is tracked in `.local/catalog-implementation-state.json`.

## Remaining catalog and Field Ops work

This is a working import foundation, not a completed catalog/Field Ops rebuild. Remaining: full master-catalog consolidation/review UX, operational access to all external identifier variants, multi-SKU service representation, approval of real service definitions, and persisted customer-specific requirements. No full target-operator dataset has been obtained.

For the subsequent ticket work, retain the existing office-status and field-lifecycle axes. Bind the applicable catalog/version and required proof to performed-work records; do not let a later catalog edit rewrite a completed ticket. Distinguish supplier item, buyer item, accounting allocation, work evidence, field acknowledgment and financial approval. Source examples support PO and non-PO intake, itemized quantities/units, original ticket numbers, supporting documents and correction reasons; operator-specific requirements must remain scoped. Visit/camera evidence and vendor-job ticket association still need completion and validation. No H2S readings, thresholds or operational sign-offs have been invented from invoice examples.
