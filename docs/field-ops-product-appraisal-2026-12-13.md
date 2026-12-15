# Field Ops product appraisal

December 13, 2026. Source-based inventory and implementation proposal. This is
an appraisal, not a claim that the iPhone workflows have passed a field trial.
No Field Ops screens or company configuration were changed for this appraisal.
The current SiteCom/capture work remains local, with no release requested.

## Assessment

VNDRLY has a substantial working ticket foundation. The work is mainly to turn
several overlapping implementations into one dependable field-work product,
connect the missing evidence/recovery paths, and give it the approved SiteCom
card language. Reuse the canonical records, permissions and business rules;
replace confusing presentations and incomplete workflow connections. A wholesale
database or ticket-engine rewrite is not justified by this inventory.

One product can support both an owner-operator who wants to record work and get
an invoice out, and a company using VNDRLY for its wider operations. These should
be progressive views of the same job and company, not separate ticket systems.
iOS is the worker's operating surface; web and V/Win provide the office/workspace
view. V and ChatGPT should use the same authorized actions and saved receipts.

## Inventory and priority

| Area | Existing foundation | Gap or acceptance work | Priority |
| --- | --- | --- | --- |
| Field worker front door | Native Work Hub dashboard, assignments, schedules, ticket routes | A focused current/next-work card; clear assigned/create/resume actions; iOS ticket list currently hosts shared administration tracking while detail/create are separate native flows | P0 |
| Job intake | Field self-create, site/service validation, adjacent work, crew/foreman selection, on-site start | Simplify ordinary one-job intake; retain advanced options progressively; verify new-customer/site intake without demanding full partner-account onboarding | P0 |
| Create/retry recovery | UI busy guards and partial multi-service result handling | A durable operation/receipt contract for ordinary field ticket creation is not established in the reviewed create path; test lost responses, double taps, app termination and partial success before calling retries safe | P0 |
| Job lifecycle | Shared ticket status metadata, field GPS phases, assignment acknowledgement, work-complete/review actions | Present one understandable next action; consistently separate travel, physical arrival, work time, work completion and office approval | P0 |
| Work evidence | Native photo association journal/retry, notes, line items, GPS/time history, proof packet, crew trail | One evidence card per job; before/after, readings, forms, equipment and customer acknowledgement driven by the actual service; verify what is required versus optional | P0 |
| Offline field work | Cached assigned-ticket snapshots, recoverable photo association, specialized Gate/Fleet queues | No complete ordinary-field job outbox was established by this pass; demonstrate draft/create/start/notes/time/photos/finish replay, durable media, conflicts and account isolation | P0 |
| SiteCom connection | Shared Gate logs, ticket gate-proof endpoint/components, verified Fleet arrival ticket link; new capture socket | Ordinary field-ticket-to-visit association remains missing; add an explicit authorized worker/ticket link, multiple crossings and clear missing/ambiguous proof | P0 |
| Proof to invoice | Proof-packet builder/projection, labor finalization, invoice candidates/preparation, financial history | A field worker needs a plain ready/missing/submit result and office handoff; verify practical invoice/PDF/export and correction round trip without exposing irrelevant finance controls | P0 |
| V / ChatGPT | Ticket create/edit/lifecycle/comment/review tools, proof queries, native ticket prompts, scoped grants | Walk the whole field job with PTT and typed fallback; register the same real workflows in Next Steps; verify tool availability, uploads and receipts rather than equating a tool definition with end-to-end readiness | P0 |
| Roles and company context | Vendor/partner/worker memberships, crew and managed-subcontractor authorization | Prove employee, working owner, foreman and office modes across company switches; service workers do not inherit Gate custody or another vendor's billing access | P0 |
| Styling and navigation | Approved SiteCom contract and several shared native controls | Consolidate ticket list/create/detail, forms, dialogs, loading/errors and fullscreen returns; existing ticket detail still contains mixed control heights and extensive inline styling | P0 |
| H2S and other services | Generic service catalog, required certifications, blocking certification scheduling, Work Hub forms/bundles/required-work guard | MidCon's actual service definitions, field records, equipment, qualifications, evidence and billing units have not been reviewed. Training references are not an operational H2S workflow | P1, before that service's pilot |
| Business platform expansion | Workforce, calendars, communications, library/forms, inventory, financial/integration modules | Connect only the modules used in a proven job; do not require full payroll, accounting connections or platform administration to record a basic authorized job | P1/P2 |

P0 means required for a dependable narrow pilot, not that the underlying feature
is absent. Several rows are consolidation or validation work. Exact company
catalog/setup readiness and device behavior remain unverified in this appraisal.

## The common job flow

1. **Find work:** show my current job, assigned work and create-job action in the
   signed-in company. Office can assign; the worker can acknowledge it.
2. **Start or resume:** use an eligible open ticket or create an authorized job.
   Confirm the site/service and actual worker. Save the receipt before saying it
   started. A correction to an old weld can reference the previous job without
   silently reopening finalized billing.
3. **Arrive:** record actual arrival separately from clocked work. Gate evidence
   can support the visit; passing a gate does not automatically start paid labor.
4. **Do the work:** one card for notes/dictation, photos, time, materials/equipment
   and the job's actual forms/readings. V offers the same actions, asks only for
   missing facts, and reads back consequential changes.
5. **Finish:** show the remaining proof in plain language, capture any required
   acknowledgement, and submit for the appropriate review. Keep correction and
   return-to-worker paths in the same job.
6. **Get paid:** the narrow mode prepares the ticket/proof and invoice or export
   handoff. The integrated mode adds the company's approval, accounting and
   payment reconciliation. Recording a payment status is not transferring money.

An active trip may include several gate crossings or work sessions. Identity is
the job/ticket plus explicit visit/session relationships, not a guessed match on
plate, name or time. Keep employer, operator, worker and commercial ownership
distinct. Missing evidence remains missing.

## Two product paths

**Narrow: “I just want to get paid.”** Company/worker identity, customer/site,
service, start/resume, work evidence and quantities, finish/review, invoice/proof
handoff and correction. Hide unrelated administration. Support the working owner
without making them impersonate an employee or complete every integrated module.

**Integrated business platform.** Add dispatch/calendar, crew and qualifications,
job-specific forms and equipment, client approvals, cost control, accounting and
communications around that same job. V/Win becomes the office's workspace for
reviewing documents, approvals and multiple jobs; it should not create another
definition of job status. Existing integrations need acceptance checks before
they are called part of the pilot.

## Styling and workflow rules for implementation

- Reuse the approved SiteCom cards and company branding. Shared design tokens and
  native equivalents must drive appearance, rather than copying page-specific
  inline styles into another screen.
- Card titles: Inter 17/22, 700; plain heading icons 20px. Text minicard actions:
  32px high, Inter 12/400. Companion circles keep their distinct size, with 8px
  horizontal gaps and extra separation before PTT. Retain larger PTT targets.
- Show field essentials first; expand accounting/history/detail in their own
  consistent cards. Never hide a required error or unsaved operation to make a
  screen appear simpler.
- Every in-place modal/card must work in the parent fullscreen context, preserve
  the draft and return to the same job. Verify narrow iPhone, iPad and office
  workspace layouts, keyboard, loading, empty, disabled and error states.
- For each completed slice, add/update its real workflow and exact V controls
  at the same time. Use one canonical action/receipt contract behind the form,
  V, Next Steps and ChatGPT; do not maintain competing “training” scripts.
- PTT remains the voice entry mechanism. Historical September Field Mode design
  text about extended conversational turns is not a reason to reintroduce that
  behavior over John's later PTT decisions.

## Recommended execution and planning range

| Slice | Reviewable outcome | Rough focused engineering effort |
| --- | --- | --- |
| 1. One real service job | Employee/working-owner assigned or ad-hoc job → start/resume → evidence → finish → ready for office review; consistent native cards and V/PTT | 3–5 days |
| 2. Recovery and proof | Durable create/retry, offline actions/media, ordinary visit/ticket association, correction and proof/invoice handoff | 4–7 days |
| 3. Pilot hardening | Role/company boundaries, device/background behavior, fullscreen/keyboard/accessibility, regression and release verification | 3–6 days |
| 4. MidCon service package | Actual first H2S/other service definitions, forms, readings, equipment and proof requirements using the same job engine | Approximately 2–5 additional days after the real workflow is supplied; complex equipment/records can increase this |
| 5. Wider business platform | Selected dispatch, workforce, assets, client approvals and accounting workflows consolidated around the proven job | Approximately 12–25 additional days depending on modules and existing integration readiness |

Initial narrow-pilot planning budget: **10–18 focused engineering days**, using
the existing foundation. These are effort ranges, not a promised calendar or a
claim that all remaining defects have been found. Confidence is moderate for
the architecture and lower for the exact duration until slice 1 is exercised on
a real iPhone with an actual MidCon service. Do not add the ranges mechanically
when service/office work overlaps. Re-estimate after the first vertical slice.

The next concrete step after the current SiteCom/Work Hub checkpoint is to walk
one actual MidCon field job with John, record its minimum inputs and required
proof, then implement slice 1 end-to-end. That provides a much stronger basis
than restyling every old page before proving the working mechanic.

## Evidence inspected

- [Native ticket list](../artifacts/vndrly-mobile/app/tickets.tsx),
  [native Work Hub](../artifacts/vndrly-mobile/app/(tabs)/work-hub.tsx),
  [native dashboard](../artifacts/vndrly-mobile/components/work-hub/NativeWorkHubDashboard.tsx).
- [Native ticket creation](../artifacts/vndrly-mobile/app/new-ticket.tsx),
  [native ticket detail](../artifacts/vndrly-mobile/app/ticket/[id].tsx),
  [web field home](../artifacts/vndrly/src/pages/field-home.tsx),
  [field API](../artifacts/api-server/src/routes/field.ts).
- [Photo association](../artifacts/vndrly-mobile/lib/ticket-photo-association.ts),
  [Field Mode policy](../artifacts/vndrly-mobile/lib/field-mode-policy.ts),
  [mobile API transport](../artifacts/vndrly-mobile/lib/api.ts).
- [Ticket proof builder](../artifacts/api-server/src/lib/ticket-proof-packet.ts),
  [ticket/Gate proof](../artifacts/api-server/src/services/ticket-gate-proof.ts),
  [capture findings](sitecom-crossing-evidence.md).
- [Ticket tools](../artifacts/api-server/src/assistant/ticket-workflow-tools.ts),
  [ChatGPT read grants](../artifacts/api-server/src/assistant/chatgpt-read-capabilities.ts),
  [native ticket V prompts](../artifacts/vndrly-mobile/lib/assistant-ticket-actions.ts).
- [Service qualification fields](../lib/db/src/schema/workTypes.ts),
  [required-work guard](../artifacts/api-server/src/work-hub/required-work-guard.ts),
  [SiteCom styling contract](sitecom-surface-contract.md).

Historical implementation designs were consulted as context and compared with
current source; they are not evidence that an old acceptance list is complete.
