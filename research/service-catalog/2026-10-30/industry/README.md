# Industry classification research

Two publisher-hosted PDFs are preserved unchanged under `originals/`. `sources.json` records URLs, retrieval timestamps, SHA-256 hashes, and source limitations.

## What these sources are

- Achilles Global Energy, version 1.0 (2022): supplier qualification classification. The guide explicitly says codes are categories, not a bill of materials. Extracted level-three services in section 3, PDF pages 58–78. Level-four keywords are not promoted into standalone invented services. Sections 1/2/5 (goods and equipment) and section 4 (mixed packages) were not incorporated.
- SEQual version 6 (November 2022): supplier qualification classification based on a UNSPSC subset. This is the PDF currently linked by the publisher's Resources page at https://www.sequal.co.uk/buyers/resources/. Initial V4 and alternate V7 download URLs returned 404; the live linked V6 was preserved instead. The PDF says codes may change and the online code browser is authoritative for current registration.

Neither source is an operator-specific AFE cost-code master, negotiated billable line catalog, or price book. No prices, units, buyer adoption, or AFE relationships were inferred.

## Outputs and review

- `extracted-services.csv`: 693 distinct source-code records (350 Achilles, 343 SEQual), excluding labels containing the whole word Other. Original labels and page locators retained. Additional options/keywords were not exploded into new service names.
- `raw-service-categories.csv`: source service rows before Other filtering.
- `normalization.json`: review decisions keyed by source ID, locator and source code. 654 included candidates; 39 excluded umbrella headings, equipment/institution labels, fees, or insufficiently specified service labels. Parent catalog builder must apply these dispositions.
- Original-source hierarchy matters. Engineering, maintenance, installation, inspection and decommissioning services with similar labels remain distinct. Generic labels use source category qualifiers where needed. Explicit synonym/spelling mappings include fracturating/fracturing, NDT, powder coating, rail cargo, intermodal cargo, marine consultancy, and accounting audit.
- `achilles-geometric-audit.csv` is an intermediate diagnostic, not the approved extract. Its nearest-anchor text may contain wrapped-label spillover. The approved CSV applies reviewed corrections in `finalize.py`.

PDF page numbers are one-based file page indexes, not printed footer page numbers. Achilles printed numbering is offset by one in the services section.

Validation: source-code uniqueness across all 693 approved extracted records passed; no unbalanced parentheses; every label's tokens occurred on its cited page. Visually inspected Achilles PDF pages 59 and 72; page 59 verifies wrapped engineering labels and page 72 verifies the long geological evaluation label. Inspected complete extracted page text around section boundaries and reviewed every extracted Achilles service label. SEQual table extraction retains the distinct code/name columns and does not merge the Additional Options column. No claim of an exhaustive semantic equivalence audit across all possible external catalogs is made.

## Reproduction

Run `extract.py`, then `finalize.py`, then `validate_extraction.py` using Python with pdfplumber. No application database or production data is touched. PDFs must remain at the preserved paths. Text snapshots and rendered sample pages are retained as extraction-review evidence.

## Rights

Publisher copyrights remain intact. Public download availability is not a redistribution license. Originals are preserved locally for this research; extracted data uses factual service labels/codes rather than proprietary narrative. This research does not grant permission to republish the complete source PDFs or market the source taxonomy as VNDRLY-owned.

### Scope refinement after combined-master review

Reviewed all generic names against source category context. Twenty-one additional mappings in `scope-review-changes.json` qualify otherwise ambiguous engineering, consultancy, maintenance, and installation labels, or merge explicit synonyms for pipeline transportation and asset integrity management. Labels already stating their concrete action (repair, construction management, drilling, testing, etc.) were not blanket-prefixed merely because of a broad category heading.

Nitrogen unit engineering remains separate from oilfield nitrogen execution services. SEQual page 27 was visually inspected: codes 71123001 (management and provision) and 71123002 (management and operation) are separate original entries, retained distinctly. Original source labels/files and row counts were not changed by this refinement.
