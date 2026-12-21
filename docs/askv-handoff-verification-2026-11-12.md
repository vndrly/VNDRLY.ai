# Ask V implementation and verification — November 12, 2026

## Result and preserved baseline

Most of the attached review was already implemented. This continuation preserved that work, reproduced six remaining problems, repaired them, and verified the affected workflows. This is source/test verification, not deployment or complete live-model/device acceptance.

- Checkout: `872424888c66458c7f15fd5237c3da3d800444b8`; 290 pre-existing modified/untracked paths.
- Read root AGENTS.md, the comprehensive review, original 365-entry inventory, workflow acceptance report, and conversational-core checkpoint.
- Baseline hashes/status: `.local/askv-handoff-baseline-20261112.json` (7,373 files). Preservation check found no missing baseline files; eight existing files changed by this continuation. Concurrent changes to two unrelated Gate documentation files were left intact.
- No commit, push, release, production restart or deployment performed. Existing local application services were left running.

## Implementation checklist

- [x] Preserve and inspect existing P1-01–07 and P2-01–16 implementations instead of recreating them.
- [x] Reproduce remaining Gate lookup, correction and uncertain-save failures; repair with regression coverage.
- [x] Preserve pagination/filter continuity for large tool results.
- [x] Give native Ask V the same permission-filtered command tools as web Ask V.
- [x] Exercise a complete scripted Gate conversation through production tool dispatch, HTTP routes and isolated PostgreSQL.
- [x] Verify canonical property-visit and billing contracts.
- [x] Finish assistant/API, web and mobile regression suites.
- [x] Verify rendered web/mobile previews and read back the company notification hold.
- [x] Refresh tool inventory and record execution limits.

## Confirmed gaps repaired

| Finding / demonstrated problem | Implemented behavior | Evidence |
| --- | --- | --- |
| P1-06/07: malformed, empty or explicitly uncertain mutation output could release the Gate reservation and permit replay | Unknown results retain `outcome_unknown`; an ID or `ok:true` cannot override explicit uncertainty. Ordinary validation rejection remains correctable. | Six unknown-result reproductions failed before repair and pass afterward; persistence and result-contract tests. |
| Gate active-visit lookup lost punctuated plates/state filters before pagination | Normalize plate punctuation/case and send exact plate/state filters to the canonical API; expose the fields in discovery and checkout schemas. | Production-adapter regressions and canonical HTTP conversation. |
| Spoken full state names failed history matching; invalid states were silently discarded | Normalize states consistently in lookup/preparation; request clarification for an invalid explicit state. | Both failures reproduced, then passed. |
| Corrected driver/company could inherit the previous driver's missing name | Do not autofill historical first/last names when the supplied driver or company changes; retain unchanged returning-vehicle convenience. | Corrected-name, changed-company and unchanged-return tests. |
| P1-05/P2-16: oversized observations lost cursors/query state | Retain exact bounded pagination metadata and ordered record references, marked incomplete and requiring fresh reads for details. Preserve organization/tool/private-result checks. | Large-result, independent-cursor and privacy tests. |
| P1-04/P2-01: actual native `/mobile/askv` received 15 generic tools versus 33 web command tools | Classify native command routes with the web command pack while retaining role filtering and conversation/confirmation identity. | Four role variants reproduced; route aliases, parity and financial-authority isolation pass. |

Changed existing source is limited to assistant result handling, Gate task state, voice adapters, schemas, continuation context and tool-pack classification, plus related existing tests. Four new regression test files cover Gate recovery, canonical conversation, large-result continuation and native command parity. No billing, company hold or application onboarding rules were changed.

## Verification

| Run | Result |
| --- | --- |
| Broad assistant/API suite, including company hold, access boundaries and canonical Gate journeys | 1,214 tests / 176 files passed |
| Continuity/native parity/billing retest after those changes | 59 tests / 8 files passed, including 20 billing tests |
| Final Gate retest after state normalization | 63 tests / 5 files passed |
| Web Ask V/assistant/Gate UI regressions | 287 tests / 41 files passed |
| Mobile Ask V/assistant/Gate UI regressions | 288 tests / 37 files passed |

Counts overlap; they are not a unique-test total. The broad suite preceded the last continuity/native/state changes; affected suites were rerun after those changes.

The new canonical conversation exercises missing information → driver correction → stale edit/action rejection → confirmation → saved check-in with injected readback loss → read-only recovery → replay without a second write → normalized plate lookup → checkout → cancellation and company/invitation access denial. PostgreSQL and HTTP assertions confirm exactly one property visit, one check-in POST and one checkout POST. Tool selection is scripted, not live-model acceptance. Existing inner-movement/outer-visit and billing-period suites passed.

Tests used a newly created local PostgreSQL instance on 127.0.0.1:55440 and a verified fresh test database with external credentials excluded. The instance was stopped after verification; its data was retained. No shared customer database was reset or erased.

Rendered local web Gate Map loaded its expected heading; web Ask V and Expo mobile Ask V at 390×844 loaded their composers and were visually inspected. No operational mutation was submitted. Existing mobile navigation labels look crowded at this width; native hardware acceptance remains separate.

Read-only `/api/notifications/company-holds` returned HTTP 200: MidCon Solutions/vendor 1054, `allRecipientsPaused=true`, `expiresAt=null`, `automaticResume=false`; in-app, push, email and SMS held. No real notifications/invitations were sent, real assignments changed, credentials rotated or customer data deleted.

Inventory: `docs/askv-tool-inventory-2026-11-12.csv` records 369 tools (the original 365 plus four already-existing Gate tools), eight dynamic/legacy opaque schemas, no duplicate names and only the three documented legacy replacements unexposed. Vendor-admin web/native command packs both contain 33 tools with identical 21,469-character definitions. Static reachability is not execution certification.

## Failures and remaining acceptance

- The standard test wrapper stopped before tests on an existing `safety_maturity_assessments_org_type_org_id_pk` schema-drift proposal requiring DROP/re-add. No destructive proposal was applied. Verified isolated direct Vitest runs supplied the results above; they do not waive this release gate.
- No full release/typecheck/merge pipeline or publication was run. No full-ship authorization is inferred from this handoff.
- Live-model tool selection across all 369 tools, production latency and exhaustive role/company/interface combinations are not certified by these tests.
- Physical iPhone/iPad microphone, Bluetooth, background/resume and native offline behavior remain unverified; Expo browser rendering does not establish them.
- A check-in response lost before any visit ID is available still cannot be conclusively recovered by the existing design. It remains unknown and blocks automatic replay; this continuation does not claim otherwise.

Detailed logs and scripts are retained under `.local/askv-handoff-*`: `assistant-suite.log`, `continuity-fixed.log`, `final-gate.log`, `web-tests.log`, `mobile-tests.log`, `ui-tests.json`, `rendered.json`, `company-hold.json`, `preservation.json` and `inventory.json`. The original November 11 review, inventory and acceptance reports are preserved.
