# Safety Rubric Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver an evidence-backed VNDRLY Safety Rubric with real company assessments and actionable, explainable recommendations.

**Architecture:** A versioned shared catalogue and pure scoring/ranking engine feed organization-scoped evidence review and the existing background projection worker. Web and iOS consume the same saved projection. Keep legacy scores, bonus totals and operational safety workflows separate through an explicit organization-level cutover.

**Tech Stack:** Existing TypeScript, Zod, Express, Drizzle/PostgreSQL, React/React Query and React Native/Expo. No new dependency or external service.

**Spec:** `docs/superpowers/specs/2026-12-01-safety-rubric-design.md` — design/defaults approved December 1, 2026.

## Global Constraints

- “Safety Rubric” is the working product name; the result is a VNDRLY assessment, not an OSHA-issued score or IOGP certification.
- “Use four implementation ratings: 0 not implemented; 1 partly implemented; 2 substantially implemented with remaining deficiencies; 3 fully implemented.”
- “Unassessed” is a separate state. Preserve all seven equally weighted groups; do not renormalize away missing evidence.
- “Not applicable” requires documented reviewer justification. Whole groups cannot disappear; each group retains an applicable criterion.
- “Uploading a document only supplies evidence.” Credit follows verified implementation, with source/version/expiry tracking.
- Preserve legacy scores and bonus totals; never duplicate existing internal/outside training credit in v2.
- Read saved projections on page GETs; only the worker computes and refreshes them.
- Existing company-library administrators review; this feature grants no new access. Keep private medical data and anonymous reporters out of explanations.
- No shared-database test writes, destructive migration, database reset, changed demo credentials, MidCon notification resumption, unrelated Gate edits or publication.
- Preserve the dirty working tree. Stage only this feature's reviewed files when committing a task; never stage all repository changes.

## Review Focus

1. Role, membership or organization changes while a review is open must fail reauthorization rather than save in the wrong company — Task 4.
2. Evidence revocation or curriculum changes must remove stale credit without rewriting historical assessment snapshots — Tasks 3 and 5.
3. Excluding criteria or leaving a whole group unresolved must not fabricate a complete higher score — Task 2.
4. Recommendations sharing one evidence action must not promise duplicate gains; absent effort/severity must remain unknown — Task 6.
5. Concurrent reviewers and delayed projections must not overwrite newer work or cut over with stale evidence — Tasks 4, 5 and 8.

## Commands and execution discipline

Run pure shared tests with `corepack pnpm --filter @workspace/api-zod exec vitest run <file>`. Confirm the package's actual test configuration before adding a new test file.

Run API tests through the isolated database wrapper, never a shared connection:
`corepack pnpm --filter @workspace/api-server exec tsx scripts/run-with-test-db.ts -- corepack pnpm exec vitest run --no-file-parallelism <test-path>`.

Run web tests with `corepack pnpm --filter @workspace/vndrly exec vitest run <test-path>`. Use `corepack pnpm --filter @workspace/vndrly-mobile run test -- <test-path>` for mobile after checking its current runner arguments.

For each task: write the named failing cases, inspect the expected failure, implement the smallest change, rerun the focused cases, then commit only that task's files after checking `git diff --cached`. Existing unrelated failures are recorded, not silently attributed to this work or fixed outside scope.

### Task 1: Author the versioned criterion catalogue and source crosswalk

**Files:**
- Create `lib/api-zod/src/safety-rubric-catalogue.ts`, `lib/api-zod/src/safety-rubric-catalogue.test.ts`.
- Create `docs/safety-rubric/source-crosswalk.md`.
- Modify `lib/api-zod/src/index.ts` exports.

**Interfaces:** Export `RubricGroupId` as the seven stable IDs `leadership`, `participation`, `identification`, `controls`, `training`, `improvement`, `coordination`. Export `RubricCriterion` with `id`, `groupId`, `sourceRefs`, `applicabilityRuleId`, `ratingAnchors`, `evidenceRuleId`, `reviewPolicyId`; export immutable `SAFETY_RUBRIC_V2` with `version`, `groups`, `criteria` and `sourceEditions`.

- [ ] Write catalogue tests: exactly seven groups, unique criterion IDs, valid references, four anchors per criterion and no duplicate scoring identities across source mappings.
- [ ] Run the catalogue tests; confirm failure because the catalogue/exports do not exist.
- [ ] Inspect every OSHA audit action item and author the complete criterion list with page/section references. Inspect the IOGP report/tool through its normal supported access before completing its crosswalk. If lawful source access is unavailable, record the exact unfinished mapping and continue OSHA catalogue work; never invent an IOGP scoring method.
- [ ] Define criterion-specific evidence and anchors, applicable service/role conditions, and review freshness policies. Use existing requirement rules where valid. Explain every exclusion and overlap in the crosswalk; distinguish source requirements from VNDRLY numeric policy.
- [ ] Rerun catalogue tests. Review the content artefact with John before treating the catalogue as approved for live scoring; the approved design does not imply approval of source mappings that had not yet been authored.
- [ ] Commit only the catalogue, exports, tests and source crosswalk after checking the staged diff.

### Task 2: Implement pure assessment scoring and gain simulation

**Files:**
- Create `lib/api-zod/src/safety-rubric.ts`, `lib/api-zod/src/safety-rubric.test.ts`.
- Modify shared exports; leave `safety-maturity.ts` v1 behavior intact.

**Interfaces:** Export Zod-backed types `RubricAssessment`, `RubricCriterionReview`, `RubricScore`, `RubricActionChange`, `SafetyRubricProjection`. `scoreSafetyRubric(catalogue, assessment): RubricScore` returns `earnedPoints`, `possiblePoints`, `assessedCoverage`, `complete`, `groups`, `explanations`. `simulateRubricAction(catalogue, assessment, changes): {deltaPoints:number;score:RubricScore}` applies a set of unique criterion changes without side effects. Assessment includes organization scope, catalogue version, revision and criterion evidence/review snapshots.

- [ ] Write tests asserting all fully implemented = 100, all verified absent = 0 and complete, all unknown = incomplete with interval 0–100, and a single group's 0-to-3 improvement = 100/7 before display rounding.
- [ ] Add tests for mixed N/A and unknown applicability, rejected whole-group exclusions, empty groups, duplicate IDs, invalid ratings, mismatched catalogue versions and precision. Unknown criteria remain in applicable denominators; reviewed N/A criteria leave only their group's criterion denominator, not the seven-group denominator.
- [ ] Run focused shared tests and inspect expected failures.
- [ ] Implement schema validation and exact calculation; retain full precision internally and round only presentation. Gain simulation compares recomputed totals and returns zero when no incremental points are earned.
- [ ] Verify legacy v1 tests still pass and synthetic scoring/gain tests pass. Commit only this task.

### Task 3: Map existing records into evidence facts and applicability

**Files:**
- Create `artifacts/api-server/src/lib/safety-rubric-evidence.ts` and corresponding test.
- Read/reuse `company-required-training.ts`, `company-safety-readiness.ts`, `safety-training-requirements.ts`, `safety-library-links.ts` and existing certificate verification helpers.

**Interfaces:** `collectSafetyRubricEvidence(owner:WorkHubOwner, catalogueVersion:string, asOf:Date): Promise<RubricEvidenceContext>`. Context contains authorized role/service scope, typed evidence facts with source ID/version/hash/expiry, unresolved applicability and supported action links. No private source content appears in the projected public explanation.

- [ ] Test a synthetic company's internal completion and accepted outside certificate covering the same membership/topic: one credit only; an unrelated role's course is not required.
- [ ] Test expired, revoked, wrong-source-hash and wrong-membership evidence, unresolved service mappings, verified and unverified corrective-action closure, and unavailable integrations.
- [ ] Run isolated API tests to confirm failure; implement scoped evidence reads with the existing helpers. Do not equate a published policy with operational implementation or auto-rate qualitative evidence.
- [ ] Verify evidence removal changes the current facts but leaves immutable historical snapshots untouched. Run isolated focused tests, then commit only this task.

### Task 4: Add organization-scoped draft, review and acceptance storage

**Files:**
- Modify `lib/db/src/schema/safetyMaturity.ts` additively.
- Create `artifacts/api-server/scripts/migrate-safety-rubric.ts` following guarded migration patterns; register its `migrate:safety-rubric` script.
- Create `artifacts/api-server/src/services/safety-rubric-assessments.ts` and tests.
- Create `artifacts/api-server/src/routes/safety-rubric.ts` and route tests; mount through the existing API router pattern.

**Storage decision:** Preserve `assessment` exactly. Add nullable JSONB `rubric_state`, JSONB `rubric_history` with an empty-array default, and integer `rubric_revision` with zero default to the existing organization row through guarded `ADD COLUMN IF NOT EXISTS`. Store versioned draft/current assessment and accepted source version in state; append immutable review/acceptance snapshots atomically to history. If no row exists, insert an empty legacy assessment object `{}` rather than fabricate a legacy/demo score. Do not modify an existing legacy object. Verify concurrent revision updates transactionally.

**Interfaces:** `readRubricAssessment(actor): Promise<RubricAssessmentEnvelope>`; `saveRubricDraft(actor,input:{expectedRevision:number;assessment:RubricAssessment}): Promise<RubricAssessmentEnvelope>`; `reviewRubricCriterion(actor,input:{expectedRevision:number;criterionId:string;rating:0|1|2|3|null;applicability:'applicable'|'not_applicable'|'unassessed';rationale:string;evidenceRefs:RubricEvidenceRef[]}): Promise<RubricAssessmentEnvelope>`; `acceptRubricAssessment(actor,{expectedRevision:number}): Promise<RubricAssessmentEnvelope>`.

Routes: authenticated GET/PUT `/safety/rubric/assessment`, POST `/safety/rubric/reviews`, POST `/safety/rubric/accept`. Resolve owner from existing library authority, never trust an arbitrary body organization. Authorization inherits existing scope; company library administrators review/accept. Record self-review, actor and timestamps.

- [ ] Write isolated migration tests for repeated apply, schema conflict detection and preservation of old assessment JSON/history; test draft creation without a fake v1 score.
- [ ] Write route tests for unauthenticated, cross-company, non-admin review, switched active membership, stale revision and concurrent review/accept requests. Assert no partial history append on failure.
- [ ] Run the isolated tests to confirm failures; implement the guarded migration, scoped storage transactions and routes.
- [ ] Test that unsupported whole-group N/A, missing evidence/rationale and expired evidence cannot be accepted as a complete assessment. Drafts may remain incomplete.
- [ ] Run isolated tests, inspect the staged files, then commit only this task. Do not run the migration on the shared database as part of testing.

### Task 5: Build saved rubric projections and expiry invalidation

**Files:**
- Create `artifacts/api-server/src/lib/company-safety-rubric.ts` and tests.
- Modify `artifacts/api-server/src/work-hub/training-projection-worker.ts` and existing owner invalidation hooks.
- Extend the rubric routes with GET `/safety/rubric` returning `SafetyRubricProjection`.

**Interfaces:** `storedCompanySafetyRubric(owner:WorkHubOwner):Promise<SafetyRubricProjection>` uses the existing worker build context and `storedTrainingProjection` with an owner-scoped `:safety-rubric:v2` key. Public reads retrieve stored payloads only. Projection contains rubric version, assessment revision, evidence fingerprint, as-of time, coverage, score and later recommendations.

- [ ] Test GET never computes/enqueues work, no cross-company projection reuse, identical inputs produce identical results, and absent projection returns the existing explicit unavailable contract rather than a fake zero score.
- [ ] Test revoked/expired evidence and changed curriculum invalidate affected current ratings and point estimates, while historical accepted snapshots remain unchanged.
- [ ] Run isolated failures; implement worker integration and reuse existing scheduled expiry refresh and invalidation queue. No page-triggered recalculation.
- [ ] Test delayed worker results cannot overwrite newer assessment/evidence revisions or approve a stale cutover. Run isolated focused suites, then commit only this task.

### Task 6: Produce deterministic prioritized recommendations

**Files:**
- Create `artifacts/api-server/src/lib/safety-rubric-recommendations.ts` and tests.
- Extend `company-safety-rubric.ts` to include recommendations during worker builds.

**Interfaces:** `recommendRubricActions(input:{catalogue;assessment;evidence:RubricEvidenceContext;asOf:Date;limit:number}): RubricRecommendation[]`. Recommendation has stable ID, criterion IDs, evidence action identity, reason, owner, existing due date, priority band, current/target conditions, required evidence, `deltaPoints` or range, effort minutes/confidence or null, and an authorized action link. Default limit = 3.

- [ ] Test open stop-work/high-potential issues beat cheap point gains, even at zero gain. Do not derive severity from a course code or boolean alone; use those flags only for the approved priority band.
- [ ] Test overdue saved due dates, expired required qualifications and active-run inspections precede ordinary gaps. No invented universal deadline; unknown severity produces an assessment action.
- [ ] Test known-effort gain-per-effort ordering, unknown effort sorting after equally urgent supported estimates, stable ties, duplicate evidence actions, prerequisite dependencies and conflicting target changes.
- [ ] Run isolated failures; implement a deterministic generator/ranker. Use `simulateRubricAction` for incremental gains and re-simulate selected bundles so shared evidence does not multiply promised gains.
- [ ] Assert accepted simulated changes yield the predicted score, zero-gain safety work remains useful, unavailable/stale evidence cannot create confident point promises, and already completed work disappears. Run tests, then commit only this task.

### Task 7: Connect web and iOS to the same assessment and recommendations

**Files:**
- Create `artifacts/vndrly/src/hooks/use-safety-rubric.ts` and rubric detail/review components under `components/safety-rubric/`, with focused component tests.
- Modify `artifacts/vndrly/src/components/safety-dashboard-card.tsx` and `safety-maturity-summary.tsx` to integrate details while preserving legacy displays.
- Modify `artifacts/vndrly-mobile/app/safety-score.tsx` and its existing `__tests__/safety-score.test.tsx`; add a mobile rubric review/detail component where existing route patterns place it.
- Add matching English/Spanish locale keys in both artifacts; preserve locale parity.

**Interfaces:** Both clients read shared `SafetyRubricProjection` and `RubricAssessmentEnvelope` schemas. Writes consume Task 4 routes with revision checks. The existing dashboard legacy source remains until Task 8 acceptance; show up to three v2 actions and assessment coverage under an explicit v2/shadow label before cutover.

- [ ] Test concrete recommendation reasons/evidence/action links, “Safety Rubric” naming, zero-gain safety actions, unknown effort, incomplete coverage and N/A rationale. No generic status banner or insurance/compliance promise.
- [ ] Test review forms preserve entered work on stale-revision responses, display changed scope, and cannot submit through newly revoked permissions. Deep links must resolve in the authorized portal.
- [ ] Run web/mobile tests to verify failures; implement using existing branded selectors, controls and approved web layout patterns. Keep incident outcomes, readiness and legacy bonus visibly distinct; do not use the v2 score in worker eligibility or vendor disqualification.
- [ ] Verify iPhone/iPad and desktop layouts in a separate test surface without taking over John's mouse. The same saved fixture must show the same points/recommendations on both clients.
- [ ] Run focused tests and `corepack pnpm lint:i18n`. Commit only this task after staged review.

### Task 8: Prove shadow comparison and explicit cutover

**Files:**
- Add `artifacts/api-server/src/services/safety-rubric-cutover.test.ts`.
- Add a synthetic end-to-end rubric fixture and scenario in `lib/e2e/tests/safety-rubric.spec.ts` following current e2e directory conventions.
- Extend `docs/safety-rubric/source-crosswalk.md` with verified example calculations and evidence trace.

**Interfaces:** Acceptance requires approved catalogue version, full assessment coverage, resolved applicability, current evidence fingerprint and matching assessment revision. Store the organization-admin acceptance event with accepted projection/version. Public score selection uses that explicit accepted source only; never auto-convert all organizations.

- [ ] Test synthetic submit → review → worker build → recommendation → accepted evidence → recompute → compare → administrator acceptance. Assert all numeric differences from v1 have a traceable criterion/formula reason; equal old/new totals are not required.
- [ ] Test incomplete/stale assessments cannot cut over, acceptance cannot race a changed role/evidence revision, historical/bonus data remains accessible and the incident/stop-work workflows are untouched.
- [ ] Run isolated API/e2e failures, implement the minimal source-selection wiring, then run focused API/e2e plus web/mobile tests.
- [ ] Batch the repository's required typechecks and applicable validation gates at the final integration checkpoint; reuse unchanged passing evidence. Record unrelated failures precisely. Do not declare deployed or ship without a separate publication instruction.
- [ ] Verify the canonical local preview against the intended working tree, then stage only the feature's files and commit the completed implementation. Preserve unrelated changes.

## Self-review

Catalogue/source mapping → Task 1; scoring/N/A/unknown intervals and gain → Task 2; existing records and no double credit → Task 3; real evidence reviews/history/permissions → Task 4; stored reads/expiry/concurrency → Task 5; urgency/gain/effort/dependencies → Task 6; web/iOS/locale/layout → Task 7; legacy preservation/shadow/acceptance → Task 8. All five Review Focus cases have named tests. Types used downstream are defined by the upstream Interfaces blocks; no new external service is planned.

## Execution handoff

Recommended method: native implementation in this session with a final independent review. The tasks depend closely on shared schemas, evidence identities and projection interfaces, so one implementer avoids repeated handoff overhead. The design is approved; the implementation plan and execution-method choice are the next review, not a repeat request to approve the design.
