# Operator ticket and catalog research

Researched December 13, 2026. Scope: public Flywheel Energy, Warwick Energy/Investment Group and Mach Resources material, supplemented by identifiable industry examples. Research only: no catalog, pricing, customer account or database records changed.

## What was actually found

| Operator | Verified public evidence | Not obtained |
| --- | --- | --- |
| Mach Resources | Official supplier FAQ with ticket/invoice requirements and separate BCE-Mach legal-entity billing routes | Complete service/item catalog, negotiated price book, accounting-code dictionary, actual approved customer ticket |
| Flywheel Energy | Official vendor billing contact; company recruitment post describes matching invoices, field tickets and purchase orders and checking AFEs/GL coding | Verified ticket template, full service catalog, actual code dictionary or negotiated rates |
| Warwick | Public corporate site; searches for Warwick-Jupiter and Warwick Energy did not produce a verified operator ticket/catalog | Verified public ticket form, item catalog, GL/cost-code dictionary and current price book |

Failure to find a public document does not establish that it does not exist. Search results for unrelated Warwick industrial suppliers, UK institutions, flywheel equipment and generic catalogs were excluded. No authenticated supplier portal was entered and no company was contacted.

### Mach: concrete acceptance requirements

Mach specifies one invoice per job, signed field tickets where applicable, complete supporting documents, service dates, work/product descriptions, well/property information and applicable project/AFE identification. Field signatures and subsequent electronic financial approval are distinct. Its FAQ says requirements can vary by charges. The page separates BCE-Mach entities: do not automatically use a group brand as the invoice recipient or assume every listed historical entity is the correct current customer.

Source: [Mach supplier FAQ](https://machnr.com/vendors/).

### Flywheel: workflow corroboration, not a catalog

The company’s public AP recruitment post describes matching invoices against field tickets and POs and verifying AFE/GL coding. This supports retaining those relationships; it does not publish the codes or prove which software every business unit currently uses. The official contact page provides vendor billing routing, but contains inconsistent spelling in email text; confirm routing through the established customer relationship before using it.

Sources: [Flywheel company post](https://www.linkedin.com/posts/flywheel-energy-llc_flywheel-energy-activity-7433249436014817280-LO25), [official contact page](https://www.flywheelenergy.com/contact).

### Warwick: retain the paper evidence, label the unknowns

The official corporate site did not supply a usable public catalog in this search. The user-approved MidCon invoice packet remains our direct historical Warwick billing example, documented separately in `field-ops-paper-reference-crosswalk.md`. Its customer names, stamps, AFE allocations and historic charges must not become a current operator-wide catalog or pricing agreement by inference.

Source checked: [Warwick Investment Group](https://warwickinvestmentgroup.com/).

## Useful real-world reference beyond the three targets

Cenovus publishes a supplier guide updated June 1, 2026, including illustrated field-ticket creation, correction and approved-ticket-to-invoice workflows. It distinguishes service PO, material PO and non-PO paths. Supplier products/services must be configured in its catalog. Its examples are training illustrations, not published market rates or catalogs for our target operators. This is a useful acceptance-flow reference; Cenovus-specific rules should not silently become universal VNDRLY rules.

Source: [Cenovus OpenInvoice supplier guide](https://www.cenovus.com/-/media/Project/WWW/docs/suppliers/invoicing/OpenInvoice-submission-guidelines-for-PO-and-non-PO-invoice-process), especially pages 4, 7, 13–20 and 32–35.

Enverus documents an actual catalog/price-book import contract: unique supplier accounting part number, matching product/service description, UOM, rate, effective/expiry dates, pricing comments and a preserved existing agreement detail identifier. A blank rate represents a variable rate. This gives us a defensible import shape, but no operator’s actual catalog data.

Source: [OpenContract PriceBook template](https://help.ba.enverus.com/openinvoice/supplier/Content/Appendix/OCPB-PricingTemplate.htm).

Its PO documentation separately identifies item/service detail and accounting allocations such as AFE, cost center and major/minor/subcode. This is evidence for preserving distinct identifiers rather than using a single interchangeable code.

Source: [Enverus purchase-order data](https://help.ba.enverus.com/openinvoice/buyer/Content/OpenOrder/PO/PO_Overview.htm?TocPath=OpenOrder%7CPurchase+Orders%7C_____0).

## Recommended VNDRLY conformance

This is a proposed mapping, not a claim of completed end-to-end behavior:

| Layer | Meaning | Preserve |
| --- | --- | --- |
| Master service | Shared meaning used for discovery and capability matching | VNDRLY stable concept/code, title, definition, inclusions/exclusions |
| Vendor item | What that supplier actually sells | Original supplier code, exact title/description, UOM and supplier ownership |
| Customer catalog item | What the buying legal entity recognizes | Customer item code/title, entity, source/version and approved equivalence |
| Commercial agreement | What this vendor may bill this customer | Agreement/line identity, unit/rate/currency, effective dates and conditions |
| Job allocation | Where the charge belongs | Site/well, job, PO/line, AFE, cost center and GL coding |
| Performed work | What happened and was accepted | Dated quantities, time, evidence, signer, revisions and invoice-line lineage |

An AFE is not a service identifier. A vendor part number is not automatically the customer’s code. Similar labels do not prove equivalent scope, UOM or pricing. Keep source codes as strings, preserving leading zeros and punctuation. Proposed AI matches require review; preserve the source row and rejected/ambiguous matches.

Current source inspection confirms useful foundations: `canonical_services` carries definitions; `work_types` has partner ownership and `partner_catalog_code`; `service_mappings` provides reviewed/versioned associations; vendor capabilities and partner-specific offers retain units, prices and effective periods. This establishes schema support, not proof that every ticket/import/export uses it correctly. In the inspected vendor-capability schema there is no dedicated supplier item-code field. AFE/GL allocation and original external line identities require their own verified path; do not overload the master code or unstructured notes to hide that gap.

## Materials needed for exact operator conformance

For each actual contracting legal entity, obtain an authorized export of its accepted supplier price book/product-service list and coding dictionary, plus one accepted ticket/invoice pair and one returned example with its rejection reason. Include PO/non-PO distinctions, required backup/signatures, valid UOMs, agreement dates and allocation rules. Existing MidCon exports are preferable to reconstructing these from web snippets.

Import into a staging/review view first: retain source/document/version and original codes, validate duplicates/UOM/date overlaps, show proposed canonical matches, approve explicitly, then snapshot the applicable agreement and coding on performed-work lines. Historical tickets must retain their original interpretation after catalog edits. No replacement or deletion of existing catalogs is authorized by this research.

The immediate design implication is a simple worker interaction backed by rich records: choose the job/service once, accumulate work and proof, then review/sign/submit. Office mapping supplies the customer codes; the worker should not need to memorize an accounting chart. V and ChatGPT should call the same validated operations and return the same saved record identifiers.

## Follow-up: supplier-guide and public lookup investigation

The deeper search found a public [Enverus Trading Partner Resources directory](https://help.ba.enverus.com/workbench/Content/Print%20and%20Screen/ScreenOnly/Trading%20Partner%20Resources.htm). It links actual buyer-provided lookup spreadsheets, not merely blank templates. None of the listed partners is Flywheel, Warwick or Mach. The directory includes Courser GL/cost-center/AFE lists and Enercapita subfeature lists. Its warning about frequent updates makes source date and retrieval date essential.

Two original XLSX files were downloaded and inspected locally, with SHA-256 hashes and raw cell-preserving JSON in `.local/operator-catalog-research/`:

| File | Worksheet rows, including headings/blanks | Classification and observed examples |
| --- | --- | --- |
| [Courser GL master](https://help.ba.enverus.com/workbench/download_content/qr_Courser_GL_ACCOUNTS_MASTER.xlsx) | 399 | Accounting chart; workbook says June 23, 2022, directory labels August 9, 2022. Major `9910`, minor `114`: SAFETY; minor `119`: SCADA MONITORING; minor `121`: EQUIPMENT RENTAL. |
| [Enercapita subfeature master](https://help.ba.enverus.com/workbench/download_content/qr_Enercapita_SubFeature_Master.xlsx) | 444 | Subfeature/account-range reference; directory labels May 13, 2026. `125`: EQUIPMENT RENTALS, account range `9910`–`9910`; `205`: EQUIPMENT RENTALS, range `9920`–`9920`; `218`: SAFETY SERVICES, range `9920`–`9920`. |

These are real published reference values, not current target-operator service records. Row counts are not counts of distinct services. The same label under different accounts demonstrates why title-only matching is insufficient. No rows were imported into VNDRLY.

The [Price Book/Supplier Catalog template specification](https://help.ba.enverus.com/openinvoice/supplier/Content/Appendix/PB-SupCatalogTemp.htm) adds important non-price fields: Service Category, Service Description, Part #/Item ID, Purchase Category, Item Master, detail comments and units. Purchase Category is specifically documented as the product/service code used by POs and B2B tickets/invoices. Preserve these columns separately; a single generic `code` column would obscure which identifier it contains.

The [Workbench Data Lookup instructions](https://help.ba.enverus.com/workbench/Content/Supplier%20Invoicing%20Guide/Using%20Data%20Lookup.htm) confirm that the buyer uploads lookup values/descriptions and enables supplier searching. Enverus directs data corrections to the buyer. This proves a supported customer-provided lookup path, not a universal public OpenInvoice catalog or an entitlement to every customer's data. Workbench and OpenInvoice documentation describe related but distinct product paths; do not assume an identical menu in a particular customer's account.

[ARC's December 2024 supplier guide](https://www.arcresources.com/wp-content/uploads/2024/12/ARC-OpenTicket-Submission-Guidelines-December-2024.pdf), pages 13 onward, explicitly describes suppliers entering their own products/services in Corporate > Product/Service Catalog. That confirms supplier-owned catalog content rather than an automatically supplied universal service list. Its PO ticket flow can prepopulate coding. ARC-specific requirements are examples, not rules for Flywheel or Warwick.

### What we can capture now, and what is still missing

Captured: verified field definitions, source URLs, two real accounting lookup files, original cells and file hashes. Still missing: any verified Flywheel/Warwick/Mach service-item dataset and any verified catalog export capability in MidCon's actual supplier account. Documentation of XLSX templates does not itself prove that account has a bulk export action. No public unauthenticated catalog-download API was established in this investigation.

The next concrete data source is MidCon's authorized supplier account: inspect its own Product/Service Catalog and buyer-shared catalog/contract/PO references read-only, then use an offered export/download or request the corresponding non-price file from the buyer. Ask for **supplier-facing product/service identifiers, purchase-category/item-master values, titles, descriptions, units and code mappings**, rather than only a price book. Include contracting entity and version. Do not infer a full catalog from a few invoice lines, generate invented operator codes, or enumerate a private endpoint.

`docs/field-ops-catalog-source-intake.csv` records an empty intake header for this acquisition. It contains no invented catalog entries. Rates are intentionally absent; optional commercial data remains separate.
