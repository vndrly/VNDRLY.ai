# Field Ops: worker, foreman and office operating model

December 13, 2026. Proposed product behavior grounded in the current source
inventory. This document changes no application behavior and authorizes no
release. Device acceptance and live company configuration remain unverified.

## Product boundary

The app aggregates a job as it happens. It gathers authorized assignment,
service, people, location, work sessions, quantities, notes, media and required
records into one ticket. Web, iOS, V/Win, V and ChatGPT operate on that same
record through the same authorized commands. A dashboard is a projection of
that record, not another place to recreate it.

Keep physical presence, working time, job completion, review, billing and payment
distinct. A gate crossing proves a crossing; it does not prove labor started or
that the service was performed. A worker finishing does not approve the invoice.

The smallest useful product is: find/create work, perform it, collect proof,
submit it, correct it if returned, and hand it to billing. Broader company tools
attach progressively without becoming prerequisites for this narrow path.

## Three primary destinations

| Destination | Worker | Foreman | Office administrator |
| --- | --- | --- | --- |
| Work Hub | Current job, next assignment, returned work, unsent items | Crew today, exceptions, work awaiting review | Dispatch, review and billing queues |
| Jobs | My active/upcoming/history search | Scoped crew jobs and allocation | Company jobs, commercial and customer filters |
| Job workspace | Perform and document work | Coordinate and review the same job | Resolve scope, approve, bill and audit |

Create-job, capture, readings, crew assignment and review are cards/sheets inside
these destinations. They must preserve job context, drafts and fullscreen.
Maps are an optional view of jobs/crew, not an additional ticket system.
Communications, profile and company settings retain their own purposes; do not
force their content into the working job or remove their existing access.

On phones, place the essential next action and evidence capture within reach.
On desktop, the same cards can sit alongside crew, documents and V. Fewer screens
must not mean one enormous page with every office control exposed.

## Worker Work Hub

Order by decisions, not module names:

1. Current job: customer/site, service, current phase, active timer, sync state,
   next action. Resume the existing job before offering another creation flow.
2. Work needing my attention: returned evidence, failed upload, required record,
   changed assignment. Show the specific issue and a direct resolution action.
3. Next assignment: time/site/service, instructions and acknowledgement when
   required. Travel and arrival remain separate from starting work.
4. My jobs: compact list and search, with completed history collapsed by default.

Offer Create job for authorized ad-hoc work. Default worker/company from session,
suggest site from location with an explicit choice when ambiguous, and restrict
services to eligible catalog/assignment context. Do not guess the customer,
service, price or existing job solely from GPS.

For several services performed together, make one intake experience. Retain
separate underlying tickets when billing, assignments or permissions require
them; present their relationship clearly. Do not merge ticket identities merely
to reduce screens.

## Job workspace: four cards

### Job and next action

Compact customer/site, service, ticket reference, assigned people and operational
phase. Show the next valid action: accept, travel, arrive, start, pause/resume,
finish or resolve returned work. Actual available commands must follow existing
state rules. Keep less common cancel/reassign/correct actions in a menu with
permissions and recorded reasons.

Display recorded time, not a fake running timer after a failed save. Distinguish
saved, queued on this device, syncing, rejected and conflict. For changes in
flight, retain an operation identity and reconcile the server receipt before
allowing a retry to create another job/session.

### Work record

One chronological record with quick actions for Photo, Note/dictation, Quantity
and the required service form/reading. Filter the record without moving evidence
to separate disconnected galleries. Each entry carries author, job, occurrence
time, save time and source; corrected values retain their history.

Photos should support before/after/other and a service step where applicable.
Capture contextual metadata without asking the worker to re-enter known facts.
Permission denial, missing GPS or offline media must remain visible; never label
an inferred location or synthetic image as captured proof. Reuse already captured
evidence across permitted projections through references rather than copies.

Time, crew, materials and equipment quantities accumulate during the job. Show
what is recorded and what is still running. Reimbursement/cost and customer
billable quantities must be distinct. Workers see pricing only when authorized.

### Required work

The service determines the checklist, required evidence, units and applicable
forms. Snapshot the applicable version onto the job so later catalog edits do
not silently change an active or submitted job's obligations. Present only
relevant requirements and explain legitimate exceptions.

A generic note cannot stand in for a required reading or before/after evidence.
Do not invent H2S measurement limits, instrument procedures or welding acceptance
criteria: service owners must supply the actual approved operational requirements.
The common engine can store their typed records and validation without pretending
the current generic proof packet already validates those services.

### Finish and handoff

Summarize work, crew time and billable quantities; show missing requirements with
direct links. Capture customer acknowledgement only where the service/contract
requires it, including explicit unavailable/declined handling. End the correct
work sessions and submit a versioned proof sheet. Require confirmed completion
before declaring submission successful.

Returned work opens the exact revision, reason and requested correction in this
same workspace. Preserve the originally reviewed evidence and corrected revision.
Leaving site, ending work and submission can occur at different times.

## Foreman view

The foreman needs an operational board scoped to their crew/sites, not the full
administrator console. Primary cards:

- Crew today: assigned job, reported phase, last known location with age, active
  work session, availability and relevant qualification exceptions.
- Jobs needing action: unacknowledged assignment, coverage gap, blocked work,
  overdue expected start, reported issue, missing proof and returned submission.
- Review: finished jobs needing the foreman's check, with scope, quantities,
  timeline, photos/readings and differences from the previous revision.

Crew list is the default; map is optional. A stale position must not look live.
Location visibility follows company/site scope and consent rules already in
force. Do not expose another vendor's workers merely because the site is shared.

Foreman commands: assign/reassign authorized work, add/remove crew with effective
time, coordinate approved handover, request a correction, and record operational
review. Acting on behalf of a worker must identify both actor and subject; never
silently manufacture that person's arrival, signature or captured photo.

Operational review and customer/commercial approval are separate permissions.
A foreman should not need payroll, service-price editing, payment recording or
platform administration to run a crew. A working foreman can switch to their own
job workspace without switching identity or company.

## Office administrator view

Use three actionable queues, with counts derived from the same underlying states:

1. Plan/dispatch: unassigned work, schedule, service eligibility, authorized crew,
   site access, missing scope/customer references and assignment changes.
2. Review/correct: submitted jobs, service-specific proof, labor/quantities,
   gate evidence, exceptions and revision history. Review the exact revision.
3. Bill/reconcile: approved billable work, frozen commercial basis, draft invoice,
   export/issue state, return/dispute and payment reconciliation as authorized.

The queue should answer who needs to act and why. Avoid decorative charts above
unresolved work. Show operational completion separately from invoice/payment
status. Distinguish draft prepared, issued, sent, accepted and paid; existing
invoice preparation receipts explicitly do not mean issued, emailed or paid.

Job detail uses the same work cards plus role-appropriate commercial/audit cards.
Show agreed price/version, quantity source and cost versus sell price. Missing
rates are actionable gaps, not zero-price success. Corrections to finalized labor
or approved proof follow a recorded amendment/review path.

Company setup belongs outside daily operation: services, mappings, rate offers,
people/roles, required forms, equipment and integrations. Provide contextual
links when a missing configuration blocks a job, without making field employees
navigate administration to repair it.

## Required connections and current source findings

| Connection | Current finding | Repair/acceptance requirement |
| --- | --- | --- |
| Partner service → field-created ticket | Field create validates site/vendor/work-type assignment; newer canonical service/capability/offer references are not populated by this path | Resolve eligible mapping and applicable agreed terms consistently; expose ambiguous/unmapped cases rather than invent a match |
| Marketplace → ticket | Acceptance populates canonical IDs and commercial/scope references | Reuse this stronger lineage where applicable; preserve existing history |
| Create → GPS/work session | Field route commits ticket/history before separate GPS and check-in writes | Atomic required writes plus durable create receipt; lost response/partial failure must not leave a duplicate or false active job |
| Photo → storage → ticket | Private upload, validated association, hash/receipt and ticket-based read access exist | Keep; add service-step identity, durable pending media and clear recovery |
| Work → service proof | Generic packet accepts notes/attachments and positive charges; no service-specific evidence validation in this builder | Add actual job requirement snapshot and checks; do not equate generic completeness with service mastery/performance |
| Time → charges | Commercial path uses agreed rate; legacy labor can use worker hourly/daily settings, with daily settings read live | Separate compensation/cost from customer rate; freeze the appropriate historical commercial basis and test supported units |
| Crossing → field job | Fleet-specific linkage exists; ordinary field association remains missing | Explicit authorized visit/job relationship, multiple crossings, missing/ambiguous cases; capture socket alone does not solve this |
| Proof → review | Approval records reviewed proof revision/digest when present | Preserve exact reviewed version and correction trail throughout all entry paths |
| Invoice preparation → payment | Preparation service has idempotent receipt and explicit issued/sent/paid false | Keep honest distinctions and verify full ordinary-job invoice path |
| iOS list → detail | List currently hosts administration TicketTracking; create/detail use separate native routes | Replace the field front door with a role-appropriate projection; consolidate behavior behind existing records |

These findings are source-confirmed boundaries, not claims of a completed
production failure reproduction. Live MidCon mappings, service definitions,
end-to-end invoice evidence and device/offline acceptance still need verification.

## V, ChatGPT and Next Steps

Every visible action maps to the same authorized command and receipt used by V
and ChatGPT. The workflow catalog names actual available actions, required inputs,
role/company scope, destinations, confirmation rules and saved outcome. A spoken
promise is not a save receipt.

For example, "start the weld repair here" should resolve an assigned/open job or
ask for the missing customer/service choice; "add this before photo" attaches it
to the current job/step; "finish" checks requirements and explains the remaining
items. A foreman's "who needs help" uses scoped exceptions and location age.
Office "prepare invoices for reviewed work" shows eligible records and the exact
result. Do not silently promote prepare into send or paid.

PTT, text and form controls remain interchangeable entry methods. Keep capture
and keyboard fallbacks. V should ask for missing facts rather than narrate every
screen or force an extended conversational turn to finish a simple command.

## Speed and consistency

Use a role-specific initial projection for current/next job and urgent counts.
Fetch heavy maps, GPS history, attachments, financial history and expanded audits
when needed. Parallelize independent reads; avoid per-row follow-up requests.
Measure first usable action and confirmed-save latency before and after changes.

Cache reference catalogs by version and job data by identity/company/permission
scope. Refresh affected records after receipts; avoid whole-page reloads. Keep
permissions authoritative on the server. Offline cached data is not permission
to perform a newly prohibited action; replay can reject and must preserve work
for resolution. Durable queues need ordering, operation IDs, media persistence,
account isolation and conflict handling; a cached ticket alone is insufficient.

Use the approved SiteCom surface contract for cards, dropdowns, buttons, spacing,
PTT and fullscreen. Keep service requirements visible while collapsing optional
details. Include loading, disabled, error, empty, keyboard and narrow-phone states
in each page's acceptance, not as a later styling pass.

## Page-by-page execution order

1. Job integrity: reconcile catalog/commercial lineage, create/session atomicity
   and retries, valid transitions and evidence access. Prove one assigned and
   one authorized ad-hoc job. Do this before hiding old controls.
2. Worker Work Hub and Jobs: current/next/returned work, role-scoped list, resume
   and minimal intake. Keep old routes until replacements cover their commands.
3. Job workspace: consolidate work record/capture, quantities, service requirements
   and finish/correction; build durable offline/media recovery for this slice.
4. Foreman: crew/exception/review projections, delegated actions and handover.
5. Office: dispatch/review/billing queues and exact proof/commercial lineage.
6. SiteCom and camera evidence: authorized ordinary-job visit association and real
   capture integration when hardware exists; prerecorded demos remain non-evidence.
7. Additional services and business modules: fit real H2S/other workflows into the
   proven model, then attach selected inventory/accounting/communications tools.

Each slice must work through form, V and applicable ChatGPT tools; update real
Next Steps workflows alongside it. Test two workers, working owner, foreman and
office; linked/independent gates; duplicate/lost saves; offline recovery; returned
proof; account switch; and normal/fullscreen return. Re-estimate after the first
working slice. The earlier effort range is provisional and is not a delivery date.

## Source anchors

- `artifacts/api-server/src/routes/field.ts`: site work-types and ordinary create;
  ticket transaction at 1516, separate GPS/check-in writes at 1553/1570.
- `lib/db/src/schema/tickets.ts`: optional canonical service/capability/offer IDs.
- `artifacts/api-server/src/services/marketplace/job-offers-postgres.ts`:
  acceptance catalog lineage at 308–310 and 353–355.
- `artifacts/api-server/src/lib/auto-labor-lines.ts`: commercial/legacy rate
  selection and live daily-rate fallback.
- `artifacts/api-server/src/lib/ticket-proof-packet.ts`: generic completeness.
- `artifacts/api-server/src/services/ticket-photo-association.ts` and
  `artifacts/api-server/src/lib/ticket-attachment-access.ts`: media association/access.
- `artifacts/api-server/src/routes/tickets.ts`: revision-aware approval at 2559–2580.
- `artifacts/api-server/src/services/ticket-invoice-preparation.ts`: exact receipts
  and explicit separation from issuance/sending/payment.
- `artifacts/vndrly-mobile/app/tickets.tsx`: administration host used by ticket list.
- [Initial appraisal](field-ops-product-appraisal-2026-12-13.md),
  [surface contract](sitecom-surface-contract.md),
  [crossing/capture boundary](sitecom-crossing-evidence.md).
