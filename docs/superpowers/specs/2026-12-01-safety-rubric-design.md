# VNDRLY Safety Rubric — proposed design

Status: design and proposed defaults approved by John in the December 1 voice session. Exact approval: “Approved”. Implementation plan is the next deliverable; publication is not authorized by this approval.
Date: December 1, 2026.

## Intent and agreed approach

John wants a functioning, explainable mechanism that identifies real improvements to a vendor's safety program and shows how verified actions affect its score. The dashboard must recommend useful actions rather than merely the two largest training backlogs. Use “Safety Rubric” as the working product name, reflecting John's naming preference.

The agreed approach combines OSHA's program-assessment foundation with an IOGP oil-and-gas contractor capability layer. It is a VNDRLY assessment informed by these sources; it is not an OSHA-issued score, IOGP certification, legal compliance determination, or insurance premium estimate.

Alternatives discussed: OSHA alone is simpler and broad; OSHA plus IOGP requires a maintained crosswalk but addresses VNDRLY's oil-and-gas contractor context. John accepted the combined approach. The existing internally weighted model alone was rejected as insufficiently grounded.

## Research basis

- OSHA Safety and Health Program Audit Tool: seven elements, four implementation states, and evidence of implementation. https://www.osha.gov/sites/default/files/SHP_Audit_Tool.pdf
- OSHA Using Leading Indicators: preventive actions, measurable targets, response times, and checking results alongside incident outcomes. https://www.osha.gov/sites/default/files/publications/OSHA_LEADING_INDICATORS.pdf
- IOGP HSE management and contracting, Report 423 and supplement 423-01: contractor capability questionnaires, scoring and audit support. https://www.iogp.org/workstreams/safety/safety/hse-management-contracting/
- IOGP supplement description: https://idms.iogp.org/Documents/793
- CPWR S-CATsc is a secondary example of observable organizational safety behaviors; it is construction-specific, so it is not the primary rubric. https://stacks.cdc.gov/view/cdc/213239

Review source licensing before redistributing IOGP materials. Reference source criteria and write VNDRLY explanations; do not claim the IOGP workbook's full scoring methodology has been inspected. Public publication descriptions and available tool links have been inspected; the report download asks for registration.

## What exists today

- `lib/api-zod/src/safety-maturity.ts`: six internally weighted categories totaling 100. The transition projector accepts demonstration category scores but leaves real-company assessment evidence unassessed.
- `artifacts/api-server/src/lib/company-safety-maturity.ts`: real service/role training gaps; current recommendations select the two course families with the most incomplete staff requirements.
- `safety-training-score.ts`: completion credit contributes up to ten points within the existing competence component, without duplicate credit.
- `company-safety-readiness.ts` and `safety-readiness.ts`: existing evidence aggregation for training, acknowledgements, credentials, drivers, inspections and corrective actions; a separate 60/40 readiness/incident score.
- `safety-metrics.ts`: separate incident/outcome indicators, including open events and days without recordable.
- Stored training projections and their worker already prevent expensive score calculation during page GETs.
- Outside training review already binds credit to person, membership, curriculum version/source, verification and expiration. Preserve this behavior.

These are distinct measures. Do not silently merge the incident, readiness, maturity and bonus scores, and do not describe all existing safety functionality as a placeholder.

## V1 delivery scope for the new rubric

Company assessment and the dashboard's improvement recommendations, shared by web and iOS through the same API. Cover vendors first using existing organization authorization; preserve existing partner/site visibility rules. No new service, external dependency or automatic access entitlement is required.

### 1. Versioned criterion catalogue and crosswalk

Define the seven OSHA program groups: management leadership; worker participation; hazard identification/assessment; hazard prevention/control; education/training; evaluation/improvement; host/contractor communication/coordination.

Each criterion stores a stable ID, source reference and edition, applicability conditions, explanation, evidence needed, implementation anchors, review/expiration policy, mapped existing evidence sources, responsible role, and any IOGP contractor context. One underlying control has one scoring identity even when mapped to both frameworks. Catalogue versions are immutable once used by an assessment.

IOGP adds contractor-specific requirements and applicability examples, not a second pool of bonus points for the same action. Start with a reviewed mapping for VNDRLY's existing service/role rules; unmapped roles stay visibly unresolved rather than being guessed.

### 2. Evidence and review

An organization assessment records scope, applicable catalogue version, evidence references and versions, submitter, reviewer, review time, rating, rationale and history. Evidence includes training completion, accepted external credit, inspections, hazard/corrective-action records, acknowledgements, drills and program reviews where those sources exist. Unsupported sources require an evidence submission and review; do not fabricate automation.

Use the existing company-library administrator permission for review. Existing authorized staff submit within their present scope; this project does not widen access. Record self-review explicitly. Partner users see only information already authorized for their company/site relationship. Do not expose employee medical details or anonymous reporter identity in score explanations.

Uploading a document only supplies evidence. It does not prove implementation or award points by itself. Human review judges implementation; machine checks can establish objective facts such as valid training coverage. Evidence changes, revoked credit and expiration invalidate the affected rating or request re-review, preserving historical snapshots.

### 3. Proposed scoring model — product decisions requiring design approval

Use four implementation ratings: 0 not implemented; 1 partly implemented; 2 substantially implemented with remaining deficiencies; 3 fully implemented. These paraphrase OSHA's stages. “Unassessed” is a separate state, never asserted to mean unsafe or not implemented. “Not applicable” requires documented reviewer justification.

Proposed initial numerical normalization: each applicable criterion contributes its rating divided by 3; criteria have equal weight inside a group; the seven groups have equal weight in a 0–100 total. Equal weighting is an explicit VNDRLY product choice, not a published OSHA or IOGP weighting. Have a qualified safety-program reviewer validate the crosswalk and weights before representing this as a validated industry assessment.

Do not inflate the total by renormalizing away missing evidence. Unassessed applicable criteria contribute zero to an earned-points lower bound and remain part of the denominator; show assessed coverage and the possible score interval. Do not display the lower bound as a complete assessment score. For the initial catalogue, whole program groups cannot be marked not applicable: all seven describe general program responsibilities. Individual criteria can be excluded after a reviewer records a scope-based justification; average the remaining applicable criteria within that group without changing group weight. Each group must retain at least one applicable criterion, or the assessment remains incomplete. A reviewed, fully assessed score and its coverage are the only complete score.

Existing training completion remains credited under its original version during transition. In rubric v2 it is evidence for the relevant education/training criterion, not an additional copy of the existing ten-point credit. Preserve historical v1 scores and existing bonus totals separately; do not silently rebase them, delete them, or add bonus points to the v2 100-point assessment. Show version and assessment date in details so unlike scores are not compared as though equivalent.

### 4. Recommendation engine

Generate candidates only from applicable, supported gaps. Return three recommendations initially. Each contains action, reason, affected criterion, owner, current evidence, completion evidence, deadline if applicable, effort estimate with confidence, estimated point gain or range, and a direct link to the existing action workflow.

Default order: (1) urgent unresolved hazards or overdue critical controls, (2) other applicable actions by supported risk/urgency, then (3) achievable verified improvement using gain and effort as tie-breakers. Unknown severity/effort remains unknown and generates an assessment action where appropriate. Do not infer hazard severity from a course code. Do not let low-effort points outrank serious hazards. Initial implementation uses documented deterministic rules, not a generative model deciding scores.

Estimated point gain is the difference between the current versioned scoring result and a simulated result with the named criterion/coverage change. It is conditional on the stated evidence and review. Show zero when an action adds no incremental score; it can still be recommended for an important safety reason. Handle dependencies and overlapping evidence so gains from multiple recommendations are not added twice. No hardcoded point promises or invented time-to-complete estimates.

Training actions use the existing service/role denominator and accepted external training. Recommendations identify who actually needs the training, rather than assigning the whole company irrelevant courses. Deduplicate a person's internal and external credit. A stale projection cannot promise current gains: show its as-of time in details and refresh through the worker.

### 5. Dashboard and assessment experience

Keep the compact dashboard card. “Improve your safety program” offers up to three specific actions, each with a reason and a conditional gain/effort explanation when known. “Safety Rubric” opens the detailed assessment with criterion anchors, evidence, applicability and score breakdown. Match the approved web layouts, selectors, branding and mobile adaptations; avoid new page-wide status banners.

Keep incident outcomes and operational readiness available as separate, explicitly named measures. Do not reward silence or raw report counts in the new rubric. Reporting a hazard should initiate response and verified control work, not automatically prove safer operations. Do not rewrite the existing incident formula as a side effect of this project.

## Implementation boundaries

Reuse existing library resources, employee training/certificates, safety events and corrective actions. Introduce additive versioned assessment/review/audit storage if the existing assessment JSON cannot safely hold criterion-level evidence and history. No destructive migration, database reset, demo-to-real conversion, changed demo credentials, notification resumption, or edits to unrelated Gate UI.

Use the existing authenticated library authority on writes and reads. Reviewer updates use optimistic concurrency and audit history. Trigger normal projection invalidation/rebuild for accepted changes; expiry is handled by scheduled refresh. Page reads consume stored projections and never calculate or enqueue assessments.

No automatic certification, underwriting decision, vendor disqualification, worker employment decision, stop-work clearance or insurance savings promise comes from this number. Operational safety actions keep their existing explicit authority and workflows.

## Acceptance criteria

- An assessor can review a real company's criterion evidence and produce a versioned non-demo assessment.
- Every earned point, unassessed gap and applicability exclusion is explainable and auditable.
- Changing one accepted evidence item changes only the intended credit and the saved projection.
- Outside and internal training cannot earn duplicate credit; expired/revoked evidence stops counting.
- Urgent hazards outrank easy points, including when urgent work has zero numerical gain.
- Point estimates match recomputation after the stated evidence is accepted; overlapping gains and dependencies are handled.
- Cross-company reads/writes fail under existing authorization; anonymous and private records remain protected.
- Identical saved inputs produce the same score/recommendations on web and iOS.
- An isolated synthetic test organization proves submit/review/recompute/recommend/deep-link/expire flows; no real company evidence is edited for testing.
- Shadow comparison explains differences from v1 before changing the live dashboard score source. Existing historical/bonus results remain accessible.

## Phased delivery

1. Validate catalogue, source mapping, applicability anchors and scoring choices; establish synthetic fixtures.
2. Add real evidence review and versioned calculations, retaining v1 alongside v2.
3. Add deterministic recommendation simulation/ranking and action links; verify in shadow mode.
4. Connect approved dashboard/detail presentation on web and iOS to the saved v2 projection. Publishing is a separate user-directed task.

## Explicit builder discretion

Choose schema/table names, endpoint names, component decomposition, indexes and test placement consistent with the repository. Keep the existing stack and projection architecture. Do not independently choose new score weights, alter authorization, introduce outside services, or expand to insurer certification. This document proposes the weighting and transition decisions for John's review; it does not claim he has approved them yet.

## Proposed defaults requested by John

These are proposed defaults, not implementation approval and not official OSHA/IOGP numeric weights.

### Initial catalogue and review boundary

Start with every action item in the OSHA audit tool's seven sections, retaining a stable source reference for each. Do not start from an arbitrary subset of convenient training topics. In the content phase, map IOGP contractor applicability to those controls; any genuinely additional contractor control gets a unique identity and an explicit group mapping, never duplicate credit. The full IOGP report/tool must be inspected and its licensing checked before describing that crosswalk as complete. Initial catalogue delivery is a planning task with its own reviewable content artefact before production scoring.

Use common observable rating anchors across criteria, with criterion-specific required evidence: 0 means verified absent; 1 means documented ownership/process exists but operational implementation is not established; 2 means implementation is evidenced but known deficiencies remain; 3 means current evidence supports full implementation and its effectiveness for the applicable scope. Unknown or insufficient evidence is unassessed. The content phase must spell out which records establish each anchor; unsupported integrations remain manual evidence review.

A company library administrator reviews its assessment under existing access controls. John approves the initial catalogue and weighting as product policy. Domain review is needed before claiming an independently validated industry assessment; it does not prevent building and testing a clearly labeled VNDRLY assessment. No new external consultant account or credential requirement is imposed on implementation.

### Concrete initial priority order

1. Open stop-work or high-potential safety events and their outstanding corrective controls, using saved `isStopWork` / `isHighPotential` flags. All are flagged for prompt attention; do not infer imminent danger or statutory deadlines from those booleans.
2. Other unresolved corrective actions past their saved due date, followed by objectively expired/missing required role training, credentials or active-run inspections. Missing training and inspection evidence is a gap, not an invented hazard severity rating. If a task's safety priority is unknown, recommend assessment and show that uncertainty.
3. Remaining applicable assessment gaps, ordered by estimated incremental score gain per known effort. Unknown effort is not assumed to be fast; display it after equally urgent actions with supported estimates. Break remaining ties by earliest existing due date, then stable criterion ID.

No new universal overdue threshold is invented. Use saved action due dates, credential expiry and existing assigned refresher dates. Never rank a cheap course above an unresolved stop-work/high-potential control merely for points. Keep critical recommendations visible until the operational control is verified, even if that gives zero rubric points. Source updates and duplicates are audited.

### Applicability and weights

All seven groups stay in the initial assessment. Reviewed criterion-level exclusions are explicit and auditable; whole-group exclusion is not a supported v1 shortcut. Unknown applicability keeps the assessment incomplete.

Use equal weights across the seven groups for the proposed v2 score, with the 0–3 implementation scale described above. This transparent starting policy is easier to inspect than the existing unvalidated six-group weights. It is a VNDRLY choice that John must approve, not an attribution to OSHA or IOGP. Existing training completion and accepted outside credit remain usable evidence; they do not add a second ten-point pool on top of v2. Existing v1/bonus totals remain available in history and separately labeled during transition.

### Live cutover

Keep v2 in shadow mode until its versioned catalogue is approved, the isolated acceptance checks pass, and the organization has a reviewed v2 assessment with resolved applicability, current required evidence and full assessment coverage. A company library administrator explicitly accepts that organization's v2 assessment before the dashboard changes its score source. Show the v1-to-v2 breakdown, rubric version and as-of date; numerical equality is not required, but every difference must be attributable to a named criterion or versioned formula change. Incomplete organizations keep the existing source while receiving clearly labeled v2 gap recommendations and assessment coverage. Historical v1 records and separate bonus totals remain accessible. No mass automatic conversion or deployment is authorized by this design.
