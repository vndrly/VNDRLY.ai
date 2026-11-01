# Vendor safety improvement program: research and proposed scope

Research date: October 31, 2026. Status: research and scope proposal for discussion with John; no implementation or release authorization implied.

## 1. Purpose and conclusion

John's objective is to develop the placeholder safety program into something Vendors can actively use to improve their score. Existing behavior is not a constraint on the final design. This review examines public operator requirements, industry guidance, assessment platforms, certification programs, and public repositories, then proposes a VNDRLY scope.

**Recommendation: build an evidence-backed safety improvement program.** Give each Vendor a relevant set of requirements, an understandable assessment, concrete improvement tasks, supporting resources, and a review process. Improvements should earn recognition when they demonstrate stronger safety practices. Uploading documents, clicking through training, or closing an incident should not by themselves imply that work has become safer.

Keep five things distinguishable:

1. **Safety program maturity:** how well the Vendor's applicable safety practices are implemented and verified.
2. **Readiness for particular work:** whether the people, equipment, permits, and safeguards needed for this assignment are ready.
3. **Incident and exposure history:** what happened, over what period, during how much work.
4. **Evidence confidence:** what is known, independently checked, stale, disputed, or missing.
5. **Client eligibility:** the Partner's explicit contractual requirements and any controlled exceptions.

A headline score may summarize the first item. It must not erase the others. This structure is a VNDRLY design recommendation drawn from the comparisons below, not a published universal industry formula.

## 2. Method and strength of evidence

The review prioritized original operator documents, regulators, industry associations, program owners, and repository owners. Search families covered contractor prequalification, capability assessment, safety maturity, leading/lagging indicators, corrective actions, serious incidents, exposure normalization, reporting incentives, certification audits, worksite controls, and open-source EHS/PRA software.

Evidence is classified as:

- **Operator practice:** a company describes or requires a method. Strong evidence that the method is used or prescribed in that company's stated scope; not proof of causal effectiveness.
- **Authority/industry guidance:** a regulator, standards body, or industry association explains a method. Applicability depends on jurisdiction and work.
- **Commercial program:** the program owner describes its product. Useful design evidence; predictive or effectiveness claims are not independently validated here.
- **Public repository:** evidence of available software or patterns. Public code alone is not evidence of production industrial use or a validated scoring method.

This is a broad public-source review, not a claim that every company or repository was examined. Proprietary client weights, private audit results, paywalled standard clauses, and customer datasets were not available. No operator interviews or independent outcome study were conducted. Publication dates and regional scope matter; older examples below are explicitly labeled. Full-text access failed for the Diamondback document, so it is treated only as a lead supported by a search extract.

## 3. What real companies do

### Oil and gas operators and service companies

| Organization and evidence | Observed practice | Relevance to VNDRLY |
|---|---|---|
| **Shell, Deepwater Gulf of America, March 2025 contractor procedure** | The stated scope accepts ISN basic capability grades A–C; D is unacceptable without the applicable variance process. High-risk work adds capability assessment. This is a regional, contract-specific rule, not a universal ISN passing grade. | Separate baseline qualification from work-risk assessment. Store the client and rule version behind any grade. [Shell procedure](https://www.shellcontractor.com/wp-content/uploads/HSE0172-1.3.pdf). |
| **Shell contractor portal** | HSE management-system expectations and ongoing assessment extend beyond procurement. Exceptions require additional consideration and mitigation. | Include an improvement/conditional-review path, with named ownership and limits. [HSE expectations](https://www.shellcontractor.com/hse-expectations-to-work-for-shell/). |
| **Shell QGC, Australia** | Reporting guidance distinguishes contract-specific exposure and performance from whole-company information. Leading and lagging reporting supports contractor discussions. | Never combine one client's incidents with another scope's denominator. [Reporting FAQ](https://www.shell.com.au/sustainability/suppliersandcontractors/shellqgccontractors/hsse-management-system/_jcr_content/root/main/section/list/list_item.multi.stream/1694100839695/7c4250cb4f0cba10507e38a065a57c2f1e91e5fb/ariba-hsse-survey-reporting-faq-guide.pdf). |
| **ConocoPhillips Canada, December 2023 revision** | High-risk new contractors receive pre-mobilization assessment. Deficiencies require a corrective-action plan. Significant/high-risk contractor reviews consider KPIs, incident learning, and improvements; company-wide and client-directed work are distinguished. | Assess before work, verify in the field, then review performance. Improvement plans are part of the contract lifecycle. [Contractor management procedure](https://static.conocophillips.com/files/resources/contractor-management-2024.pdf). |
| **ExxonMobil** | Its personnel-safety approach emphasizes safeguards, worker/leader engagement, Start Work Checks, and learning. It distinguishes confirming safeguards are present from assessing whether they are effective. | Separate completed checklist evidence from evidence that the control works. No public numerical contractor formula was established. [Personnel safety](https://corporate.exxonmobil.com/publications/sustainability/safeguarding-people/leading-in-personnel-safety). |
| **Chevron** | Current workforce-safety material describes contractor operational excellence and prevention of serious injuries/fatalities and loss of containment. Published CHESM guidance includes assessment, inspections, and performance review. | Track implementation through the work lifecycle rather than accepting a questionnaire indefinitely. [Workforce safety](https://www.chevron.com/who-we-are/culture/operational-excellence/workforce-safety), [CHESM guidance](https://www-eproc.chevron.com/Public/GDS%20Documents/CHESM_Guidelines.pdf). |
| **Chevron Canada, historical 2013 marketing-contractor example** | Grades distinguish superior/effective performance from situations requiring oversight, improvement, restriction, or no use. | Illustrates actionable grading and escalation, but must not be represented as Chevron's current global policy. [Historical program](https://www.chevronwithtechron.com/content/dam/external/chevron/en_us/marketing-support/all-other/Canada_MC_Safety_Program09-2013.pdf). |
| **SLB** | Public HSE approach connects risk-based standards, responsibilities, implementation, monitoring, leading/lagging objectives, and review. | Company policy, task controls, competency, and assurance belong together. [HSE approach](https://www.slb.com/about/health-safety-and-environment/our-approach-to-hse). |
| **Halliburton** | Journey to Zero identifies leadership, management systems, competency, risk communication, technology/processes, and performance verification. | Broadens the program beyond training completion and incident counts. [Journey to Zero](https://www.halliburton.com/en/about-us/health-safety-environment-service-quality/journey-zero). |

**Synthesis:** these sources support a repeating operational cycle: understand the work → assess capability → address gaps → verify mobilization readiness → monitor controls → investigate and learn → reassess. A procurement grade is only one part of that cycle. VNDRLY already has assignments, people, equipment, and field workflows that could connect the cycle.

### Assessment programs with explicit scoring or improvement mechanics

| Program | What is publicly documented | Adopt / avoid |
|---|---|---|
| **Avetta Safety Maturity Index** | Its 2025 whitepaper describes a 0–100 score across five dimensions: leadership/structure, hazard identification/controls, incident management/response, training/competency, and improvement/communication. Evidence and verification influence scoring. Bands are A 76–100, B 51–75, C 26–50, D 0–25. | Strong conceptual match: assessment should identify improvement areas and change as practices mature. These are Avetta's bands, not industry-standard VNDRLY thresholds. The complete weighting formula is not established by this review. [Whitepaper](https://pages.avetta.com/rs/752-BVH-753/images/2025-SMI-Introduction-to-Safety-Maturity-Whitepaper.pdf?version=0). |
| **Avetta/NSC development and supplier support** | Avetta describes NSC collaboration and industry participation, with supplier resources tied to improvement needs. | Link each gap to help, evidence requirements, and a reassessment path. Treat product efficacy/prediction statements as commercial claims. [Program introduction](https://www.avetta.com/blog/driving-continuous-safety-improvement-introducing-avettas-safety-maturity-index). |
| **ISNetworld RAVS / RAVS 360** | RAVS reviews against hiring-client requirements; RAVS 360 uses implementation evidence such as interviews and supporting records. ISN's disclaimer says this is not a compliance guarantee, and implementation verification does not assess effectiveness or discover every hazard. | Label verification precisely. Do not display a generic “ISN certified = safe” result or assume all clients use the same passing grade. [RAVS 360](https://insights.isnetworld.com/ravs-360), [limitations](https://www.isnetworld.com/en/ravs-disclaimers). |
| **Energy Safety Canada COR** | The certification pathway requires an external audit, an overall score of at least 80%, and no element below 50%. | Demonstrates both an overall threshold and category floors. COR is a specific certification program with audit rules, not a badge VNDRLY can self-award. [COR pathway](https://www.energysafetycanada.com/cor-pathway). |
| **ABC STEP** | Construction-sector program combines management components and performance measures, with progressive recognition levels. The current application instructions and older supplier rubrics provide behavioral assessment examples. | Useful for industrial construction Vendors and progressive recognition. Do not generalize construction benchmarks or historical component counts to all oilfield services. [Current STEP application](https://step.abc.org/Step/WelcomePage), [2022 supplier rubric](https://step.abc.org/Documents/2022%20STEP%20Supplier%20Key%20Components.pdf). |
| **NSC Campbell Institute contractor practices** | Its contractor-management research describes real-company approaches, including Fluor's satisfactory / satisfactory with corrective-action plan / unsatisfactory distinction. | A practical middle state lets a Vendor improve under defined oversight rather than forcing every finding into approve/reject. This is historical practice research, not a current Fluor contract. [Contractor management tip sheets](https://www.nsc.org/getmedia/9f611063-3bc7-4cef-9c9a-43bf4d861dd7/Best-Practices-Tip-Sheets-Contractors-Safety-Mangement.pdf.aspx). |
| **Veriforce** | Public services include contractor safety-management-system plan analysis and contract-lifecycle assessment. | Relevant to document review plus continuing assessment; a public, reproducible proprietary risk formula was not established. [Expert services](https://veriforce.com/solutions/expert-services). |

Additional lead: Diamondback's public contractor-safety search extract describes quarterly contractor information scored by Veriforce and predictive modeling. The document returned 403 on full opening. Do not use its model as a specification or claim independently verified predictive accuracy. [Diamondback source](https://www.diamondbackenergy.com/static-files/faf5ab25-5ab5-4404-8c04-c7bd387ae418).

## 4. Methods that matter in oil and gas

### Contract risk and responsibility

IOGP Report 423 and its implementation materials address HSE management throughout contracting, client/contractor responsibilities, subcontractors, risk assessment, and assurance. The supporting guidance explicitly emphasizes checking capability before and after award rather than relying on paper. This is the strongest industry framework for organizing VNDRLY's lifecycle. [IOGP contractor-management resources](https://www.iogp.org/workstreams/safety/safety/hse-management-contracting/), [2017 Report 423](https://www.iogp.org/bookstore/wp-content/uploads/sites/2/woocommerce_uploads/2016/10/423-1.pdf).

**Proposed application:** company baseline + service/task risk requirements + Partner/site conditions. A gate attendant, crane contractor, and pressure-pumping company should not receive identical assessment obligations merely because they all serve oil and gas. A changed work scope triggers a readiness review.

### Critical controls and serious harm

IOGP Start Work Checks are task-level checks immediately before exposure, including a second-person verification concept and stopping/seeking help when a safeguard cannot be confirmed. They cover activities such as isolation, confined space, driving, lifting, excavation, hot work, and work at height. [IOGP explanation and implementation resources](https://www.iogp.org/blog/oil-and-gas-safety/start-work-checks-a-new-way-to-improve-safety/).

**Proposed application:** critical-control exceptions remain visible and require the correct operational response. A Vendor cannot offset an unverified isolation with extra training points. Preserve who checked what, for which task, using which procedure version, and when. Digital completion alone does not prove physical conditions.

### Occupational safety and process safety

IOGP Report 456 describes leading and lagging process-safety indicators aligned with API RP 754. These address major loss-of-containment risk and barrier health. They are distinct from ordinary injury totals. [IOGP Report 456 overview](https://www.iogp.org/blog/news/enhancing-process-safety-in-upstream-operations/).

The CSB's Texas City investigation found that reliance on low personal-injury rates obscured process-safety and culture problems. This is strong evidence against treating a low injury rate as proof that major-accident hazards are controlled. [CSB final investigation, 2007](https://www.csb.gov/assets/1/20/csbfinalreportbp.pdf?13841=).

**Proposed application:** include pressure, containment, impairment, and barrier-verification requirements for applicable work. Do not require a small gate-services Vendor to operate an entire refinery process-safety program. Detailed process-event classification needs a qualified owner and the relevant standard, not a guessed severity label.

### Leading measures and control quality

OSHA recommends using leading indicators to drive preventive action and lagging indicators to evaluate results. Its examples include participation, hazard reporting, response times, inspections, training, maintenance, and corrective actions. [Leading indicators](https://www.osha.gov/leading-indicators), [program evaluation](https://www.osha.gov/safety-management/program-evaluation).

NIOSH's hierarchy prioritizes eliminating/substituting hazards and engineering controls over controls that depend more heavily on continued human action. [Hierarchy of controls](https://www.cdc.gov/niosh/hierarchy-of-controls/about/).

**Proposed application:** evaluate the quality and effectiveness of the response, not merely the count of forms. Ten toolbox talks should not outweigh one recurring uncorrected equipment defect. An action should record the selected control, why it is appropriate, implementation proof, verification, and follow-up.

### Management-system maturity

ISO's public ISO 45001 description covers leadership, participation, planning, operations, assessment, review, and continual improvement through Plan–Do–Check–Act. It applies across organization sizes. The full standard is not reproduced or audited here. [ISO 45001 overview](https://www.iso.org/standard/45001).

**Proposed application:** use a structured maturity rubric and evidence requirements. An external certificate may support relevant criteria after verifying its entity, scope, issuer, and validity; it should not automatically generate a perfect score or imply site readiness.

### Exposure, company size, and reporting incentives

OSHA explains the incidence-rate calculation as cases × 200,000 ÷ hours worked, warns that a single case disproportionately affects small employers, and describes pooling multiple years while retaining the constant. It explicitly cautions against relying on one indicator. [OSHA rate interpretation](https://www.osha.gov/laws-regs/standardinterpretations/2016-08-23).

Example, calculated here: one case in 20,000 hours gives 10.0; one case in 200,000 hours gives 1.0. That difference is not itself a validated tenfold estimate of future risk. A three-year rate uses total cases divided by total hours, not the unweighted average of annual rates. Missing hours produce an unavailable rate, not zero.

OSHA's 2018 interpretation clarifies that incentive programs are not categorically prohibited, but must not discourage reporting; it discusses precautions for rate-based programs. Do not represent older guidance as a blanket ban on every injury-rate incentive. [2018 clarification](https://www.osha.gov/laws-regs/standardinterpretations/2018-10-11).

**Proposed application:** no direct bonus for raw near-miss volume and no loss of worker rewards simply for submitting a report. Review duplicates and quality without imposing reporting quotas. Preserve incident history while rewarding effective learning and remediation. Keep denominators, period, work scope, and data coverage visible.

### Fleet and transport

FMCSA's SMS organizes carrier performance data for oversight, while its SAFER resources provide official safety-rating information. Public SMS access has limitations. These are distinct external facts and should not become a homemade universal transport grade. [SMS](https://ai.fmcsa.dot.gov/sms), [official rating lookup guidance](https://www.fmcsa.dot.gov/faq/how-do-i-check-companys-safety-rating).

**Proposed application:** where applicable, match external records to the correct carrier identity, record source/date, and distinguish authority/insurance/rating from inspection findings and VNDRLY's own driver/equipment readiness. No assumption of an available integration or redistribution right.

## 5. Public repositories: findings and limits

| Repository inspected | Finding | Decision for VNDRLY |
|---|---|---|
| [rakhimov/scram](https://github.com/rakhimov/scram) | Fault/event-tree and probabilistic risk analysis, including uncertainty calculations. Repository identifies GPL-3.0 licensing. | Relevant to specialist engineering analysis, not contractor maturity scoring. No production oilfield Vendor-score deployment established. Do not import merely because it calculates risk. |
| [openpra-org/openpra-monorepo](https://github.com/openpra-org/openpra-monorepo) | Web/API and distributed tooling around probabilistic risk assessment; public documentation describes schemas and underlying analysis engines. [Documentation](https://openpra-org.github.io/openpra-monorepo/) identifies MIT licensing; dependencies/engines need separate review. | Possible long-term reference for structured analysis provenance. Not a ready-made contractor score or evidence of industrial validation for this use. |
| [MahatiShitole/ehs_management_system](https://github.com/MahatiShitole/ehs_management_system) | Streamlit project describes incidents, investigations, corrective actions, owners, dates, and verification. The repository listing and [application source](https://github.com/MahatiShitole/ehs_management_system/blob/main/app6.py) were inspected; a clear repository license was not established. | Workflow inspiration only. No independently established real-company deployment, validated vendor-scoring model, or approved code-reuse basis. |

No examined repository met all three tests: demonstrated industrial contractor use, a validated Vendor-improvement scoring method, and clearly suitable reuse rights. This does not prove no such repository exists. The strongest basis for the scope is operator practice and assessment guidance, not copying a hobby EHS application. No code or dependency was imported.

## 6. Current VNDRLY: what can be reused and what needs redesign

Read-only source inspection used the working tree on October 31, with HEAD `5791b987599204bc34255c1fbb1c05dd92211bdd`. Other active work was present; this is a working-tree assessment, not a claim about an untouched commit or verified live production behavior.

| Area | Observed implementation | Implication |
|---|---|---|
| Event score | `safety-score.ts`: 100 −15/open recordable −5/old open HiPo −up to10 stale-event points +up to10 recent-near-miss points, clamped to0–100. | Closure and report counts change the score without necessarily demonstrating reduced risk. No exposure normalization. |
| Company readiness | `safety-readiness.ts`: 40 incident points plus six categories worth 10 each: training, acknowledgements, credentials, drivers, inspections, corrective actions. | Useful evidence collection foundation. Equal fixed category weights and generic applicability need reconsideration. |
| Missing evidence | Readiness categories with zero required items remain provisional and earn zero, with a possible maximum shown. | Avoids awarding full credit for absence, but zero obligations, unknown obligations, and genuinely not-applicable obligations need distinct states. |
| Training/library | Adapter uses modules, completions, current published library content, assignments, and acknowledgements. | Reuse evidence links; competency must be more than watch progress or acknowledgement. |
| Credentials | Current checks include verification and validity dates; requirements need a task-specific applicability matrix. | A generic employee certificate count cannot establish competence for every hazardous task. |
| Fleet | Existing checks connect driver requirements and inspection evidence to runs/assets. | Useful inputs for a transport risk module; inspect validity duration and defect handling during detailed design. |
| Corrective actions | Readiness recognizes verified actions with a verification timestamp. | Extend to effectiveness checks, recurrence, independent verification where warranted, and preserved history. |
| Metrics wording | `safety-metrics.ts` describes a 90-day open-recordable window, but the open-row query has no 90-day filter. | Definition/display mismatch to resolve during implementation. |
| Recordable-free days | Same file measures from latest closed recordable's closure, and otherwise returns 365. | Closure date is not occurrence date; absence of a closed row does not establish 365 observed recordable-free days. |
| Fleet compliance score | `services/fleet-compliance-score.ts` gives four categories 25 points each: vehicle, driver license, insurance, and company records. It supplies deductions, remediation destinations, estimated improvement, history support, and an advisory Partner preview. | There is already a useful improvement-oriented pattern to extend. Its evidence categories are not a complete industrial safety maturity program. |
| Marketplace | The active `marketplace/partner-store.ts` path calls `complianceSummary`, which uses the canonical fleet-compliance projection when entries exist, or its stored Partner preview otherwise. The file also contains an event-score helper, but that helper is not the active lookup shown in this path. `ranking.ts` gives safety a default 20 weight in a 100-weight recommendation mix. | Marketplace does not simply use the company-readiness 60/40 score. Reconcile event, readiness, and fleet-compliance meanings explicitly, and preserve private-evidence boundaries. |

Source paths are under `artifacts/api-server/src/lib/` unless otherwise stated. Additional inspected surfaces include `company-safety-readiness.ts`, web `pages/safety-score.tsx`, and the safety dashboard card.

These findings justify redesign; they do not justify a silent production-score change during research. No database was queried or changed, and no production Vendor was assessed.

## 7. Proposed product scope

Everything below is a candidate VNDRLY design requiring scope agreement. It is not an assertion that any cited company uses this exact design.

### The Vendor experience

The main page should answer: **Where do we stand? What needs attention? What can we do next? What evidence is required? Who reviews it? What changed?**

Suggested layout:

- Program maturity score, assessment version/date, and evidence coverage.
- Separate readiness status for a selected service/assignment/site.
- Urgent control deficiencies first, regardless of point value.
- Prioritized improvement list with owner, due date, help, evidence checklist, reviewer, and review status.
- Category breakdown explaining both earned and unearned credit.
- Historical outcomes with reporting period and exposure coverage.
- Assessment history and appeal/correction access.

An example task: “Verify isolation competency for the workers assigned to this service.” The task explains the relevant requirement, shows the affected workers, accepts recognized competency evidence, routes it for review, and links the result to the applicable criterion. It does not promise that a generic training video grants authority to perform isolation.

### Candidate category model

| Category | Vendor improvement actions | Evidence beyond a policy upload |
|---|---|---|
| Leadership and worker participation | Assign accountable owners; involve workers in risk reviews; follow through on concerns. | Decisions, actions, worker input, reviewer sampling, and documented follow-through. |
| Hazard identification and critical controls | Build task-specific hazard assessments; verify safeguards; correct recurring control failures. | Relevant field observations, check records, control tests, and effectiveness review. |
| Competence and authorization | Define role/task requirements; address gaps; renew evidence; assess practical competence. | Valid credential/assessment linked to the person, task, issuer, and requirement version. |
| Equipment and operational readiness | Inspect/maintain applicable assets; resolve defects; verify readiness before use. | Asset-specific records and proof that safety-critical defects are controlled. |
| Incident response and learning | Report promptly; investigate proportionately; act on causes; verify actions. | Cause/action linkage, ownership, verification, and subsequent effectiveness evidence. |
| Emergency preparedness and improvement | Exercise relevant plans; improve after drills; review program performance. | Scenario-appropriate exercise records, identified gaps, completed changes, follow-up. |

Start with a manageable set of criteria within these categories; the exact count should follow the first service groups selected. Avoid hundreds of generic questions before learning how Vendors actually use the program.

### Candidate maturity rubric and scoring mechanics

Use behaviorally anchored levels, with category-specific definitions:

| Level | Proposed meaning |
|---|---|
| Unknown | Evidence is insufficient to assess. This is not proof of unsafe performance. |
| 0 | Assessed and absent, or demonstrably ineffective for the stated criterion. |
| 1 | Documented and assigned to an accountable owner. |
| 2 | Implemented with current records for the applicable population/work. |
| 3 | Implementation verified through suitable independent review or observation. |
| 4 | Effectiveness demonstrated and sustained through follow-up and improvement. |

The levels must specify concrete evidence. A photograph alone may show an item exists, but rarely establishes that a critical control is effective. For some requirements, credential validity is a binary condition rather than a four-level maturity question; keep that distinction.

If John wants a 0–100 headline, a candidate calculation is `100 × sum(weight × level/4) / sum(applicable weights)`. **Weights are not yet selected or validated.** Unknown evidence contributes no demonstrated credit but remains visibly unknown; report assessment coverage separately. Publish a score only after a minimum coverage rule is agreed, otherwise display “assessment incomplete.”

Not-applicable exclusions require a recorded rationale and review; Vendors cannot improve by hiding obligations. Show the service/risk profile behind comparisons. Do not compare different applicability profiles as if equal scores established equal operational risk.

Critical conditions operate outside this arithmetic. Define category floors or hold conditions for the selected work, with qualified ownership. A good average must never clear a failed task-specific safeguard. Define initial bands during implementation and version subsequent adjustments; no pilot is a prerequisite to ranking integration.

### Improving a score: the complete workflow

1. Establish company identity, workforce scope, services, jurisdictions, and applicable work risks.
2. Perform baseline assessment using existing evidence where valid.
3. Identify gaps and prioritize by potential harm and operational need, then effort and score contribution.
4. Offer understandable instructions, examples, templates, and linked training where appropriate.
5. Vendor assigns an owner, performs the work, and submits evidence.
6. Reviewer accepts, requests changes, or rejects with a criterion-specific explanation.
7. Award only the level the evidence supports; preserve before/after values and rationale.
8. Verify effectiveness where required, schedule renewal, and reopen ineffective actions.
9. Vendor can correct factual errors or appeal a decision; reviewer actions remain auditable.

Illustration only: a criterion with weight 8 moves from level 1 to level 3. With total applicable weight 100, that adds 4 maturity points. It does not erase an incident, change an official certificate, or authorize a hazardous job.

### Applicability modules for industrial/commercial oil and gas work

| Work profile | Candidate focus, subject to task analysis |
|---|---|
| Gatekeeping/security/site support | Vehicle/pedestrian interface, lone work, communications, emergency escalation, fatigue, and applicable site orientation. |
| Hauling/transport/fleet | Driver qualifications, journey/fatigue controls, inspections/defects, load securement, and applicable carrier requirements. |
| Construction/maintenance | Isolation, excavation, lifting, hot work, height, simultaneous operations, and subcontractor coordination. |
| Wellsite/pressure/production services | Pressure isolation, line of fire, containment, gas hazards, emergency response, and work authorization. |
| Electrical/instrumentation | Competency/authorization, isolation, applicable energized-work controls, testing, and equipment suitability. |
| Shop/fabrication/commercial facilities | Machinery, lifting, chemicals, fire, exposure controls, emergency plans, and contractor interfaces. |

These are scoping prompts, not complete safety procedures or a determination that every listed requirement applies. Work activity, exposure, location, and control responsibility govern applicability. Include occupational health exposures such as noise, respiratory hazards, heat, and chemicals when the work warrants them; do not reduce safety to visible injury events.

## 8. Integrity, fairness, and governance requirements

- **No empty-data perfection:** distinguish no events reported, verified zero events over a known period, and no reporting coverage.
- **No closure erasure:** maintain occurrence history separately from investigation/action status.
- **No point farming:** duplicates, copied documents, repeat views, and report volume cannot generate unbounded credit.
- **No silent denominator change:** retain population, hours, period, employment/subcontractor scope, and exclusions.
- **No automatic equivalence:** an external certificate supports only its verified scope and validity.
- **No evidence laundering:** self-attestation, document review, field observation, and effectiveness confirmation have different labels.
- **No silent regrading:** version requirements, rubric, weights, applicability decisions, and every assessment snapshot.
- **No inappropriate exposure of records:** Partners receive authorized assessment summaries; worker medical information and another Partner's confidential records are not score drill-down defaults.
- **No accidental marketplace penalty:** design and approve how unknown/provisional data affects ordering. Current ranking uses a fixed denominator; carrying that behavior forward without review would impose a commercial consequence on incomplete assessments.
- **No unowned exceptions:** if conditional readiness is permitted, name the authorized decision-maker, work scope, compensating measures, expiry, and review trigger.
- **No misleading automation:** AI may help locate relevant evidence or draft improvement guidance, but should not silently certify competence, settle incident classification, or clear critical-control holds.

Reviewer capacity is part of the product, not an afterthought. Decide who can assess documents, verify field practice, resolve disputes, and confirm effectiveness. Small Vendors need a feasible evidence path without lowering critical safety requirements. Reuse verified evidence across applicable criteria while preventing double-counting and unauthorized cross-client disclosure.

## 9. Proposed implementation sequence after scope agreement

| Stage | Deliverable | Completion evidence |
|---|---|---|
| A. Definition | Approved service groups, rubric, applicability rules, evidence standards, reviewer roles, and visibility policy. | Each criterion has an owner, reason, acceptance evidence, and review rule; representative Vendor scenarios are worked through. |
| B. Foundations | Versioned requirements, evidence linkage, assessment snapshots, applicability and coverage states. | Reproducible results for the same inputs; tenant boundaries; preserved legacy records. |
| C. Vendor improvement loop | Baseline assessment, prioritized tasks, guidance, submissions, review, corrections/appeals, history. | A Vendor can complete a real improvement from gap to verified reassessment, with a clear explanation. |
| D. Operational evidence | Connect training, credentials, library forms, incidents/actions, fleet/assets, assignments, and selected field checks. | Evidence freshness, task/person/asset identity, and revocation/expiry behavior verified. |
| E. Release validation | Verify representative sizes, risk profiles, evidence states, and ranking behavior as part of implementation. No separate pilot or shadow-only phase. | Calculation, permissions, readiness separation, and ranking acceptance cases pass. |
| F. Initial release | Include maturity-score influence on marketplace ranking immediately; reconcile every score consumer. | Web/mobile/API/assistant/plugin explanations agree on score type, scope, version, and date. Ranking integration ships with the program, not in a later phase. |

John rejected a pilot prerequisite: marketplace ranking influence is required in the initial release. Validation scenarios should include small/new Vendors, mature Vendors, mixed services, sparse history, subcontractors, and disputed or expired evidence. Monitor reviewer disagreement, gap resolution, evidence renewal, recurring defects, and reporting effects after launch, and version any needed adjustments. Do not claim the maturity score predicts rare fatalities.

Do not start with predictive machine learning. The initial need is trustworthy definitions, evidence, and an improvement workflow. Later predictive work would require sufficient longitudinal exposure data, independent validation, subgroup analysis, calibration, and monitoring for reporting bias.

### Acceptance cases to include in the eventual plan

1. New Vendor with no incident history is not assigned proven-perfect safety.
2. A Vendor with no applicable fleet work is not penalized merely for having no fleet records.
3. Closing a recordable changes response status but leaves outcome history intact.
4. Multiple duplicate near misses do not increase maturity credit.
5. A critical-control deficiency remains visible despite high scores elsewhere.
6. An expired or revoked credential changes applicable readiness and explains why.
7. One employee changing role does not retroactively alter historical denominators.
8. A Partner cannot inspect another Partner's restricted evidence through scoring.
9. Revised criteria do not silently rewrite earlier assessment snapshots.
10. A valid appeal corrects the assessment while preserving the review history.
11. Missing hours produce an unavailable incident rate, not a zero rate.
12. Identical score labels across web, mobile, marketplace, and Ask V refer to the same definition or explicitly identify different assessments.

## 10. Decisions to make with John

| Decision | Recommended starting point | Why it matters |
|---|---|---|
| What the number means | Verified safety-program maturity, with separate work readiness and outcome history. | Prevents a single number from implying universal safety approval. |
| Vendor and service coverage — approved | Common company-level foundation for all Vendors, with additional requirements based on the services they actually perform. | Provides relevant improvement paths without imposing unrelated service requirements. |
| Who verifies | Vendor supplies evidence; authorized reviewer verifies; field effectiveness requires a suitable observer. | Determines operating cost, trust, and turnaround. |
| External certifications | Accept verified evidence toward mapped requirements; do not require every Vendor to buy a third-party subscription. | Supports smaller Vendors and existing programs without false equivalence. |
| Marketplace effect — approved | Maturity score influences ranking in the initial release, with no pilot prerequisite. Job/site readiness remains separate. | John requires this integration now, not as a deferred phase. |
| Visibility | Vendor sees full improvement detail; Partner sees authorized, scope-specific results; protect worker/private records. | Sets the permissions and evidence-sharing design. |

### Agreed decisions

- John explicitly rejected visible Demo labels on CompanyGo score surfaces. Remove those labels; retain internal fixture provenance so fictional evidence is not mistaken for real-company verification. John also identified missing Library resources; generic links alone do not satisfy the supporting-resource connection.
- John explicitly rejected legacy-score preservation and authorized the transition: MidCon has not completed safety requirements and starts incomplete with zero verified maturity credit; the existing fictional CompanyGo accounts receive clearly labeled synthetic examples; discard old safety scores rather than carrying them into the new program. Preserve unrelated company/operational records and incident history. This supersedes the earlier proposed legacy-score transition.
- John approved scoring-rule change governance: version every requirement, weight, and credit rule. Notify Vendors of changes, affected requirements, and effective dates. Preserve previous assessments unchanged in history; new calculations identify the rule version used so score changes are explainable.
- John approved service-change handling: adding a service automatically adds applicable safety requirements and improvement tasks, reusing existing evidence where it still matches. Removing a service requires review before its requirements stop affecting the score. Active job/site obligations and historical assessments remain intact.
- John approved review ownership and turnaround: each evidence submission receives a named reviewer, visible status, and due date. Overdue reviews trigger reminders and escalation to another authorized reviewer. Pending submissions earn no new credit. Existing verified credit remains until its supporting evidence expires, is revoked, or is superseded by a verified finding. Specific review deadlines remain to be defined.
- John approved direct links from each requirement to relevant Library policies, forms, training, and evidence examples. Vendors may use these resources or submit valid equivalent external evidence. Completing Library content supplies evidence for review and does not automatically grant full maturity credit. John requested a separate research chat to inventory the needed resources using public examples of real-world company use, with a valuable cross-section for oil and gas.
- John approved retaining the existing 20% safety share of marketplace ranking and using the new verified maturity score for that share. Other ranking weights remain unchanged. An 80/100 maturity score contributes 16 of 100 available ranking points. Job/site eligibility remains separate.
- John approved not-applicable handling: Vendors request exclusion with a reason; VNDRLY reviews company-level requests and Partners review job/site requests. Approved exclusions earn no points and are removed from applicable requirement calculations; remaining requirements share the category's fixed weight. An apparently inapplicable entire category requires review and never automatically earns full credit.
- John approved requirement credit progression: missing/insufficient evidence 0%; documented practice with an accountable owner 25%; implementation supported by current records 50%; implementation checked through appropriate review or observation 75%; effectiveness demonstrated through follow-up 100%. Higher levels must satisfy earlier levels. Missing evidence remains distinct from confirmed failure, although neither earns credit.
- John approved category weights totaling 100: leadership and worker participation 15; hazard identification and controls 25; competence and authorization 20; equipment and operational readiness 15; incident response and learning 15; emergency preparedness and improvement 10. Keep category weights consistent across Vendors and tailor requirements within categories to actual services. These are VNDRLY design weights, not an industry-standard formula; this decision supersedes earlier statements that category weights are pending.
- John approved a transparent 0–100 maturity score with six categories: leadership and worker participation; hazard identification and controls; competence and authorization; equipment and operational readiness; incident response and learning; emergency preparedness and improvement. Each category shows earned credit, evidence, and improvement tasks. Category weights remain pending agreement.
- John approved incident treatment: an incident does not automatically subtract maturity points. Verified findings of missing or ineffective safety practices can reduce the relevant credit; verified improvements can restore it. Incident history remains visible and is not erased by closing an investigation. Critical findings affect job/site readiness separately.
- John approved new/incomplete assessment treatment: display "Assessment incomplete" with verified progress and outstanding requirements. Missing evidence earns no credit but is not labeled a confirmed safety failure. Marketplace ranking uses earned, verified maturity points from the start, with incomplete status visible and no default perfect score.
- John approved corrections and appeals: Vendors can challenge rejected submissions or scoring errors with supporting evidence; the responsible VNDRLY or Partner reviewer provides a documented decision, with unresolved disputes escalating to a different authorized reviewer. Keep every decision in history. Filing an appeal alone never restores score credit or clears job/site readiness restrictions.
- John approved advance renewal reminders and removal of affected score credit when evidence expires until it is renewed and verified. Preserve assessment history, explain the change, provide a renewal task, and update job/site readiness separately wherever the evidence is required.
- John approved the improvement workflow: each unmet requirement becomes a task explaining what to do, linking supporting Library resources, specifying evidence and reviewer, and explaining the score effect. Credit increases only when verified evidence supports the required level; uploads or training clicks alone do not earn full credit.
- John approved a common company-level foundation for all Vendors, with additional requirements based on the services they actually perform. This replaces the proposed restriction to 2–3 initial service groups.
- John approved visibility: Vendors see their full assessment and improvement tasks; Partners see verified scores, category breakdowns, and relevant job/site evidence. Private worker records and other Partners' confidential information remain restricted.
- John requires maturity-score influence on marketplace ranking in the initial release. No pilot, shadow-only period, or later activation prerequisite; adjustments can follow release. This records the scope decision, not completed implementation.
- John approved accepting valid external evidence toward matching requirements, with no automatic perfect score. Review must establish the relevant company/person, requirement, scope, and validity.
- John approved: the main score represents verified safety-program maturity. Job readiness and incident history remain separate visible measures.
- John requested a direct Library link from the safety card, connecting the safety surface to supporting resources.
- John approved this division: VNDRLY verifies company-level evidence; hiring Partners verify job and site requirements. Accepted evidence carries forward within its scope and validity. Dual approval of every submission is not required. Disagreement handling remains to be defined.

Remaining scope decisions: applicable service groups, verification ownership, external evidence recognition, marketplace effects, and visibility. The scoring redesign remains in scope definition; approving its meaning does not mean it has been implemented.

Once these decisions are made, the next deliverable is an implementation plan with concrete screens, data contracts, rules, migrations, acceptance tests, and rollout boundaries. No application code, database records, scoring outcomes, or deployed services were changed for this research.
