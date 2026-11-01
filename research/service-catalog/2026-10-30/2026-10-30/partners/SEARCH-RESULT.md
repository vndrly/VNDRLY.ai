# Existing partner catalog search

User clarification during this research: the previous catalog was a quick boilerplate created to build around before the required services were known. This confirms its exclusion from source evidence; it is preserved only as reference for replacing the assumptions.

Research date: 2026-10-30 (America/Chicago).

No authentic partner-provided service catalog original was located in the VNDRLY.ai workspace during this search. This does not establish that the user's catalogs do not exist elsewhere or that no partner has authentic entries in the application.

## Search performed

- Enumerated tracked and ignored files, including nested worktrees, excluding dependency folders and Git internals.
- Checked PDF, CSV, XLS, XLSX, XLSM, ODS, TSV, DOC, DOCX, JSONL, and archive filenames.
- Searched catalog/import/seed references in docs, scripts, API scripts, and database schema.
- Checked local JSON/text filenames containing catalog/work_types references. Release payloads contain copies of application code; demo snapshots are not authentic source catalogs.

## Evidence and exclusions

- `docs/list-one-catalog-report.md`, section Verification and remaining gaps: states "Real customer catalogs are still pending as requested." This is historical implementation documentation, not proof of today's database contents.
- `artifacts/api-server/scripts/migrate-partner-owned-catalogs.sql`, INSERT INTO work_types: copies global work types to every partner using partners CROSS JOIN work_types. Consequently partner ownership is not proof that a service originated in that partner's real-world catalog.
- `scripts/list-one-browser-smoke.mjs`, catalogItems: Warwick/Flywheel Gatekeeping rows are hard-coded browser fixtures. Excluded.
- `scripts/go-ecosphere/provision.ts`, WORK_TYPES provisioning and synthetic compliance snapshot: demo material. Excluded.
- `.local/warwick-rbdms-wells.csv`: well/location inventory, not a service catalog. Excluded.
- `docs/examples/training-quiz-template.csv`: training template, not a service catalog. Excluded.

No database was queried or changed. No partner catalog was fabricated or represented as recovered. Zero rows from local partner sources are contributed to the generic master. The existing original partner files, when located, can be preserved and mapped as additional sources without replacing the public-source research.

## Connected SharePoint / OneDrive search

The connected SharePoint search succeeded for `catalog`, `catalogue`, `"rate sheet"`, `Warwick`, and `Flywheel`. The first two returned one relevant workbook plus application-code exports; the remaining three returned no files. A further service/spreadsheet-filter query returned no files. These results are limited to files exposed by this connector and its search index.

The original `Drilling Location Vendor and Service List.xlsx` was downloaded from the user's OneDrive and preserved byte-for-byte in `originals/`. The workbook is a multi-vendor overview that explicitly describes estimated market pricing. It includes no verified operator publisher or upstream catalog citations in the extracted contents. It is therefore **preserved but excluded** from the evidence-backed master; its existence alone does not prove its entries came from authentic partner catalogs. It may be useful for later comparison once provenance is established.

Original URL: https://elerick-my.sharepoint.com/personal/john_elerick_com/Documents/Desktop/Drilling%20Location%20Vendor%20and%20Service%20List.xlsx
SHA-256: a3478acb04cb110857dd381dc4fa7924d796150d8a512294698c562d5ffe2f4e
Bytes: 7147
OneDrive modified: 2026-04-13T00:38:52Z
