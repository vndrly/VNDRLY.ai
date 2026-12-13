# Partner ticket tracking and payment routing investigation

Investigated 13 December 2026. This is a research finding and proposed direction, not a claim that a new routing engine or external integration is implemented. No partner was contacted, no invoice was sent, and no business records were changed for this investigation.

## Finding

Keep VNDRLY's ticket number as the operational identity. Treat the existing lifecycle as the user's acknowledged placeholder, not a constraint on the real-world design. Build its replacement around evidenced operator workflows, preserving historical records and useful evidence capture rather than preserving inadequate status behavior. The common process is recognizable across operators, but legal entities, coding, routing, document requirements and submission channels vary. Do not hard-code one universal stamp or infer commercial approval from field activity.

The immediate proposed UI is a Partner selector beside Partner Tracking Number. On an existing ticket, the partner should default from its site and must not silently reassign ownership. In a global lookup, a partner filter disambiguates reused external numbers. Preserve references as text: `0001` must stay `0001`. VNDRLY ID and a matching partner reference should reach the same authorized ticket page. Multiple matches must show a chooser rather than silently opening one. Access checks must apply before returning search results.

## What the supplied PDF actually shows

Source: `C:/Users/JohnElerick/Desktop/MIDCON NOV 15.pdf`, all four pages visually inspected. It is scanned imagery with no extractable text.

| Page | Supplier invoice | Amount | Routing evidence |
| --- | --- | --- | --- |
| 1 | 3935 | $12,800 | Bill-to Warwick Partners III, LP; stamp Warwick-Jupiter LLC; AFE 26DC0022; Pinchers of Power well/lease; cost code; amount; company representative; signature; stamped 15 Nov 2026 |
| 2 | 3936 | $10,350 | Same bill-to and stamped entity; AFE 26DC0021; another Pinchers of Power well; similar stamp fields |
| 3 | 3934 | $8,480 | Same bill-to and stamped entity; AFE 26DC0027; 50 Dollar Bill well; similar stamp fields |
| 4 | 3907 | $5,261 | Supplies invoice associated with four AFEs: 26DC0028, 26DC0027, 26DC0022, 26DC0021. Handwritten equal-per-well allocation appears to be $1,315.25 each, which reconciles to $5,261. |

Handwritten code characters and representative spelling require confirmation before transcription into production. The typed lease text and stamp differ on page 1; page 4 also needs reconciliation of its typed AFE list against the stamp. Keep the original document and a review trail instead of silently choosing one reading.

These are supplier invoices bearing approval/coding stamps. Numbers 3935/3936/3934/3907 are explicitly labeled invoice numbers, not demonstrated partner ticket tracking numbers. AFE values are expenditure references, not ticket IDs. There is no explicit tax jurisdiction or control-center field in the stamp, and no proof of payment. A field signature does not by itself establish AP approval or payment.

The same apparent cost code accompanies several different billed services on pages 1-3. Therefore, do not assume that stamp cost code is the service catalog item code. Treat service/product identity and GL/cost allocation as distinct until Warwick confirms the dictionary.

## External evidence

### MACH / BCE-Mach — direct operator guidance

MACH's published vendor page asks for signed/stamped field-ticket backup, service dates, work descriptions, location/well and AFE/project information where relevant. Its entities have separate AP destinations. Financial electronic approval follows, and its page explicitly says field representatives should confirm requirements because charges can differ. This supports entity-specific rules, not a universal stamp. Its MSA requirement also remains an external obligation: recording emergency mobilization in VNDRLY must not misrepresent contractual authorization.

Source: [MACH vendor requirements](https://machnr.com/vendors/).

### Flywheel — confirmed direction, incomplete field specification

Flywheel's official contact page identifies its vendor billing channel but does not publish a complete field-ticket schema. Its company-authored AP recruiting post describes cost-center/AFE/GL checks and matching invoices to field tickets and POs. That supports the general process, but does not establish MidCon's required fields, integration access, submission endpoint or exact routing rules. The contact page contains inconsistent spellings of its billing email; verify against the partner's instructions before configuring delivery.

Sources: [Flywheel official contact](https://www.flywheelenergy.com/contact), [Flywheel company AP role description](https://www.linkedin.com/posts/flywheel-energy-llc_flywheel-energy-activity-7433249436014817280-LO25).

### Warwick — supplied stamp is stronger evidence than public workflow details

The supplied documents demonstrate the stamp fields and multi-AFE allocation above. OFS Portal lists Warwick Investment Group among its operator community, but that does not prove which invoice platform MidCon must use. No authoritative public Warwick supplier field specification was located in this investigation. Its exact partner ticket numbering, cost-code meaning, approver authority, bill-to/entity relationships and submission channel remain unconfirmed.

Source: [OFS Portal operator community](https://ofs-portal.com/our-community/).

### ARC — detailed real-world counterexample

ARC publishes separate OpenTicket and invoice guides. Its ticket guide documents AFE/WBS or cost center, GL, PO/pricebook, service dates and requester/office approver fields; some combinations require separate tickets. Its invoice guide distinguishes departmental routing from tax treatment and documents pad stamps/multiwell coding. These are Canadian operator examples illustrating variability, not requirements to apply to Warwick or Oklahoma work.

Sources: [ARC ticket guide](https://www.arcresources.com/wp-content/uploads/2024/12/ARC-OpenTicket-Submission-Guidelines-December-2024.pdf), [ARC invoice guide](https://www.arcresources.com/wp-content/uploads/2024/12/ARC-OpenInvoice-Submission-Guidelines-December-2024.pdf).

### Canadian Natural — routing is explicitly independent of tax

Its invoice instructions use approver codes to choose site/AP department and separately identify taxes, AFE/CC/contract/PO, service items and supporting documentation. This is direct evidence against equating tax jurisdiction with the approval destination as a general rule.

Source: [Canadian Natural invoice submission guide](https://www.cnrl.com/content/uploads/2022/11/invoice-submission-guidelines.pdf).

### Industry standards and platform behavior

PIDX's field-ticket best-practices guideline explicitly identifies incorrect or illegible operator stamp codes and subsequent re-entry as an invoice-rejection problem. Its field-ticket implementation guide distinguishes customer references, AFE, cost center and operator GL references. These provide useful vocabulary for an adapter; they do not establish any operator's current contract or integration credentials.

Enverus documents partner-specific fields/workflows and cost-object splits at line level, by percentage or quantity. Its documentation also distinguishes the platform from the trading partner that approves documents and issues payments. An export, portal receipt or submitted status must never be treated as paid.

Sources: [PIDX field-ticket best practices](https://pidx.org/wp-content/uploads/2019/04/PIDX-Field-Ticket-Best-Practices-Guideline.pdf), [PIDX field-ticket implementation](https://pidx.org/wp-content/uploads/documents/Fulfillment/235_Field_Ticket_Implementation_Guideline_Petroleum_Industry_Data_eXchange-1.pdf), [Enverus allocation guidance](https://help.ba.enverus.com/workbench/Content/Supplier%20Invoicing%20Guide/Entering%20Cost%20Object%20Details%20at%20the%20Line%20Item%20Level.htm), [Enverus document-status boundaries](https://help.ba.enverus.com/workbench/Content/Buyer%20Procurement%20Guide/Document%20Statuses.htm).

## What exists in VNDRLY's owning source

This is source inspection, not verification of populated production records or an end-to-end payment integration.

| Capability | Existing source | Gap |
| --- | --- | --- |
| Vendor-to-partner service matching | `lib/db/src/schema/serviceMappings.ts`, `vendorCapabilities.ts`; service-matching and marketplace job acceptance | Semantic mapping and offers exist. This does not prove an operator billing code is populated or correct. |
| Partner catalog imports | `artifacts/api-server/src/services/marketplace/partner-catalog-import.ts` | Original code/unit and source-row IDs are retained in audit import reports; `work_types` itself has no dedicated external catalog-code column. Need a versioned operational binding, not an inferred code from a name. |
| Ticket identity | `lib/db/src/schema/tickets.ts` | VNDRLY serial ID exists. No dedicated partner ticket-number reference in this schema. Engagement keys are internal lifecycle links and must not be repurposed as customer tracking numbers. |
| Financial line items | `lib/db/src/schema/ticketLineItems.ts` | Quantities, prices and tax fields exist; dedicated partner product code and general multi-AFE/cost-center allocations are absent here. Fleet metadata is not a general routing model. |
| Tax location | `siteLocations.ts`, API `lib/tax-jurisdiction.ts` | Site coordinate-based label/rates exist. Resolver uses state rates/rubrics and geocoding/ZIP proxies, not a verified parcel-specific tax engine. Do not advertise exact tax determination from GPS alone. |
| Frozen submission evidence | API `lib/ticket-submissions.ts` | Revisions already freeze ticket, GPS, notes, line items, Gate evidence and selected finance/tax context. Extend that envelope with confirmed routing codes, reference IDs, allocation and approval evidence. |
| Field and office lifecycle | Ticket `lifecycleState` and `status` | Keep the distinction between field activity and financial processing, but redesign the placeholder lifecycle as needed. External acceptance, invoice transmission, AP approval and payment need distinct receipts/events. |

## Real-world lifecycle to design for

ConocoPhillips' published US requirements and training separate service completion, field e-ticket approval, invoice submission, financial review and payment. Its e-ticket route requires a current pricebook, service approver and facility/property. Devon documents that its normal payment clock starts on entry into its invoice workflow, not the service date or printed invoice date. VNDRLY therefore needs external receipt and payment-terms basis, not an assumed due date from field completion.

Sources: [ConocoPhillips invoice requirements](https://vendors.conocophillips.com/invoice-requirements/), [ConocoPhillips supplier flow](https://static.conocophillips.com/files/resources/supplier-training-enverus-introduction_rusa-bu-web.pdf), [Devon supplier FAQ](https://www.devonenergy.com/operations/supply-chain/faq).

The following is a proposed model, not a universal mandated order. Coding may precede or follow field verification; partner rules determine submission requirements.

| Stage | Evidence and responsibility | What it must not imply |
| --- | --- | --- |
| Requested / mobilizing | Requester, authorization received, available site/job details; identify pending paperwork | Supplier qualification, price or partner approval is complete |
| Work active | Staff/watch sessions, GPS, notes, equipment and quantities | One worker checking out closes a continuous engagement |
| Field period closed | Vendor closes work/billing period and its service window | Partner acceptance or agreement to pay |
| Field verification | Authorized representative confirms scope, quantities and service dates or disputes them | Financial approval unless explicitly delegated |
| Commercial/coding review | Office and partner reconcile mapping, pricebook, AFE/CC, GL, allocation, tax and entity | AI suggestions are confirmed codes |
| Ready for submission | Partner-specific validation passes; document revision frozen | A local save has reached the operator |
| Sent / received | Attempt, channel, external reference, timestamp and receipt | Transport success is business approval |
| Under review / disputed | Reason, owner, correction and resubmission history | Rejection erases evidence or justifies duplicate sends |
| Ticket approved / invoice ready | Ticket-first partners permit invoice generation from approved work | Every partner uses ticket-first invoicing |
| Invoice financially approved | Operator AP approval and contractual payment basis | Funds have been issued or received |
| Payment issued / reconciled | Remittance, amount, currency, settlement and allocation to invoice balance | Partial payment settles the full invoice |

```mermaid
flowchart TD
  A[Request or authorized mobilization] --> B[Work and evidence capture]
  B --> C[Close work or billing period]
  C --> D[Field verification and coding review]
  D --> E{Partner submission route}
  E -->|Ticket first| F[Submit field ticket]
  F --> G[Partner ticket approval]
  G --> H[Create and submit invoice]
  E -->|Invoice with signed backup| H
  H --> I[Operator receipt and financial review]
  I --> J[Approved for payment]
  J --> K[Payment issued]
  K --> L[Remittance reconciled]
  F --> M[Disputed or correction required]
  I --> M
  M --> D
  C --> N[Next continuous watch uses next ticket]
```

Model linked work records, field-ticket submissions, invoices and payments rather than stretching one status enum across all four. A short display status can summarize them while underlying events retain their meaning. Bulk/split invoices, credit/rebill, partial payments and reversals need links and audit history. These are proposed requirements, not claims that every cited company uses every branch.

ERS/self-billing is a documented exception: some operator/PO arrangements settle approved receipts without a supplier-issued invoice. Keep it a future configurable branch, not an assumed MidCon requirement. Source: [Enverus field-ticket/ERS statuses](https://help.ba.enverus.com/workbench/Content/Buyer%20Procurement%20Guide/Field%20Ticket%20Statuses%20Buyer%20Side.htm).

## Proposed direction — support the actual operating and payment workflow

1. Start work and allocate the VNDRLY ticket immediately under the authorized admin startup flow. Label pending paperwork honestly; do not invent partner approval or rates.
2. Attach external references as typed, partner/entity-scoped text with source, author and revision history. Initial UI can show one partner ticket number, while storage should allow later additional references and multiple linked documents. Do not assume every operator has a distinct partner field-ticket number.
3. Keep vendor service, partner catalog item/pricebook code, AFE/cost center, GL/major-minor code and tax classification separate. Validate effective service mapping and rate/unit at the time of submission. AI may suggest mappings; ambiguous or missing codes remain review-required.
4. Support line-level or document-level allocations across wells/AFEs. For the PDF's page 4 case, allocations must reconcile to the billed amount without duplicating four full charges. Some operators require separate output documents, even if VNDRLY retains one operational work record.
5. Maintain a versioned partner submission profile: legal entity, bill-to, portal/email/print channel, required references, department/approver, signature policy, allocation/grouping rules and external field names. Tax jurisdiction is a separate location/tax snapshot. Location can suggest a profile; confirmed operator rules select the route.
6. Freeze each submitted packet with the exact references, mapping version, rate, allocation, evidence and signatures used. Edits after rejection create another revision, preserving prior receipts and approvals.
7. Generate a compact partner-facing summary matching their required stamp/portal fields, with evidence attachments or controlled links where accepted. Keep full VNDRLY proof even if the operator only asks for a summary. Electronic signature acceptance is partner-specific.
8. Invoice Now can prepare and validate this package, then submit through an actually configured channel. Record receipt/acknowledgment, dispute/correction, approval and remittance separately. Printing/exporting a report at any point does not close, submit, approve or pay a ticket.
9. Keep the agreed continuous SiteCom ticket across watches until an admin closes its period. The next watch uses the next ticket. External document grouping may differ: preserve links rather than forcing every invoice, field ticket and operational ticket into one-to-one numbering.

## Information still needed from the partner email/stamps

- Exact legal entity and bill-to relationship (e.g. Warwick-Jupiter vs Warwick Partners III).
- Whether the requested number identifies a field ticket, work order, portal receipt or invoice; uniqueness scope and whether several references can attach to one VNDRLY ticket.
- Definition and authoritative source of the stamp's Cost Code; actual product/service catalog codes and effective pricebooks.
- Authorized requester, field signer, office approver and delegation/amount limits.
- AFE/cost-center/well allocations, rounding rules and when split documents are required.
- Required fields by work category and department, treatment of retroactive emergency authorization, and which missing fields block submission rather than work.
- Confirmed electronic channel, attachment/signature requirements, resubmission rules and acknowledgment/payment status capabilities.

The next implementation can start with the external-reference field and bidirectional authorized search without waiting for every stamp field. A generic routing engine, schema migration or external submission integration should follow confirmation of these dictionaries and explicit agreement on that architectural scope.
