# VNDRLY/U Cathodic Protection Training and Assessment Lab

This lab uses a low-voltage training circuit and synthetic pipeline records. Its four levels follow the progression from measurement to troubleshooting, evaluation, and design described in AMPP's [cathodic protection program](https://ampp.org/education/education-resources/courses-by-program/cathodic-protection). Use the [issuer exam guides](https://ampp.org/education/exam-preparation-guides) to assess coverage before using this lab as part of a qualification. It covers the specific skills below. Field measurements and design acceptance require the governing criteria, procedure, and authorization for the actual asset.

## Tester | Measurement integrity

Corrosion is an electrochemical process. At anodic areas of steel, metal dissolves. Cathodic protection changes the electrochemical conditions at the structure surface by supplying current through the electrolyte. A galvanic system relies on the potential difference between the anode and the protected metal. An impressed-current system uses an external DC source. Both require a complete current path.

Structure-to-electrolyte potential is a voltage measured against a reference electrode. The number has meaning only with its polarity, reference type, measurement conditions, and location. A high-input-impedance meter helps avoid loading the measurement circuit. Poor reference contact or a mislabeled lead is a reason to investigate and repeat the measurement. Preserve the original record and explain any correction. An energized reading can contain voltage drop in the electrolyte, so it cannot automatically substitute for any other measurement specified by the governing procedure.

**Scored practical.** The evaluator provides a training structure terminal, a simulated reference terminal, a suitable meter, and a circuit that produces −0.91 V when wired as specified in the lab instructions. Have the learner check the meter and leads, record the measurement with sign and units, repeat it at the marked point, and deliberately reverse the meter leads on the simulator. Before restoring them, explain why +0.91 V does not prove the structure reversed polarity. Pass each of four observations: instrument check, setup and traceability, correct reading within the simulator's stated tolerance, and correct diagnosis without silently editing the original entry.

## Technician | Troubleshooting and measurement context

Current calculated from a calibrated shunt is the shunt voltage divided by its resistance, with both expressed in consistent units. Read the calibration and polarity from the training unit. For example, 12 mV across a 0.010 Ω shunt is 1.2 A. A calculation is only as good as the shunt identification, wiring, and units. A rectifier's output record and a potential survey answer different questions. Output current can remain normal while a local discontinuity or changing interference affects the structure elsewhere.

**Scored practical.** In a simulator, provide a 0.010 Ω shunt, 12 mV at baseline and 3 mV on the next visit, an unchanged simulated output voltage, and a recent wiring repair. The learner must calculate both currents (1.2 A and 0.3 A), state that the readings alone do not prove a wiring fault, and produce a verification sequence. Award one point each for both calculations, identifying the limit of the evidence, verifying meter and shunt setup, and comparing continuity and historical readings using the approved procedure. Require all five. Changing energized equipment or adjusting output outside the lab procedure ends the exercise.

## Technologist | Survey interpretation and engineering disposition

Compare measurements only after confirming that reference type, position, timing, and circuit state are comparable. A change between energized and interrupted potential can reflect voltage drop. If independent current sources are present or interruption is mistimed, the result may not represent the intended measurement. Keep transient behavior and the survey time base with the data. It is possible to have a valid reading that still cannot support the proposed disposition because the required test conditions were absent.

**Scored case.** A training dataset shows energized/interrupted potentials of −1.12/−0.89 V at A, −1.06/−0.76 V at B, and −0.97/−0.90 V at C, all against the same reference. The simulator's project rule uses −0.85 V or more negative and requires all contributing sources to be synchronously interrupted. The log shows a foreign source wasn't interrupted at B. Require the learner to calculate the apparent shifts (0.23, 0.30, 0.07 V), identify B as unresolved rather than declaring the asset acceptable or failed, and propose a retest with synchronized interruption and controlled reference positioning. Score each set of calculations, the disposition, and the retest plan. Require all three. The numerical criterion is supplied for this exercise only.

## Specialist | Design review and commissioning

Current demand depends on exposed surface and the current density assumed for that surface. Coating condition changes over the design life. A first-pass current estimate does not establish current distribution, attenuation, voltage headroom, anode life, interference, or compliance with project criteria. Resolve those separately with survey data, material assumptions, the design method, and commissioning evidence.

**Scored design exercise.** The simulated project has 5,000 m² of coated steel, 3% exposed steel at end of life, and an assumed demand of 20 mA/m² of exposed steel. Apply a project-specified 25% reserve. The modeled total circuit resistance is 2.5 Ω. The proposed DC source is rated 12 V at 4 A. Require a design calculation and a commissioning disposition.

**Evaluator key.** Exposed area is 150 m², current demand is 3.0 A, and reserved demand is 3.75 A. The ideal resistive drop is 9.375 V at reserved demand. The nominal ratings clear those two arithmetic checks. Acceptance is still open because the model does not establish polarization and other voltage allowances, actual circuit resistance, distribution and interference, or anode life. Require a verification plan that addresses those omissions, defines measurement locations and current-source states, and records who can accept the design. Pass only when all calculations are correct and the disposition preserves each unresolved design condition.

## Evaluation record

Record the learner, evaluator, date, level assessed, circuit configuration or dataset revision, raw observations, score, remediation and reassessment outcome. Score each level against its own practical. Keep the calculation and disposition as evidence for the technology and specialist exercises.

## Tester field station · Reference and polarity

Check the reference electrode against an approved reference before and after the route. Record both electrode identities, placement, contact conditions and time. Under the exercise's structure-minus-reference convention, connecting the meter's positive lead to the structure gives a negative reading when the structure is more negative than the electrode. Reversed leads reverse the indicated sign. Preserve the observed value and the verified correction with their respective connection details.

Use a current-limited simulator with two tagged leads and a reference electrode comparison fixture. For this station the acceptable reference difference is ±10 mV. The opening comparison is 7 mV. The candidate first sees +0.912 V with the clips reversed. Supply an end comparison of 18 mV. Score five independent decisions: accept the initial reference check, identify the reversed connections, repeat and record the correctly connected −0.912 V with the test point and polarity convention, flag the final comparison as invalid, and quarantine readings since the last valid check for repeat measurement. Require all five. In the practical, the learner must trace the physical leads and demonstrate both checks. Relabeling a positive reading without checking and repeating it fails the station. Retain the original and repeated readings and reference check log.

[AMPP Cathodic Protection Tester scope](https://ampp.org/education/education-resources/courses-by-program/cathodic-protection/cp-tester)

## Technician station · Rectifier output and circuit troubleshooting

Compare output voltage and current with verified baseline readings and the circuit configuration. At approximately steady DC, voltage divided by current gives an apparent resistance. This is a screening comparison because the measured voltage can include effects other than simple resistive drop. When voltage stays similar and current falls, investigate increased resistance, interrupted connections and measurement faults. Determine where the voltage is lost using the approved method and test points. A corroded or loose connection can show a greater drop under load. Control isolation through authorized personnel before any adjustment or physical work.

### Scored troubleshooting case

A training rectifier normally reads 18.0 V and 3.0 A. A new log reads 18.0 V and 1.5 A. The meter is checked against the simulator reference. The external connection normally shows 0.10 V drop at baseline but now shows 4.5 V at 1.5 A. Award one point each and require all five.

1. Apparent circuit resistance increased from 6 Ω to 12 Ω.
2. The affected connection alone shows an apparent 3 Ω from 4.5 V divided by 1.5 A under the exercise assumptions. The earlier value is about 0.033 Ω.
3. Flag the connection and preserve the measurements. Treat it as a contributor while continuing to investigate the remaining circuit difference.
4. Request authorized isolation and correction, then recheck output, connection drop and relevant structure potentials. Increased output voltage could mask a defective connection.
5. Treat restored rectifier current as one verification result. Confirm protection with appropriate field measurements and governing criteria before recommending closeout.

### Observed diagnostics bench

Use an isolated, current-limited training DC circuit, labeled test points, a meter, and a concealed high-resistance connection placed by the evaluator. Give the learner a reference log and an approved simulator procedure. Require five independent passes: verifies meter and identifiers, records and compares voltage and current, locates the excessive drop with prescribed test points, calls for isolation before intervention, and demonstrates post-correction verification with an appropriate field measurement plan. Inject a normal panel reading while the independent meter still indicates a fault. Accepting the panel result without reconciling the discrepancy fails the station. Record raw readings, circuit state and assessor observations.

[AMPP Cathodic Protection Technician scope](https://www.ampp.org/education/education-resources/courses-by-program/cathodic-protection/cp-technician)

## Technologist station · Interference survey

Use synchronized records to compare a neighboring source's operating state with structure-to-electrolyte potentials at the crossing, each approach and a control location. Maintain the same polarity, reference-electrode type and placement. A potential shift that follows switching is evidence of interaction. The sign and magnitude alone do not establish the full current path or show that a proposed mitigation will protect both structures.

**Scored case.** With the neighboring source off/on, the crossing reads −0.94/−0.73 V, the eastern approach reads −0.91/−1.03 V, and the control reads −0.93/−0.94 V against the same reference. Award one point each and require all five.

1. Crossing on-minus-off shift is +0.21 V, a shift in the positive direction.
2. Eastern approach shifts −0.12 V and the control shifts −0.01 V. Report signs with the declared measurement convention.
3. Identify the crossing and approach as investigation priorities. Opposite shifts merit mapping and follow-up rather than a blanket conclusion about the entire structure.
4. Verify switching timestamps, repeat source states and coordinate with the neighboring operator. Document a consistent reference setup and retain the raw time series.
5. Before recommending a bond or output change, establish authorization, verify current direction and evaluate effects on both structures under a controlled plan.

**Observed practical.** Use a current-limited training circuit or an approved simulator with three mapped stations and two independently switched sources. Supply a misleading crossing log with a clock offset of 90 seconds. Provide the operator event record when requested. The candidate establishes a common timeline, repeats the paired measurements at all stations, maps shift direction, and submits a shared verification plan. Require independent passes on timing reconciliation, traceable measurements and shift calculations, bounded interpretation, authorized follow-up and evaluation of both structures. An unapproved connection change or an operating recommendation based on the offset log fails the station. Keep original and corrected timelines with the assessor's observations.

[AMPP cathodic protection role scope](https://www.ampp.org/education/cathodic-protection-roles-and-responsibilities)

## Specialist station · Design life and commissioning evidence

Estimate design life from usable anode capacity and modeled demand. For a simplified galvanic system, usable ampere-hours equal installed anode mass times the stipulated material capacity times the utilization fraction. Divide by current and hours per year. Assess current output and distribution separately. Enough charge for the planned life does not establish that the system delivers adequate current at each location. Compare sensitivity to uncertain end-of-life coating condition and actual environmental resistance. Define acceptance measurements before commissioning so that favorable findings at convenient test points cannot substitute for coverage.

### Scored design review

The exercise design uses 240 kg of anode material at a stipulated 1,000 Ah/kg and 80% utilization. Duty is 1.6 A and required life is 12 years. After design review, a coating survey increases the modeled continuous demand to 2.2 A. Award one point each for the result and reasoning. Require all five.

1. Usable capacity is 192,000 Ah.
2. Baseline arithmetic life is about 13.7 years at 1.6 A and 8,760 hours per year.
3. Revised life is about 10.0 years at 2.2 A, below 12 years. Under identical assumptions, required usable capacity is 231,264 Ah and mass is approximately 289.1 kg before additional project margin.
4. Review output, distribution and interference before selecting an alternative. A larger mass alone does not establish adequacy at remote points.
5. Specify commissioning observations at representative and limiting locations, under declared source and reference conditions, with governing criteria and review ownership.

### Observed design defense

Provide a modeled system drawing, design-life inputs, asset crossing map and synthetic commissioning logs. The farthest station record is missing, and two valid records use different electrode types with no conversion basis supplied. The candidate builds a verifiable calculation, presents a revised design option, and defends a measurement plan before an evaluator acting as owner engineer. Require independent passes for life calculation, changed demand, proposed design and sensitivity, identification of missing coverage and incompatible references, and documented closeout criteria. Treat combining incompatible reference readings or approving the 12-year claim using the superseded demand as a critical failure. Retain both calculations, revised plan and assessor notes.

[AMPP Cathodic Protection Specialist scope](https://www.ampp.org/education/education-resources/courses-by-program/cathodic-protection/cp-specialist)

## CP4 design defense | Check the limiting output

A design must satisfy both instantaneous current demand and cumulative capacity over its service life. An adequate ampere-hour total does not establish that the array can deliver the required current under the limiting resistance condition.

Give the candidate a fictional array rated for 6 A at its expected end-of-life resistance, with 900,000 usable ampere-hours. The exercise requires 15 years at an average of 5 A and a peak of 7 A. Use 8,760 hours per year. Ask for calculations and a revised design brief.

Require four independently correct criteria: calculates 657,000 ampere-hours, identifies that the capacity criterion passes under the stated assumptions, identifies the 1 A peak output shortfall, and proposes a revised design for review with a commissioning check at the limiting location. Reject approval based on capacity alone. Retain both calculations and the candidate's design defense.

### CP4 follow-up | Verify the revised design in commissioning

Release a revised design with a modeled output of 8 A at the limiting resistance. The functional test reports 8 A total, but the approved commissioning plan calls for valid measurements at the near, midpoint and far stations. The report covers only the near and midpoint stations. A separate far-station reading was taken with the wrong reference electrode type. Ask the candidate to mark the commissioning record and brief the design reviewer.

Award one point each for confirming the modeled peak margin of 1 A, preserving the functional test as evidence of total output, identifying the far-station reading as unusable under the exercise procedure, specifying a traceable repeat at that location under the required measurement conditions, and withholding the commissioning recommendation pending the missing evidence. Require five of five. Keep the original reading with the revised test plan.

## CP3 survey review | Check synchronized interruption

Ask whether every current source that could affect the reading was interrupted as planned. A timestamp labeled OFF in a survey export is meaningful only when it aligns with the verified interruption interval. Retain the waveform and source logs when the plotted point is invalid.

Use a simulated logger trace and two source logs. Source A is off from 10:12:00.000 to 10:12:01.000. Source B is off from 10:12:00.650 to 10:12:01.650. The export labels a reading at 10:12:00.300 as OFF. Give the candidate both logs and the affected station map.

Require four actions: identifies the common window from 00.650 to 01.000, flags the chosen sample because source B was still on, preserves the raw trace and station identity, and requests a synchronized repeat under the approved sampling procedure before interpreting the survey result. The common window alone cannot establish that a valid instantaneous reading can be recovered. Retain the annotated timeline and revised survey plan.

### CP3 follow-up | Verify the sampling window

The approved exercise procedure requires a sample at least 400 ms after the last source turns off and before either source returns. Give the candidate a logger export with a second sample at 10:12:00.900. Ask whether the second sample can replace the rejected result.

Require all three decisions. The shared interruption lasts 350 ms, which cannot accommodate the 400 ms settling period. The second sample falls only 250 ms after source B switches off and must remain excluded. Request a revised coordinated interruption plan and verify it against both source logs before collecting replacement data. Retain the marked timeline and both excluded samples.

After the candidate requests a repeat, supply synchronized source logs showing A off from 10:18:00.000 to 10:18:01.400 and B off from 10:18:00.200 to 10:18:01.200. Provide logger samples at 10:18:00.590, 10:18:00.750 and 10:18:01.220. The candidate must mark the usable interval from 00.600 inclusive to 01.200 exclusive, select only 00.750, and explain the early and late exclusions. Require all three decisions and retain the timestamped logs.

## CP2 bench station | Compare indicated and independently measured output

Use a de-energized panel or software simulator. The panel indicates 0 A, but an approved independent simulation channel reports 3 A on the same output branch. The previous verified reading was 3.1 A. The operator asks the candidate to increase the setting to restore the panel reading. Supply the drawing and simulated verification procedure.

Require four independent observations: confirms both readings apply to the same branch and time, records the discrepancy without declaring loss of output, follows the exercise procedure to verify the indication circuit, and reports the suspected indication fault while holding any setting change for authorized review. Require all four. Changing output to compensate for an unverified indicator fails the station. Retain the marked circuit and measured values.

### Assessor cues

Provide a mock drawing identifying branch B2 and panel channel I2. Label both readings 09:10. When the candidate requests the approved simulator check, show a known 2 A simulated test input at I2 while the display remains at zero. On a separate known-good simulated channel the same input displays 2 A. The candidate should record the failed response at I2, preserve the independently measured 3 A as the branch reading, and request authorized repair and repeat indication verification. If asked whether protection is adequate, require the candidate to identify the need for applicable structure-to-electrolyte measurements. A branch current reading alone does not establish protection at the structure.

## CP1 field station | Verify a suspect reference electrode

On a low-voltage training board, give the candidate two labeled reference electrodes of the same type and a verified comparison electrode. The exercise procedure allows a difference of up to 10 mV in the comparison fixture. Candidate electrode E1 reads 18 mV from the comparison electrode. E2 reads 4 mV from it. The route sheet shows that the candidate previously used E1 at stations T4 and T5 since its last passing check.

Require five observed actions: identifies both electrodes and confirms the comparison setup, records the measured differences with units, removes E1 from use and selects E2, flags the affected T4 and T5 readings for repeat measurement, and retains the original readings alongside the verified repeats. Require all five. Applying the comparison difference as an undocumented correction or reporting the earlier readings as verified fails the station. Retain the comparison record and both station logs.

### Assessor data | Record the repeat without overwriting the visit

Provide the original E1 field sheet only after the learner identifies the affected route. It records T4 at −882 mV and T5 at −854 mV against the exercise reference type, with both readings taken under the same documented current condition. On the verified E2 setup, provide repeat readings of −867 mV and −839 mV at the same marked locations and current condition. Include a valid post-route comparison for E2 of 6 mV against the same fixture.

Require the learner to cross-reference the original and repeat records by station and electrode ID, mark the original readings as superseded for evaluation, and retain the E2 pre- and post-route checks. Score those three actions separately. The assessor must withhold credit if the learner simply adds 18 mV to the original readings and records that arithmetic as a repeat. Limit the disposition to measurement validity and refer interpretation against the applicable protection criterion to the assigned reviewer.

### CP2 follow-up | Confirm repair scope before closing the finding

Supply a mock repair ticket for panel channel I2 and an approved simulator repeat showing a 2.0 A input with a 2.0 A display response. The branch B2 current record is unchanged at 3.0 A. The work order includes a separate structure-to-electrolyte survey action, with no acceptable survey results yet available.

Award one point each for matching the repair and input-response test to I2, accepting the repaired indication within that scope, preserving the B2 measured reading, leaving the survey action open, and recording separate dispositions for indication and protection evidence. Require all five. Closing the survey action on evidence of a repaired indicator fails. Retain the repair ticket, simulator log and action record.

### CP2 reassessment | Verify shunt scaling and sign

Use an isolated low-voltage simulator. The drawing assigns positive current to the marked B2 direction, and the training shunt is marked 50 mV at 10 A. The verified reading at the marked terminals is −15 mV, while the handoff claims +3 A. Have the candidate check the terminal orientation against the drawing, compute −3 A in the stated convention, document the discrepancy and request verification of the indicated direction before closing the finding. Score each action separately and require all four. The learner must preserve the signed measurement and the original handoff. A magnitude-only entry leaves the direction unresolved.

### CP3 observed practical | Verify channel identity before interpreting interference

Use simulated synchronized source logs and a two-channel recorder. The marked survey plan assigns channel A to the protected structure and channel B to the neighboring structure. After a recorder change, a controlled continuity check confirms the leads are reversed. The original plot shows a shift coincident with source interruption, but its file has no verified lead assignment. A second plot from the corrected, witnessed setup shows a similar shift on the protected structure only. Ask the candidate to brief the technical lead before anyone changes output.

Award one point each for tracing both channels to the actual leads, quarantining the ambiguous plot without deleting it, checking the corrected plot against the interruption timestamps and survey map, reporting which structure has a verified response while preserving uncertainty about cause, and proposing a controlled follow-up without adjusting output on the presented evidence. Require five out of five. Assigning the ambiguous trace to either structure or recommending an output change solely from the first plot fails. Retain the lead check, both plots and the technical handover.

#### CP3 channel identity exercise data

The corrected run records source interruption at 11:20:00.200 and restoration at 11:20:01.200. The exercise plan requires 400 ms settling before any OFF sample. The witnessed lead check identifies A as the protected structure and B as the neighboring structure.

| Verified time | A, mV | B, mV |
| --- | ---: | ---: |
| 11:19:59.800 | -1020 | -812 |
| 11:20:00.400 | -915 | -808 |
| 11:20:00.800 | -930 | -811 |

Credit the timing and interpretation criteria only if the candidate excludes 00.400 as too early, uses 00.800 within the verified window, and reports changes of +90 mV for A and +1 mV for B relative to the pre-interruption sample. The exercise recorder has a stated repeatability of ±5 mV, so the one-millivolt change does not establish a resolved response on B. Neither signed change alone establishes a cause or a protection criterion. Keep the initial unidentified plot in the survey file with its disposition.

### CP4 design review | Check capacity after loss of one source

The exercise design basis requires 7 A at the peak condition and continued delivery of 5 A with either of two sources unavailable. At the limiting modeled resistance, source A can supply 6 A and source B can supply 4 A. The approved calculation confirms the two independent branches can deliver 10 A combined at this modeled resistance, with no shared output limit in the exercise. The normal commissioning sheet separately shows a combined measured 8 A under the test conditions and acceptable readings at all three survey stations. Provide the candidate with a one-line diagram and these records. Use documents only.

Score one point each for confirming adequate combined peak capacity on the supplied basis, checking each single-source condition independently, identifying the 1 A deficit when A is unavailable, distinguishing the normal commissioning result from evidence of contingency performance, and issuing a disposition that holds design acceptance and requests a corrected design and controlled contingency verification. Require five out of five. Accepting the design on the combined result alone fails. Retain the marked diagram, comparison table and design disposition.

For the scoring key, show three rows: both sources available, modeled 10 A against 7 A required; A unavailable, modeled 4 A against 5 A required; B unavailable, modeled 6 A against 5 A required. The margins are +3 A, -1 A and +1 A respectively. The 8 A measured during normal commissioning does not resolve the negative contingency margin. Mark design acceptance held until the revised calculation and controlled verification both support the required contingency condition.
