# Mid Consolutions → Flywheel Energy Vendorly Gate review cut QA

**Review timestamp:** 2026-08-28 15:18 CDT  
**Status:** Review cut only — not final, not published, and not approved for distribution  
**Review media:** `dist/video/midcon-flywheel-vendorly-gate.mp4`  
**10-second contact sheet:** `dist/video/midcon-flywheel-vendorly-gate-contact-sheet.jpg`

The MP4 uses the explicitly unapproved local scratch narration and scratch music bed. It is suitable for user review only. It must not be represented as final or as actual footage of Flywheel Energy operations.

## Media verification

| Check | Result | Evidence |
| --- | --- | --- |
| Duration 115–125 seconds | PASS | Container 119.808 s; video 119.800 s; audio 119.808 s. |
| 1920×1080 | PASS | ffprobe: 1920×1080. |
| H.264, 30 fps, yuv420p | PASS | ffprobe: H.264 High, 30/1 average and nominal frame rate, yuv420p. |
| AAC, 48 kHz, stereo | PASS | ffprobe: AAC LC, 48,000 Hz, two-channel stereo. |
| A/V duration agreement | PASS | Audio/video duration delta is 0.008 s. |
| Review file integrity | PASS | 27,465,294 bytes; SHA-256 `EF653AA203756DE8FD2D721A55469011EAD7B48CFFD51DFA1EB4D7A89F77B496`. |
| Scratch mix headroom | PASS WITH REVIEW NOTE | Integrated loudness −26.0 LUFS, 3.5 LU range, true peak −8.8 dBFS. No clipping. The intentionally conservative scratch level and voice/music balance require user listening approval before final mix. |

## Timed visual inspection

| Timestamp(s) | Result | Finding |
| --- | --- | --- |
| 00:00.3 and 00:10 | PASS | Problem scene is present immediately; title and disclosure are readable; no blank opening frame. |
| 00:14.8 / 00:15.2 | PASS | Intentional fade from problem to answer; no discontinuity or wrong-color flash. |
| 00:31.8 / 00:32.2 | PASS | Answer transitions to verified-entry proof; device frames remain within the image and the first claim animates in cleanly. |
| 00:57.8 / 00:58.2 | PASS | Verified entry transitions to live awareness at the exact chunk boundary without a blank frame. |
| 00:77.8 / 00:78.2 | PASS | Intentional fade into operational intelligence; no accidental hold on the previous scene. |
| 00:101.8 / 00:102.2 | PASS | Intelligence transitions into the pilot close; CTA is fully present after the transition. |
| 00:110, 00:115, and 00:119.2 | PASS | CTA remains visible through the final hold; no clipped ending or blank tail. |
| Every 10 seconds | PASS | The 12-frame contact sheet contains all six scenes with no blank frames, capture warnings, private data, or unexpected palette changes. |

## Design/spec acceptance checks

| Acceptance check | Result | Evidence / correction |
| --- | --- | --- |
| Approximately two minutes | PASS | 119.808-second container duration. |
| Every spoken product claim is visible or verifiable | PASS | Scene 2 shows the staffed/shared workflow; scene 3 shows voice entry, plate OCR/state, site/host/purpose, evidence and geofence claims; scene 4 shows the live roster; scene 5 shows Gate Log and PDF/Excel/Word export proof; scene 6 labels proposed pilot measures. Campaign validation also passes. |
| Flywheel and Mid Consolutions names, logos, and colors are accurate | PASS | Flywheel blue is dominant, Mid Consolutions blue is secondary, and Vendorly amber is reserved for actions/metrics. Names are spelled consistently. |
| No private or production data in any frame | PASS | Captures use the controlled fixture only; no real email, phone, credential, worker, or customer record is visible. |
| Plates, visitors, companies, and metrics are fictional/controlled | PASS | Visible records include controlled fixture identities such as Jordan Reed and Avery Cole and test plate `TX • 8LX231`; pilot measures are explicitly proposed measurements, not claimed outcomes. |
| Product screens remain legible on a presentation display | PASS | Primary 1920×1080 frames and short proof labels are readable at full resolution. Fine application detail is supporting evidence rather than required narration text. |
| Floating text remains inside safe areas | PASS | Contact and boundary sheets show no clipped titles, proof labels, disclosure, metrics, or CTA. |
| Captions remain in safe areas and readable without audio | CORRECTION FOR FINAL | The WebVTT cues cover the full narration and remain within 00:00–01:58.781, but a temporary burn-in inspection showed several long cues can obscure product proof and overlap CTA copy under a generic player style. Before final delivery, split/reflow long cues and validate the actual delivery-player or burn-in style. The review MP4 itself is not falsely presented as a caption-burned final. |
| Music never competes with narration | PASS WITH USER REVIEW REQUIRED | The mix uses narration at 1.0 plus sidechain-ducked music and has ample peak headroom. Objective checks show no clipping; subjective voice, pronunciation, and balance approval remains required because both tracks are explicitly scratch. |
| Field footage depicts credible and safe oilfield operations | PASS | NIOSH/NOAA/public-domain footage shows trucks, crews, pumpjack/site context without visible unsafe acts. Footage is subdued behind the product proof. |
| Final frame contains Flywheel Energy Spur pilot CTA | PASS | “Approve the Vendorly Gate pilot at Flywheel Energy Spur” is held from 01:42 through the 01:59.8 end (about 17.8 s, exceeding the four-second minimum). |

## Additional production checks

| Check | Result | Evidence / note |
| --- | --- | --- |
| Representative footage is not portrayed as actual Flywheel footage | PASS | Every scene using field footage carries the visible “Representative footage” disclosure; source clips contain no Flywheel claim or branding. |
| Footage and brand licenses | PASS FOR REVIEW | Every used visual asset is approved in `assets.json` with source and license evidence. Public-domain/CC0 evidence files are present. Scratch narration and music remain explicitly unapproved and review-only. |
| Capture warnings/errors | PASS | No reconnect, permission, loading, error, or fixture-warning state appears in inspected frames. |
| Transition continuity | PASS | All five scene changes were inspected immediately before and after their boundaries; dark frames at 00:77.8 and 01:41.8 are intentional crossfades, not blank output. |
| Claim restraint | PASS | The cut makes no regulatory-certification, guaranteed-safety, or guaranteed-performance claim. Pilot metrics are framed as measurements. |
| Default commercial preservation | PASS | Campaign selection remains query-scoped; export-contract regression covers both default and Midcon/Flywheel configurations, and typecheck/build pass after the capture synchronization repair. |
| Review-only labeling and source disclosure | PASS | This record and audio credits identify scratch assets and review-only status. No upload or publication occurred. |

## Corrections made before this accepted review cut

1. The first recorder attempt deadlocked on a capture promise even though the page and browser were ready. Capture start now resolves after the first committed browser paint, with a regression assertion.
2. The first encoded diagnostic cut held only the starting scene of each chunk. The scene timer now reacts to capture `autoStart`, with a regression assertion. That incorrect cut was rejected and replaced before this review record was written.
3. A truncated Playwright FFmpeg cache copy was replaced locally; the finished review MP4 was encoded and validated with a full FFmpeg build. No runtime binary was committed.

## QA verdict

**PASS FOR USER REVIEW, WITH TWO FINALIZATION ITEMS:**

- User listening approval/replacement of the scratch voice and music mix.
- Caption cue reflow plus visual validation in the actual delivery style.

All visual scene, product-proof, privacy, licensing, duration, format, transition, disclosure, and CTA checks required for a review cut pass. This verdict does not authorize final delivery or publication.
