# Paper reference crosswalk

Reviewed December 13, 2026. Source: local `MIDCON NOV 15.pdf`, four scanned
invoice pages on John's Desktop. All four pages were rendered and inspected;
text extraction returned no text. Original file was not modified or imported.
Rendered inspection copies remain under `.local/field-ops-paper-reference/`.

## What this packet establishes

- Customer, lease/site, rig/county, AFE, cost code and customer representative.
- Invoice number, billing date, due date and payment terms.
- Dated product/service entries with description, quantity, rate and amount.
- Equipment/service day-rate entries with described operating date ranges.
- One-time service calls, equipment rig-down, clean-out, deliveries and supplies.
- Multiple wells/AFEs on one supplies invoice with handwritten allocation.
- Customer sign-off with a date distinct from the printed billing/work dates.

These are evidence of the recorded historical billing workflow. They do not
establish current catalog prices, today's contract terms, or a universal method
for counting days. Do not silently import the historical rates into live catalogs.

## Consequences for the job workspace

| Paper field/mechanic | Digital connection needed |
| --- | --- |
| Lease, rig/county, AFE and cost code | Resolve site and authorized assignment/customer references; show missing or conflicting references before billing |
| Day rates and date-range descriptions | Record equipment/service charge periods and units separately from employee work sessions; present the applicable contract's day-count rule |
| Equipment rig-down and service calls | Separate operational events and one-time billable lines, with recorded work/evidence |
| Deliveries and supplies | Items, quantity, supporting receipt/evidence and applicable delivery charge; avoid hidden duplicate charge creation |
| Several wells/AFEs | Explicit line/allocation relationships and an auditable allocation basis; do not guess equal splits from a historical handwritten example |
| Customer approval/signature | Versioned acknowledgement of exact scope/quantities with approver identity and date; retain original evidence |
| Invoice/due date/terms | Office billing projection, distinct from performed work, review and payment |

This makes the first reference broader than hourly labor. The app should gather
service events, equipment periods, deliveries and supplies during the job, and
the office should review the accumulated record rather than reconstruct it.

## What is still not established

This packet does not contain a field-service worksheet, H2S measurement form,
instrument calibration/bump-test record, equipment acceptance procedure, required
before/after photo policy or a complete authorization/return-to-worker procedure.
Those must come from actual operating references or John's explicit decisions.
Do not manufacture them from invoice descriptions or training curricula.

The connected document tool lacked an active company context. The existing
authenticated local MidCon document index returned no managed documents, and
focused SharePoint searches returned no matching indexed items. These findings
do not prove older attachments or files elsewhere are absent. John was asked
whether this packet is the intended reference or whether another filename is known.
