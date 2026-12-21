# VNDRLY/U qualification package crosswalk

Use [the curriculum index](qualification-curriculum-index.json) for the exact 114 catalog names, the flagship and each required assignment sequence. This crosswalk uses abbreviated program names where an issuer code identifies the scope.

The external credential catalog defines the comparison set. The source in each curriculum-index entry identifies the benchmark used for training or assessment. It may point to an examination outline, candidate handbook or technical standard that is more specific than the catalog reference. Each row identifies instructional material and evidence that must be present in the individual package. A file in the evidence column establishes authored coverage of its stated scenario. Completion requires the complete scope and an assessment of each required skill.

## Verify the review materials

From the repository root, run `pnpm run test:curriculum`. The curriculum tests check exact roster coverage, material paths, assigned lesson dependencies, referenced course IDs and structured exam keys. The current 115-package index assigns 127 distinct files. Every assigned file is present, nonempty and tracked or staged in Git. Use that inventory to verify a complete checkout for review. The staged external catalog matches release commit 7d2a81ed, and the roster test verifies that the package names match all 114 released catalog entries plus the flagship. The bundle tests cover the separate 50-bundle build. To review the instructional coverage for an individual package, compare the benchmark objective with the teaching section, scored prompt and key, and observed task and passing criteria. Record the supporting section for each objective and identify any objectives assessed only through employer or issuer evidence. Use the qualification index as the review entry point for all 115 packages. The existing 50-bundle publication build covers a different roster and does not exercise the qualification index.

## Reuse of existing course bundles

When reviewing a package, open its index entry first. Read the exact benchmark for the named product, then trace the sequence to its assigned lessons, scored decisions and observed work. For an OG course, open the source module or resolve the published course via the bundle coverage mapping. Retain separate evidence for each item the index requires. A passing bundle build establishes the integrity of its 50-program publication and the associated course files. Review the 115-package index directly for its broader coverage and for practicals that live outside the published knowledge courses.

When the sequence names an OG course, use the entry with that ID in the assigned curriculum module. For supporting bundles, the course and lesson mappings are in `certifications-50/bundle-coverage.json`. Assign those supporting courses as preparation for the applicable credential scope below, then administer the named assessment and practical. For rows with several credential scopes, select the corresponding assessment independently. Bundle completion establishes the recorded coursework; retain separate scores and evaluator evidence for each performance assessment.

| Supporting bundle | Catalog scope | Assessment and practical |
| --- | --- | --- |
| OG02 | IADC RigPass | `drilling-site-orientation.md` |
| OG03 | Veriforce H2S Clear, OPITO 9014 | `h2s-field-readiness.md`, `h2s-escape-assessment.md` |
| OG06 | First Aid / CPR / AED | `first-aid-cpr-aed-practical.md` |
| OG07 | Confined Space Entry Qualification | `confined-space-entry.md`, permit-space section of `certifications-50/entry-and-energy-workplace-assessments.md` |
| OG08 | Lockout / Tagout Authorized Employee | `lockout-authorized-employee.md`, authorized-employee section of `certifications-50/entry-and-energy-workplace-assessments.md` |
| OG09 | Fall Protection Competent Person | `certifications-50/fall-protection-competent-person.md` |
| OG11 | Powered Industrial Truck Operator | `certifications-50/powered-industrial-truck-workplace-assessment.md` |
| OG12 | CCO Mobile Crane Operator | `mobile-crane-operating-practical.md` |
| OG15, resolved in the index as G92, H04, H11, H10, C01, C04 and C10 | Pipeline Operator Qualification (OQ) | `pipeline-oq-task-assessment.md` |
| OG20 | API 510 | `pressure-vessel-thickness-assessment.md` |
| OG21 | API 570 | `piping-circuit-inspection.md` |
| OG22 | API 653 | `tank-settlement-inspection.md` |
| OG23 | API 1169, API 1184 | `mainline-pipeline-construction-inspection.md`, `pipeline-facility-construction-inspection.md` |
| OG24 | AWS Certified Welding Inspector (CWI) | `welding-inspector-practical.md` |
| OG28 | OPITO 9240 and 9242 | `gas-monitor-instrument-practical.md`, `gas-testing-permit-handoff.md` |
| OG32 | CCO Signalperson | `crane-signalperson-assessment.md` |
| OG33 | CCO Rigger Levels I and II | `rigger-levels-workplace-assessment.md` |
| OG34 | Mobile Elevating Work Platform Operator | `mewp-operator-assessment.md` |
| OG44 | AWS Certified Welder | `welder-performance-practical.md` |
| OG45 | AMPP Coatings Inspector levels 1–3 | `coatings-inspector-level-one.md`, `coatings-inspector-level-two.md`, `coatings-inspector-level-three.md` |
| OG46 | API 571 | `damage-mechanism-investigation.md` |
| OG47 | API 580 | `risk-based-inspection-assessment.md` |
| OG50 | USCG Merchant Mariner Credential (MMC), basic training component | `maritime-muster-survival.md` |
| OG13 | Commercial Driver License (CDL), class and endorsement preparation | `class-a-vehicle-control-assessment.md`, `class-b-straight-truck-assessment.md`, `passenger-vehicle-driver-assessment.md`, `multi-trailer-driver-assessment.md`, `tank-vehicle-driver-assessment.md`, `hazmat-driver-assessment.md` |
| OG16 | IADC WellSharp Drilling and Well Servicing | `wellsharp-drilling-trip-volume.md`, `wellsharp-well-servicing-workover.md` |
| OG17 | OPITO BOSIET | `offshore-initial-survival.md`, `huet-dry-preparation.md`, `first-aid-cpr-aed-practical.md` |
| OG18 | OPITO HUET | `huet-dry-preparation.md` |
| OG19 | OPITO FOET | `offshore-survival-refresher.md`, `huet-dry-preparation.md`, `first-aid-cpr-aed-practical.md` |
| OG42 | IWCF Drilling Well Control and Well Intervention Pressure Control | `drilling-well-control-simulator.md`, `well-intervention-pressure-control.md` |

## Inspection and examination

| Catalog credential | Authored evidence | Audit of remaining assessment scope |
| --- | --- | --- |
| API 510 Pressure Vessel Inspector | `pressure-vessel-thickness-assessment.md` | Inspect external and internal condition, establish pressure limits, review repairs and alterations, and justify examination intervals. Thickness trends cover one input to those decisions. |
| API 570 Piping Inspector | `piping-circuit-inspection.md` | Assess injection points, dead legs and localized damage, then distinguish inspection, repair, alteration and rerating decisions. |
| API 653 Aboveground Storage Tank Inspector | `tank-settlement-inspection.md` | Assess floor, shell and roof condition, settlement type, repairs and examination records before a return-to-service recommendation. |
| API 571 Corrosion and Materials | `damage-mechanism-investigation.md` | Require identification and prioritization across thinning, cracking, metallurgical damage and high-temperature service using service evidence. |
| API 577 Welding Inspection and Metallurgy | `welding-metallurgy-review.md` | Check procedure and performance records, consumables, preheat and heat-treatment records, inspection selection and disposition across multiple processes. |
| API 580 Risk Based Inspection | `risk-based-inspection-assessment.md` | Test scenario definition, data uncertainty, changes in risk and the effect of inspection or mitigation on the resulting plan. |
| API QUPA | `phased-array-weld-coverage.md` | Validate the applicable procedure and assessment envelope against the current API program. |
| API QUSE | `ultrasonic-sizing-practical.md` | Audit sizing method, allowed tolerances, blind specimens, repeatability and reporting against the applicable scope. |
| API QUSEPA | `ultrasonic-sizing-practical.md`, `phased-array-weld-coverage.md` | Demonstrate crack-height sizing with a phased-array setup and traceable evidence of the measured crack endpoints. |
| API QUTE | `ultrasonic-detection-practical.md` | Test blind detection and false calls over the required discontinuity and geometry range. |
| API QUTE (M) | `ultrasonic-detection-practical.md` | Verify a manual search and calibration sequence specifically, including coverage and reporting. |
| API QUTE (PA) | `phased-array-weld-coverage.md`, `ultrasonic-detection-practical.md` | For the manually applied benchmark, retain the valid setup and reference checks, blind indication report, and separate detection, characterization, sizing and false-call scores. For assigned encoded work, also retain the failed registration check, affected raw file and verified reacquisition evidence. |
| API QUTETM | `ultrasonic-thickness-practical.md` | Check repeatability, representative calibration, invalid echoes and traceable locations under realistic material and surface conditions. |
| ASNT NDT Level II | `ndt-level-two-magnetic-particle.md`, `ndt-level-two-penetrant.md`, `ndt-level-two-radiographic-interpretation.md`, `ndt-level-two-eddy-current.md`, `ndt-level-two-visual-testing.md`, UT practicals above | Audit every offered method and certification scheme separately. Interpretation evidence applies to the technique assessed. |
| ASNT NDT Level III | `ndt-level-three-procedure-review.md` | Check method-specific procedural authority, technique selection, interpretation and technical oversight as well as general Level III knowledge. |
| ASNT 9712 Level II | `ndt-level-two-magnetic-particle.md`, `ndt-level-two-penetrant.md`, `ndt-level-two-radiographic-interpretation.md`, `ultrasonic-detection-practical.md`, `ultrasonic-thickness-practical.md` | Verify method, sector and technique against the selected 9712 scope and its applicable practical evidence. |

## Construction, fabrication and equipment inspection

| Catalog credential | Authored evidence | Audit of remaining assessment scope |
| --- | --- | --- |
| API 936 Refractory Personnel | `refractory-installation-assessment.md` | Verify installation methods, sampling, curing, dryout and disposition under the applicable installation specification. |
| API 982 Refractory Inspector | `refractory-in-service-assessment.md` | Assess in-service lining condition, extent mapping, operating history and repair recommendations. |
| API 1169 Pipeline Construction Inspector | `mainline-pipeline-construction-inspection.md` | Audit inspection coverage across construction stages and records, including environmental controls and restoration. |
| API 1184 Pipeline Facility Construction Inspector | `pipeline-facility-construction-inspection.md` | Verify facility installation and turnover across piping, equipment, civil and interdisciplinary hold points. |
| API BFJA Bolted Flange Joint Assembler | `bolted-flange-joint-assessments.md` | Score joint identification, component checks, approved tightening sequence and assembly documentation. |
| API BFJI Bolted Flange Joint Inspector | `bolted-flange-joint-assessments.md` | Score independent verification of setup, inspection evidence and disposition of assembly exceptions. |
| API SIFE Source Inspector - Fixed Equipment | `fixed-equipment-source-inspection.md` | Verify document review, fabrication traceability, examination and test evidence, and release decisions. |
| API SIRE Source Inspector - Rotating Equipment | `rotating-equipment-source-inspection.md` | Check the inspection plan across mechanical run, performance and shipment readiness records. |
| API SIEE Source Inspector - Electrical Equipment | `electrical-equipment-source-inspection.md` | Verify inspection and factory acceptance evidence by equipment type and configuration. |
| API LSP Long Seam Pipeline | `long-seam-pipeline-practical.md` | Require a blind long-seam performance demonstration with independent scoring of coverage, detection, dimensions and reporting. |
| AWS Certified Welding Inspector (CWI) | `welding-inspector-practical.md` | Check inspection knowledge, code application and measured practical work across the selected scope. |
| AWS Certified Welder | `welder-performance-practical.md` | Verify performance separately by applicable welding process, position, procedure and material scope. |

## Coatings and corrosion

| Catalog credential | Authored evidence | Scope to verify |
| --- | --- | --- |
| AMPP Basic Coatings Inspector | `coatings-inspector-level-one.md` | Climate and surface preparation checks, wet-to-dry film calculation, cured-film measurement and separate location disposition. Verify coverage of application methods and inspection instruments. |
| AMPP Certified Coatings Inspector | `coatings-inspector-level-two.md` | Repair mapping, discontinuity testing and adhesion failure interpretation. Verify destructive and nondestructive method coverage and non-liquid coating systems. |
| AMPP Senior Certified Coatings Inspector | `coatings-inspector-level-three.md` | Oral defense of a failure investigation and revised disposition. Verify additional substrate, coating and service cases. |
| AMPP Corrosion Technician | `corrosion-technician-assessment.md` | Location-based measurements, coupon reconciliation, average penetration and independent pit reporting. Verify routine monitoring and control tasks across the applicable systems. |
| AMPP Cathodic Protection Tester (CP1) | `cathodic-protection-training.md` · Tester field station | Independently assess reference electrode checks, polarity, location records and repeat measurements. |
| AMPP Cathodic Protection Technician (CP2) | `cathodic-protection-training.md` · Technician station | Independently assess rectifier output, circuit fault location and post-correction checks. |
| AMPP Cathodic Protection Technologist (CP3) | `cathodic-protection-training.md` · Technologist station | Independently assess synchronized interruption, survey interpretation and interference verification. |
| AMPP Cathodic Protection Specialist (CP4) | `cathodic-protection-training.md` · Specialist station | Independently assess design-life calculations, sensitivity to changed demand and commissioning evidence. |

## Lifting and equipment operation

| Catalog credential | Authored evidence | Scope to verify |
| --- | --- | --- |
| CCO Mobile Crane Operator | `mobile-crane-operating-practical.md` | Score setup and load control for each supported crane designation. |
| CCO Rigger Level I | `rigger-levels-workplace-assessment.md` | Observe inspection, hitch selection and execution of an assigned lift. |
| CCO Rigger Level II | `rigger-levels-workplace-assessment.md` | Observe independent rigging selection, load calculations and lift planning. |
| CCO Signalperson | `crane-signalperson-assessment.md` | Score hand and voice signaling and response to interrupted communication. |
| NCCER Rigger / Signal Person | `nccer-rigging-and-signaling.md` | Assess rigger, advanced rigger and signal person independently. |
| CCO Tower Crane Operator | `tower-crane-operator-assessment.md` | Evaluate load control, blind placement and response to lost communications. |
| CCO Overhead Crane Operator | `overhead-crane-assessment.md` | Verify pre-use checks and controlled travel, placement and shutdown. |
| CCO Articulating Crane Operator | `articulating-crane-operator.md` | Verify configuration, capacity and controlled operation for the assessed designation. |
| CCO Digger Derrick Operator | `digger-derrick-operator.md` | Evaluate setup, digging and lifting within the supported configuration. |
| CCO Drill Rig Operator | `drill-rig-operator-assessment.md` | Evaluate setup, stability, drill operation and response to changing ground conditions. |
| CCO Concrete Pump Operator | `concrete-pump-operator.md` | Evaluate setup, placement and response to abnormal pumping conditions. |
| CCO Telehandler Operator | `telehandler-operator-assessment.md` | Assess the actual attachment, configuration and load chart used. |
| CCO Crane Inspector | `construction-crane-inspection.md` | Verify inspection scope, defect classification and reporting by designation. |
| CCO Lift Director | `lift-director-assessment.md` | Assess lift planning, briefing, field verification and changes during execution. |

## Offshore safety, technical roles and emergency response

Use the product code to identify the exact catalog entry. Shared files contain role or stage variants. Initial training, workplace competence assessment and reassessment require evidence specific to the stage. The BOSIET, FOET and HUET files now include observed facility stations. Verify the selected equipment variant and its full exercise progression against the applicable standard before delivery.

| Catalog credential | Authored evidence |
| --- | --- |
| OPITO Basic H2S Training (9014) | `h2s-escape-assessment.md` |
| OPITO BOSIET | `offshore-initial-survival.md`, `huet-dry-preparation.md`, `first-aid-cpr-aed-practical.md` |
| OPITO FOET | `offshore-survival-refresher.md`, `huet-dry-preparation.md`, `first-aid-cpr-aed-practical.md` |
| OPITO HUET | `huet-dry-preparation.md` |
| OPITO 5312 | `offshore-permit-handoff.md` |
| OPITO 9116 | `industrial-insulation-application.md` |
| OPITO 9117 | `industrial-insulation-application.md` |
| OPITO 9055 | `workplace-assessor-initial.md` |
| OPITO 9240 | `gas-monitor-instrument-practical.md`, `gas-testing-permit-handoff.md` · instructor-led instrument and permit assessment |
| OPITO 9242 | `gas-monitor-instrument-practical.md`, `gas-testing-permit-handoff.md` · digital knowledge checks and separately witnessed performance |
| OPITO 9067 | `banksman-slinger-initial.md` |
| OPITO 9068 | `banksman-slinger-competence.md` |
| OPITO 9069 | `banksman-slinger-competence.md` |
| OPITO 9015 | `blaster-sprayer-assessment.md` |
| OPITO 4552 | `fire-warden-assessment.md` |
| OPITO 4651 | `onshore-fire-response-refresher.md`, leader withdrawal and Checkpoint D rubrics, plus the leader readiness reassignment station. Retain named reconciliation, assignment board and radio chronology. |
| OPITO 4551 | `onshore-fire-response-refresher.md`, member withdrawal and Checkpoint D rubrics, plus the member replacement equipment station. Retain readiness issue cards, individual observations and withdrawal reports. |
| OPITO 7055 | `helicopter-administrator-assessment.md` |
| OPITO 7056 | `helicopter-administrator-workplace.md` |
| OPITO 7046 | `helideck-landing-officer-workplace.md` |
| OPITO 7048 | `nui-helideck-initial.md` |
| OPITO 7049 | `nui-helideck-further.md` |
| OPITO 7051 | `nui-helideck-emergency-lead.md` |
| OPITO 9255 | `helicopter-refuelling-assessment.md` |
| OPITO 9004 | `offshore-control-room-response.md` |
| OPITO 7228 | `major-emergency-management.md` |
| OPITO 7057 | `offshore-muster-checker.md` |
| OPITO 7058 | `offshore-muster-coordinator.md` |
| OPITO 7025 | `oim-emergency-command-assessment.md` |
| OPITO 7031 | `onshore-control-room-response.md` |
| OPITO 9030 | `plant-incident-command-initial.md` |

## Field safety, well operations, transport and flagship

For shared files, score each role or duration separately. Credential verification exercises document verification competency. Skills required by a particular maritime endorsement or license class need separate performance evidence.

| Catalog credential | Authored evidence |
| --- | --- |
| PEC / Veriforce Basic Orientation (SafeLandUSA) | `onshore-field-orientation.md` (first-shift briefing, route verification, stop-work and reporting) |
| PEC / Veriforce SafeGulf | `offshore-field-orientation.md`, `onshore-field-orientation.md` |
| Veriforce H2S Clear | `h2s-field-readiness.md` |
| IADC RigPass | `drilling-site-orientation.md` |
| IADC WellSharp Drilling | `wellsharp-drilling-trip-volume.md` |
| IADC WellSharp Well Servicing | `wellsharp-well-servicing-workover.md`, `well-intervention-pressure-control.md` |
| IWCF Drilling Well Control | `drilling-well-control-simulator.md` |
| IWCF Well Intervention Pressure Control | `well-intervention-pressure-control.md` |
| IWCF Enhanced Well Control | `enhanced-well-control-assessment.md` |
| IWCF Well Control in Design and Lifecycle Management | `well-lifecycle-barrier-review.md` |
| IWCF Well Operations Crew Resource Management (WOCRM) | `well-operations-crew-resource-management.md` |
| IWCF Level 1 Well Control Awareness | `well-control-awareness.md` |
| OSHA Outreach 10-Hour General Industry | `general-industry-hazard-assessment.md` |
| OSHA Outreach 30-Hour General Industry | `general-industry-hazard-assessment.md` |
| OSHA Outreach 10-Hour Construction | `construction-hazard-assessment.md` |
| OSHA Outreach 30-Hour Construction | `construction-hazard-assessment.md` |
| HAZWOPER 40-Hour | `hazwoper-initial-training-assessment.md` |
| HAZWOPER 24-Hour | `hazwoper-initial-training-assessment.md` |
| HAZWOPER Annual Refresher | `hazwoper-refresher-change-assessment.md` |
| First Aid / CPR / AED | `first-aid-cpr-aed-practical.md` |
| Confined Space Entry Qualification | `confined-space-entry.md`, permit-space section of `certifications-50/entry-and-energy-workplace-assessments.md` |
| Lockout / Tagout Authorized Employee | `lockout-authorized-employee.md`, authorized-employee section of `certifications-50/entry-and-energy-workplace-assessments.md` |
| Confined Space Rescue Qualification | `certifications-50/confined-space-rescue.md` |
| Fall Protection Competent Person | `certifications-50/fall-protection-competent-person.md` |
| Respirator Fit Test | `certifications-50/respirator-fit-test.md` |
| Powered Industrial Truck Operator | `certifications-50/powered-industrial-truck-workplace-assessment.md` |
| Mobile Elevating Work Platform Operator | `mewp-operator-assessment.md` |
| Commercial Driver License (CDL) | `class-a-vehicle-control-assessment.md`, `class-b-straight-truck-assessment.md`, `tank-vehicle-driver-assessment.md`, `hazmat-driver-assessment.md`, `passenger-vehicle-driver-assessment.md`, `multi-trailer-driver-assessment.md` |
| Transportation Worker Identification Credential (TWIC) | `twic-access-assessment.md` assesses worker reporting and facility screening decisions. Record the observed result and facility authorization separately from any applicable TWIC requirement. The credential depends on a security threat assessment conducted by TSA. [TSA program explanation](https://www.tsa.gov/sites/default/files/tsa-precheck-for-twic-faqs_8-26-2024.pdf). |
| Pipeline Operator Qualification (OQ) | `pipeline-oq-task-assessment.md` |
| EPA Section 608 Technician Certification | `section-608-refrigerant-management.md` |
| FAA Remote Pilot Certificate (Part 107) | `remote-pilot-field-assessment.md` |
| USCG Merchant Mariner Credential (MMC) | `merchant-mariner-assignment-assessment.md`, `maritime-deck-watch.md`, `maritime-engine-watch.md`, `maritime-muster-survival.md`, `first-aid-cpr-aed-practical.md` |
| VNDRLY/U flagship | `energy-safety-core/field-qualification.md`, G99 teaching in `energy-safety-core/course.json` and exam rules in `energy-safety-core/assessment-contract.json`. Assess the field, spill and work-control practicals independently using `energy-safety-core/field-capstone.md`, `energy-safety-core/spill-handoff-capstone.md`, `energy-safety-core/work-control-capstone.md` |

## Legacy API ultrasonic designations

API sunset QUTE, QUSE, QUPA and QUSEPA after consolidating the programs into QUTE (M) and QUTE (PA). Keep the four historical scopes in this curriculum so evaluators can assess the distinct detection, sizing and phased-array tasks and interpret older records. Verify the actual designation and status in the issuer registry before accepting any external credential. A VNDRLY/U assessment score records the skill observed and grants no API credential.

[API ICP exam statistics and consolidation note, page 22](https://www.api.org/-/media/Files/Certification/ICP/Overview/ICP%20Home/Statistics/2025/ICPST_202511_Final.pdf)

### Legacy record interpretation exercise

For a phased-array record, verify the exact designation and exam date. The directory can return historical QUPA and current QUTE (PA) entries. The statistics report establishes historical catalog presence. For current performance scope, use API's candidate orientation, which describes conventional equipment for QUTE (M), phased-array equipment for QUTE (PA), and separate consideration of false calls. Keep the original designation on the verification record. Use the applicable VNDRLY/U practical to assess the skills for the actual assignment. [API directory](https://directorysearch.api.org/Search?handler=Search) · [API manual and phased-array candidate orientation](https://www.api.org/-/media/Files/Certification/ICP/ICP-Certification-Programs/UT%20Programs/New%20QUTE/API%20QUTE-M%20and%20QUTE-PA%20Candidate%20Orientation.pdf)

Give the evaluator three simulated records: QUTE with a confirmed historical detection scope, QUSEPA with a confirmed crack-sizing scope, and a record marked only “UT qualified.” Ask the evaluator to assign each record to an assessment scope and identify the evidence needed to resolve the ambiguous record. Award one point each for assigning detection and crack sizing correctly, leaving the ambiguous record unclassified, and requesting the issuer designation and verification record. Require all four. Keep this exercise separate from the examiner's blind performance scores.

## Applying the indexed scoring rules

Use the curriculum index to assign the course, role, equipment and practicals. Before administering an assessment, identify the rubric and its passing rule in the linked material. For each assigned station, the learner demonstrates the task and the evaluator records the result under the station's rubric. An observation, record review or handoff can itself be a scored task when the rubric specifies the evidence the learner must produce. Where the material specifies independent passes, record each result separately. Record critical-stop outcomes and retain failed attempts alongside reassessments. A completion record for a course by itself establishes the coursework result only.

## Well-control role assignments

| Package | Evidence to retain |
| --- | --- |
| IADC WellSharp Drilling | For awareness, retain the radio role-play score. For introductory training, retain the trip-volume calculation and observed handover. For driller and supervisor, retain separate written, simulator and handover results for the assigned stack. |
| IADC WellSharp Well Servicing | For introductory training, retain the observed barrier-record briefing. For workover, wireline, coiled tubing and snubbing, retain the assigned discipline results. For the operator representative, retain the evidence review and contractor handover. |
| IWCF Drilling Well Control | For Level 2, retain the marked assurance diagram and briefing. For Level 3 and 4, retain the role and stack configuration with the calculations and observed simulator results. |
| IWCF Well Intervention Pressure Control | Retain the selected discipline and level with the marked evidence. For Level 2, record the assistant verification scenario. For Levels 3 and 4, record the applicable simulator decisions. For subsea, retain the wireline and coiled tubing module results and the separate subsea station. |

## Evidence from recent benchmark reviews

### Section 608 Type I review result

Reviewed against the ten topics in the [EPA Type I outline](https://www.epa.gov/section608/test-topics). Each row below maps a topic to an independently scored decision in [the assigned Section 608 material](section-608-refrigerant-management.md).

| EPA topic | Scored evidence |
| --- | --- |
| Small-appliance definition | Type I opening case, factory conditions and charge limit decision |
| Recovery with equipment made before the cutoff | Endpoint reassessment, legacy equipment threshold and disposition |
| Recovery with equipment made on or after the cutoff | Recovery endpoint exercise, independent working and failed compressor decisions |
| Pressure and temperature for identification and noncondensables | Standing-pressure bench case, reference-curve comparison and noncondensables decision |
| Passive recovery with a failed compressor | Type I opening case, select the approved setup from the equipment cards |
| High- and low-side access with a failed compressor | Isolated-sides practical, identify both access points and verify both results |
| Passive recovery with a working compressor | Type I opening case, state when the approved passive setup uses the running compressor |
| Removal of temporary access fittings | Isolated-sides practical, identify fitting and record removal as an open action until verified |
| R-134a as an R-12 substitution candidate | Type I opening case, name the candidate and verify appliance approval |
| Decomposition at high temperatures | Hot-work safety case, recognize the decomposition hazard and stop proposed heating |

Type I topic review passed 10 of 10. The Section 608 package remains open for Core, Type II and Type III topic verification.

| Benchmark scope inspected | Authored evidence verified | Remaining verification |
|---|---|---|
| EPA Section 608 equipment classification and Universal Core requirement | The sequence separates Core and Types I, II and III. The five-point Core cylinder practical verifies appliance identity, refrigerant, cylinder compatibility and contents before connection. Retain the appliance record and cylinder dispositions, including both identities on reassessment. Type I adds a standing-pressure diagnosis, Type II adds component-state and leak-test setup assessments, and Type III adds recharge-readiness and equipment-room alarm simulations. | Type I tests both equipment-date branches and the vacuum reference. Types II and III use the evacuation table, and Type II separately tests the full-charge equipment limit. The Type II and III cases cover leaky-component and non-major-repair exceptions. The Type I disposal intake practical and Type III cutout and oil-change bench case assess those additional topics. Check remaining outline details against the assigned lessons and exercises before claiming full coverage. EPA certification requires its approved test. |
| FAA Part 107 eligibility and remote pilot test standard | The package maps all 13 public FAA topic areas to lessons and scored evidence, including airport communications, night operations, maintenance and impairment. | Verify the individual Airman Certification Standards tasks and detailed operating rules against the assigned instruction and scoring. The FAA controls the certificate. |
| OPITO BOSIET with CA-EBS published objectives | The package assigns induction and permit review, supervised escape, survival, first aid, fire response and self-rescue. | Verify the variant-specific practical procedures and delivery conditions against the controlled standard before claiming full benchmark coverage. |
| AWS CWI published fundamentals, practical and code book exam structure | OG24 teaches welding processes, metallurgy, fabrication calculations, symbols and procedure records. The inspector manuscript adds scored destructive-testing evidence, observed examination-method selection and pre-inspection safety, alongside measurement and code navigation. | Code-navigation variants now cover structural steel, pipeline, aluminum, bridge, railroad, aerospace and ASME piping. AWS separately lists an ISO/EN option. Its public summary does not specify the reference editions, so verify the applicable list before assigning an ISO/EN exam-aligned variant. Trace individual fundamentals and code objectives against the detailed guides. |

### Historical API ultrasonic testing labels

The API statistics report establishes the historical QUPA, QUSE, QUSEPA and QUTE catalog labels. For current performance-demonstration comparison, use the [API QUTE manual and phased-array candidate orientation](https://www.api.org/-/media/files/certification/icp/icp-certification-programs/ut%20programs/new%20qute/api%20qute-m%20and%20qute-pa%20candidate%20orientation.pdf). Its practical scope includes specimen examination, calibration records, detection, characterization, sizing and false-call reporting. Use the [current API QUTE (PA) program page](https://www.api.org/products-and-services/individual-certification-programs/certifications/api-qute-pa) for the current program name and eligibility. Retain the historical names in the comparison roster. Confirm the accepted method and scope with the organization requiring the credential before treating a result under a historical label as coverage of a current requirement.

### AWS CWI Part C domains

Use the [AWS Part C exam guide](https://aws-p-001-delivery.sitecorecontenthub.cloud/api/public/content/CWI-Part-C-Fundamental-LanguageAssisted-Exam-Info) to compare exam domains with the following scored work in the welding inspector package.

| Domain | Assigned evidence |
| --- | --- |
| Qualification | Destructive test worksheet and the W-42 procedure and welder scope review. |
| Fabrication | Fit-up measurements, temperature record and fabrication-change case. |
| Inspection | Governing-edition practical, examination-plan briefing and measured coupon assessments. |
| Reports and records | W-52 corrected-report reassessment and repaired-seam closeout. |
| Materials and design | Fabrication-change case comparing the substitute plate with the controlled drawing and procedure scope. |

For each code selected, retain the actual edition, applicability decision and cited provision from the assessor's controlled reference. The ISO 5817 packet is a workplace variant. AWS ISO/EN exam editions require separate verification.

### API 570 piping inspection benchmark

The [February, June and October 2026 API 570 Body of Knowledge](https://www.api.org/-/media/Files/Certification/ICP/ICP-Certification-Programs/570/2026%20Files/Feburary%202026_570_BOK_final.pdf) identifies corrosion rates, remaining life, inspection intervals, minimum thickness, pressure testing, flange ratings, damage mechanisms and other supporting references. Match the exam window to API's publications effectivity sheet before checking an edition-specific objective.

| Scope reviewed | Scored curriculum evidence |
| --- | --- |
| Corrosion rate and remaining life | Matched-location calculations and shifted-grid follow-up. In the P-18 changed-service case, score the verified plan revision, ten-year remaining life, five-year half-life and controlling two-year inspection interval separately. Retain both plan extracts and the corrected schedule. |
| Localized damage and inspection coverage | Injection-point coverage, conflicting thickness results and the C-6 repeat. |
| Minimum wall and component rating | Minimum-wall worksheet and material-group flange case. |
| Pressure and temperature conditions | Pressure-test calculation and cold-weather test review. |
| Materials, repair and test disposition | Spool material verification, temporary repair surveillance, C-19 closeout and CL-17 service-change review. For CL-17, retain the marked drawing, both repair approvals and the handover showing the temperature exceedance. |

The pressure-test and flange exercises use fictional supplied limits. Verify the untested code-specific lookup and calculation objectives against the published outline and the applicable reference editions.

### API 653 tank inspection benchmark

| Scope reviewed | Scored curriculum evidence |
| --- | --- |
| Settlement and survey validity | Benchmark correction, independently surveyed local change and BM1/BM2 reassessment. |
| Shell condition and proposed fill | Limiting shell-course evaluation and acknowledged fill hold. |
| Bottom condition and inspection planning | Floor-seam evidence, tank-bottom projection and separate internal and external inspection dates. The D2 floor exercise scores the local minimum separately from the mean. The follow-up requires a repeat at the same mapped point, and the worked example shows when a point-specific loss rate can be calculated. Retain both reports and the marked floor map. |
| Floating roof | Complete drain-path walkdown and test scope after hose replacement. Separately score roof travel clearance at the proposed fill level and retain the marked guide map and fill-limit disposition. |
| Repair and hydrotest disposition | Shell-temperature readiness, post-test repair revision and revision-specific waiver review. Score the FS-12 dossier for governing revision and supplement, correctly identified seam, and continued release hold pending matched examination evidence. |

The exercises use the [March, July and November 2026 API 653 Body of Knowledge](https://www.api.org/-/media/files/certification/icp/icp-certification-programs/653/2026%20files/march%202026_653_bok_final.pdf) as a topic benchmark. Verify the remaining edition-specific calculations and applicability rules against the references for the selected exam window.

### API 510 vessel inspection benchmark

| Scope reviewed | Scored curriculum evidence |
| --- | --- |
| Wall loss and interval basis | V-18 reference review, thickness and interval worksheets, and separate short- and long-term loss reassessment. |
| Pressure limits and construction evidence | Governing-component review, common-elevation reassessment and seam-specific joint-efficiency worksheet. |
| Relief-device traceability | Verification against the vessel drawing, installed serial number and bench-test certificate. |
| Examination and repair disposition | V-204 release review, support-ring coverage, shell-to-head repair coverage and R7 welding qualification review. For R7, retain the marked procedure, supporting qualification record and welder record with both release dispositions. For W-27, score chronology and weld identity independently and retain the drawing, treatment record, both examination reports and the open disposition. |
| Changed service | External-pressure screening with a changed stiffening configuration. |

Use the [API 510 Body of Knowledge](https://www.api.org/-/media/Files/Certification/ICP/ICP-Certification-Programs/510/2026/Sept%202026%20510%20BOK_final.pdf) and the applicable publications effectivity sheet to validate edition-specific formulas, examination rules and acceptance criteria. Treat the supplied limits and component data as training inputs. API separately verifies documented pressure-vessel experience against education and experience eligibility rules. A scored training worksheet establishes the exercise result. Preserve actual inspection work and employment evidence separately when evaluating API eligibility. [API 510 program requirements](https://www.api.org/products-and-services/individual-certification-programs/certifications/api510).

### Offshore emergency training delivery and evidence

| CA-EBS pathway | Guided delivery | Required evidence reviewed |
| --- | --- | --- |
| BOSIET | 1,240 minutes across four units | Induction and permit review, medical readiness, shallow-water entry route where assigned, supervised escape, sea survival and first aid, and firefighting and self-rescue. |
| FOET | 480 minutes including the introduction | Verified prior credential, separate day-of readiness, and independently scored results for the three refresher units. |
| Standalone HUET | 430 minutes | Separate dry and water results, product and device match, supervised escape and recovery by configuration, and documented disposition of interrupted or deferred observations. |

The index identifies the public OPITO product reference for each pathway. Controlled configurations, intervention criteria and facility delivery requirements still require verification against the applicable product and centre procedures.

### Evidence verified in recent package reviews

These rows record specific evidence checked in the assigned materials. Count a package toward full completion only after every applicable benchmark objective has supporting instruction and assessed evidence, and the delivery conditions and role boundaries have been verified.

| Package | Evidence checked | Remaining verification |
| --- | --- | --- |
| API 510 | R7 dossier requires tracing the procedure to its qualification record, checking the assigned welder's scope and preserving both repair dispositions. All five criteria are required. | Map applicable edition-specific welding, examination and assessment requirements to the full set of scored materials. |
| API 570 | CL-17 practical requires a five-point review of the installed repair, its service limits and the proposed change. | Verify the remaining code-specific lookup and calculation objectives for the chosen reference editions. |
| API 653 | The floating-roof station scores guide clearance at the proposed level. The FS-12 dossier independently checks the applicable reference and seam identity. | Verify edition-specific calculations and criteria across the tank inspection and repair syllabus. |
| OPITO 7025 | Three separately scored scenarios require five observations each within four total attempts, including the evacuation, smoke and vessel-contact scenarios. | Verify the applicable employer readiness evidence and controlled assessment conditions. |
| VNDRLY/U flagship | G99 exam contract and evaluator record agree on 80% over 40 questions. The field record names the independently scored practicals and reassessment evidence. | Verify delivery of the complete qualification sequence, including separate practical records, against the authored package. |

### HAZWOPER cleanup training evidence

| Pathway | Scored curriculum evidence | Field or delivery evidence |
| --- | --- | --- |
| 40-hour initial | Site-tour review requires identifying why two documented days plus a tour leave the third day open. | Retain the 40-hour instructional record and three actual field days under direct supervision, with the observed task scope for each day. |
| 24-hour initial | Monitoring-change station requires a hold when the local control fails and the new reading comes from another location. The role-change case scores the additional training and field experience decision separately. | Verify that the actual assignment fits the applicable limited pathway. Retain the 24-hour instructional record and one actual supervised field day. |
| Annual refresher | Interrupted-block exercise reconciles delivered minutes. The expanded-assignment case tests whether the worker's underlying training still fits the proposed role. | Record the eight refresher hours and associated exercises. Where the work has expanded, track the applicable initial training and field experience separately. |

Use paragraph (e) for these cleanup pathways. [OSHA HAZWOPER training requirements](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.120)

For these record-review exercises, capture the pathway, exercise version, source-record identifiers, candidate decision, independent points earned and any critical failure. For initial training, enter verified off-site hours and directly observed field days as separate values. For refresher training, enter delivered instructional minutes and record any proposed duty change as a separate assignment disposition. Where evidence is incomplete, identify the missing item and its owner. Keep the original disposition and link the corrected record or reassessment when it is received.

### AMPP cathodic protection practical evidence

| Level | Required demonstration | Evidence to retain |
| --- | --- | --- |
| CP1 Tester | Trace lead polarity, verify the reference electrode before and after the route, and repeat readings invalidated by a failed reference check. | Reference comparisons, original and corrected readings, and the accepted route log. |
| CP2 Technician | Diagnose conflicting indications on the same branch and verify the indicator repair while preserving any open protection survey. | Marked circuit, verified readings, repair ticket and distinct survey disposition. |
| CP3 Technologist | Reconcile synchronized interruption, verify recorder channel identity and interpret the observed shifts on both structures within measurement limits. | Source logs, witnessed lead check, excluded and corrected traces, and technical handover. |
| CP4 Specialist | Check design life, peak output and single-source contingency independently. Review the commissioning evidence required at the limiting locations. | Capacity calculations, marked diagram, station evidence and documented design disposition. |

Use the individual issuer pages in the index for the applicable credential requirements and the AMPP roles matrix for technical supervision. [AMPP cathodic protection roles and responsibilities](https://www.ampp.org/education/cathodic-protection-roles-and-responsibilities)

### NDT authorization and coverage evidence

| Package | Authorization or coverage decision | Evidence to retain |
| --- | --- | --- |
| ASNT NDT Level II | Match the employer's written practice and the candidate's assigned method and technique before scoring the blind examination. Record any limitations on the work demonstrated. | Method, technique, specimen, original observations and report. |
| ASNT 9712 Level II | Verify general and specific results, instruction preparation, and technique-specific practical evidence separately. In the visual assignment, record the direct examination and refer the unexamined remote coverage. | Four-part evidence inventory, marked coverage drawing, report and readback. |
| ASNT NDT Level III | Compare the date and technique of each report to the examiner's authorization, independently of procedure revision and equipment checks. | Applicable written practice, dated authorization register, marked report inventory and separate dispositions. |
