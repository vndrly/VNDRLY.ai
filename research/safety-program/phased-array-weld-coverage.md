# VNDRLY/U Phased Array Ultrasonics | Weld Coverage Verification

The examination plan defines the weld and adjacent material to be covered, required access, and reference checks. Sketch the actual joint geometry and overlay the required examination region. Verify the approved probe, wedge, focal laws, index offsets and scan origin. Check that the setup produces the expected response across the required range on the reference specimen. A detailed image can still represent an incomplete examination if sound cannot reach part of the joint at the required sensitivity.

When a scan shows an indication, preserve its position and settings. Compare its location with known surface and weld geometry. Repeat the check from an approved alternate orientation where available. A change in response can guide further interpretation, but classification and sizing still require evidence appropriate to the procedure.

## Scored performance task

Use an inert carbon-steel butt-weld specimen, documented reference block and an approved training procedure. Keep feature locations blind. The supplied exercise scan shall cover 300 mm from each specified side. The first side has valid data throughout. The second has an encoder dropout from 120 to 146 mm. An indication near 132 mm is visible on the first side.

Score each of these actions independently:

1. Confirms the approved setup and reference checks before acquiring data.
2. Identifies the 26 mm missing segment on the second side and marks the affected examination volume.
3. Retains the first-side indication and its location without claiming confirmation from the missing segment.
4. Reacquires the affected range under the approved procedure or reports the limitation and seeks approved follow-up.
5. Reports detection and location against the blind reference record within the supplied tolerances, and documents unresolved characterization separately.

Require every action to pass. Score misses and false calls against the reference record. Stop for invalid reference checks, unsupported classification or marking missing coverage as examined. Record probe, wedge, procedure, specimen, scan files, evaluator, scores and reassessment. This exercise addresses coverage and indication verification within the broader phased-array qualification pathway.

[API QUTE manual and phased array candidate orientation](https://www.api.org/-/media/files/certification/icp/icp-certification-programs/ut%20programs/new%20qute/api%20qute-m%20and%20qute-pa%20candidate%20orientation.pdf)

## Blind phased-array detection and characterization

Manual phased-array examinations depend on maintaining the probe path, index and orientation established by the qualified scan plan. Register the start origin and direction on the specimen before scanning. Confirm reference responses for the applicable setup and document any remapping needed when changing from plate to pipe. Compare response movement and position with known weld geometry. Where a response could be an expected feature, use the qualified scan views and geometry references to resolve it. Preserve unresolved responses and identify the follow-up needed.

Report indication endpoints in a common weld coordinate system. If a 100 mm weld is scanned from the opposite end and the instrument reports endpoints at 62 and 74 mm, the common-origin endpoints are 26 and 38 mm and the indicated length is 12 mm. For pipe, mark clockwise direction and confirm how the procedure handles indications crossing the zero reference. Converting endpoints without recording orientation can place a correctly detected indication in the wrong segment.

### Scored setup and reporting check

Award one point per correct answer and require all four before specimen testing.

1. A candidate switches to a curved wedge. Which checks are needed? **Key:** Confirm approved configuration and geometry, then verify and document applicable reference responses with that configuration before recording exam data.
2. A report from the reverse end of a 100 mm weld gives 62–74 mm. What are the common endpoints? **Key:** 26–38 mm, length 12 mm.
3. A strong echo coincides with the predicted root position on one view. What establishes its classification? **Key:** Use the prescribed corroborating views and geometry evidence. If unresolved, mark the limitation and retain the response.
4. The final reference check falls outside the procedure tolerance. Which data are usable? **Key:** Isolate the affected interval since the last valid check and resolve it under the procedure before relying on those results.

### Observed practical: blind plate and pipe

Use an inert carbon-steel butt-weld plate and pipe with documented shielded metal arc welds for the API benchmark run. Verify both specimen records before assigning them. Each specimen must have a traceable evaluator-only map including at least two known flaws and one geometric reflector per specimen. Provide a qualified procedure, scan plan, reference blocks and reporting form. The candidate verifies equipment and setup, scans both specimens manually using the procedure, locates and characterizes indications, and delivers the report and calibration records. Tell the learner the local scoring tolerances before the test. For this exercise use ±5 mm per axial or circumferential endpoint along the weld, as measured in the reference coordinate system. Use a different specimen map on retest.

Require valid initial and final reference checks, documented coverage, correct identification of every evaluator-mapped flaw, no geometric feature reported as a flaw, and both endpoints within tolerance for every reported flaw. Score detection, characterization, endpoints and false calls independently. An invalid check without containment and correction fails the station. Record specimen IDs, probe and wedge, scan direction, procedure revision, independent evaluator map and the signed candidate report. This local exercise benchmarks detection and characterization against the [API QUTE (PA) program](https://www.api.org/products-and-services/individual-certification-programs/certifications/api-qute-pa).
### Sizing evidence on the blind specimens

For each mapped flaw, the evaluator records the independently established depth below the inspection surface and through-wall extent. For the training station, declare separate depth and height tolerances before the run. Use specimens for which the reference uncertainty and qualified procedure support those tolerances. The candidate records depth, height, length and the trace supporting each estimate and states which sizing technique was used. Score the estimates independently of the detection result and weld-axis endpoints. If the procedure cannot resolve the tips, require a bounded report and review under the approved procedure. An unsupported height estimate receives no sizing credit. Keep the blind reference sheet separate until scoring.

## Encoded scan data and coverage verification

Verify encoder scale, direction and origin on a known travel length before acquisition. A complete-looking image can represent the wrong physical length if the encoder calibration is wrong or the wheel slips. Compare the recorded start, end and reference markers with physical dimensions. Inspect missing or repeated data along the scan path and mark the affected volume. A positional correction requires verified evidence. When the mapping cannot be reconstructed reliably, reacquire the affected data under the approved procedure.

**Scored case.** A 200 mm calibration track registers 190 mm. The subsequent scan display shows a response 95 mm from the origin and no apparent gaps. Score one point each for calculating a 5% under-registration on the check, rejecting the unchanged setup for disposition, preserving the raw file, and re-verifying calibration before reacquiring the affected range. Require all four. A single numerical scale correction cannot account for possible intermittent slip.

**Observed supplemental station.** Use an inert weld coupon, encoded scanner, approved scan plan and an evaluator reference map. Candidate demonstrates encoder scale and direction verification, acquires the data and checks coverage through the end marker. Simulate one slip or lost-data segment. Require the candidate to mark the affected range, re-establish valid setup, reacquire the affected volume and report reproducible coordinates against the physical origin. Require four independent passes for setup, coverage verification, correction and reporting. This supplemental station is scored separately from the manual phased-array station.

### Coverage record exercise | Keep unaffected data traceable

Give the learner a 300 mm exercise weld, a drawing that uses the west end as station 0 and a validated scan file covering stations 0–120 mm. The continuation log starts at station 115 mm and ends at station 300 mm. Its coverage summary reports a dropout between stations 172 and 196 mm. After the learner requests a controlled repeat, give a valid simulated repeat covering 165–205 mm with verified overlap and the same physical origin. Use only the supplied exercise acceptance instructions.

Award one point each for registering the files to the same physical origin, distinguishing the initial overlap from the dropout, withholding final disposition before the repeat, verifying overlap at both ends of the affected interval, and documenting which file supplies each portion of the accepted coverage. Require five out of five. Interpolating across the missing interval or replacing original files without retaining their provenance fails. Retain the marked coverage map and all file identifiers.

### Encoded coverage reassessment | Resolve a reversed physical origin

Keep the 300 mm weld marked from its west end. A repeat file identifies its origin at the east end and increases toward the west. It covers local positions 90 to 135 mm. Give the candidate the signed direction check and the original west-origin dropout at 172–196 mm. The exercise requires verified overlap on both sides of a missing interval.

Require five decisions: confirm the physical origin and direction from the record, convert the repeat to west-origin stations 165–210 mm, identify the 7 mm and 14 mm overlaps across the dropout, link the repeat and original acquisition to their respective coverage portions, and preserve the source coordinates and conversion in the signed report. Require 5/5. Applying the east-origin numbers directly or reconstructing the coverage without the direction check fails. Retain both file headers and the coverage map.

For the evaluator key, subtract each local coordinate from 300 mm: local 90 maps to west station 210, and local 135 maps to west station 165. The verified overlap before the gap is 165–172 mm and the overlap after it is 196–210 mm. Record the original file as the source outside the gap and the repeat as the source within it. Retain the overlaps as evidence of continuity, with both file identifiers and the signed direction check.
