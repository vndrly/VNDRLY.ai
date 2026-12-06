# Ask V workflow acceptance — November 11, 2026

Ask V uses an OpenAI model with VNDRLY's authenticated tools. It does not inherit
ChatGPT's connected apps, browsing, files, personal conversation history or device
permissions. Model fine-tuning does not implement absent application actions.

## Observed through the actual application API

| Workflow | Observed outcome |
| --- | --- |
| Site listing followed by “Next page please” | Two distinct pages; saved trace used offset 0 then 2, preserving page size. |
| Spoken-name spelling supplied as text | “Open Sand Roman Completions 2 on the Gate Map” opened the correct live map and selected San Roman gate 2. This was a typed test, not microphone acceptance. |
| Gate discovery | Authenticated vendor request executed `query_gate_stations`. |
| Tasks, channels, documents, search, live meetings, settings, inventory | Eight read workflows including gate discovery selected and executed their expected tools without a server error. An empty authorized result is distinct from unavailable functionality. |
| Unassigned synthetic task creation | Initially failed due to confirmation sequencing. After repair, the server prepared exact arguments, a subsequent Confirm created the task, and a fresh read verified it. |
| Synthetic task editing | Read current version, prepared exact update, confirmed, saved version 2 and verified the description. |
| Synthetic task completion | Prepared completion with the supplied resolution, confirmed, saved version 3 and read back completed status. No assignee, due date, or customer work was introduced. |

Local evidence is recorded in `.local/askv-workflow-live-results.json`,
`.local/askv-company-workflow-results.json`, `.local/askv-task-workflow-results.json`
and `.local/askv-task-completion-results.json`. Do not publish their raw records
as public documentation. Release/test evidence is in `.local/release-state.json`.

## Repairs and regression coverage

- The live-model evaluation uses the production OpenAI adapter and actual page
  tool packs. It now includes preparing a task before asking for confirmation.
- Exact pending values survive the next turn in the same user, organization,
  conversation and page context. This does not approve execution or override
  expiry, cancellation, current permission or record-version checks.
- Task completion sends the canonical completion action and supplied resolution.
  A task payload now describes its supported fields instead of accepting an
  undocumented object from the model.
- Task reads expose a continuation cursor, bounded page size, status/assignee
  filters and exact ID lookup. Legacy app callers retain their existing format.
- Next Steps partner-priority completion is saved even when normal ordering is
  chosen. Successful saving returns to the remaining work; failed saving stays
  in the editor. Existing role and company checks remain in force.

## Coverage limits and remaining handoffs

Runtime and database suites cover many additional mutation, permission,
confirmation, conflict and replay paths. They are not a claim that every action
has been exercised with a live model, real customer data and every device.

| Boundary | Meaning |
| --- | --- |
| Microphone and native devices | Actual spoken microphone-to-result acceptance and physical iOS device behavior remain separate checks. Synthetic speech and text cannot prove microphone behavior. |
| Files, photos, scanning, location | Device selection or permission can require a user action. Preparing upload metadata does not mean bytes were uploaded or a photo was captured. |
| External accounts | Provider readiness, an authorized connection and an executable tool are required. No arbitrary ChatGPT connector access is implied. |
| Task lists versus other lists | Task and site pagination are explicit. Each other list must use its own supported cursor; do not imply universal pagination from those two implementations. |
| Full workflow coverage | The matrix distinguishes live-model selection, actual execution and saved readback. Additional workflows need the same standard before being labelled fully accepted. |
| Cloud model evaluation | Local live evaluations work with the existing local credential. Copying that credential to GitHub was rejected by automatic approval review; the cloud evaluation is manual-only until that destination is explicitly authorized. No credential was transferred. |

MidCon's notification hold remains mandatory. Operational writes for acceptance
must use clearly synthetic records or isolated fixtures, not customer assignments.

## December 6 acceptance follow-up

A single continuous production-model task workflow now has cloud-isolated save
proof, beyond the earlier separate model and persistence checks. The real model
received IDs created by the disposable database, prepared the exact task, waited
for one Confirm, and submitted those same arguments through the canonical typed
confirmation boundary and task route. The saved result was returned to the same
model conversation. Exact authenticated GET and SQL readback matched; a separate
process recovered the original durable receipt. Assertions found one task, one
created event and one command receipt, with one executor invocation.

Evidence: focused cloud run `47621274577`, acceptance source
`49c5c7e6a2d906ca6d0a501232b79ea4d42b52e8`, new
`src/assistant/real-model-task-durable.database.test.ts`. The test fails closed
when explicitly enabled without a real model or exact request-bound relay;
ordinary suites skip this opt-in test. Provider credentials stayed local; cloud
relays contained synthetic fixture data only. No customer records, notifications,
calls or messages were created. The raw transcript and proof remain in the local
acceptance evidence folder rather than public documentation.

This proves one representative task path. It does not certify all action
variants, every UI form, the installed plugin's natural-language approval, actual
microphone recognition or physical iPhone/iPad behavior. The 29-group matrix and
23 representative isolated write groups retain their separate coverage limits.

## December 6 employee and company-policy continuation

An actual model employee workflow first failed because the model altered an
opaque concurrency fingerprint. Typed and native voice preparation now bind that
token to the actual authorized read under the same actor, company, membership,
session version, conversation and screen. Confirmation retains the reviewed
snapshot; canonical stale-record and permission checks remain in force. Voice
staff tools also retain their required nullable fields. The bounded baseline
cache expires after five minutes and holds at most 256 entries.

The repaired real-model employee chain passed isolated cloud run `47624039880`:
directory baseline, exact reviewed profile and access, one Confirm, canonical
save, SQL/readback, original durable receipt, fresh-process replay and model
acknowledgment. No user login account or shared customer record was created.
The final typed/voice focused suite passed 51 checks; final API/library types
passed run `47624713758`. This is additional employee evidence, not certification
of every form, physical microphone or installed plugin approval path.

Company-admin authorization for strictly internal vendor meetings is separate
from individual consent records. Web vendor profiles and iOS Profile expose
matching reviewed settings with exact saved-policy readback. Guests and outside
participants retain the separate authorization path. Partner company policy is
explicitly unavailable with the current vendor-only calling backend.

Windows capture preserves audio leases, mute, session changes and policy
revocation. Native server processing remains unavailable: the existing VPS
failed its resource admission and concurrent public-sample benchmark. John
deferred the hosting upgrade decision; deployment must not silently enable that
unready engine or switch call audio to another provider.

## December 6 third-pass reconciliation

The earlier inventory and coverage matrix are historical snapshots, not current completion certificates. The old focus-only web-control and missing employee-control findings were repaired in the current candidate. Actual model-to-durable-save chains are evidenced by the isolated task run 47621274577 and employee run 47624039880; neither implies complete runtime coverage of every form or physical device.

The current V/WIN follow-up adds a single-row Conversation heading with New, Archive dropdown, archive-current, and PDF icons. Current text is retained locally with Windows-user encryption and actor/membership/company/role scoping until explicit New; archived text opens read-only. Pending tool actions are not replayed from stored text. The synthetic desktop harness covers restore, archive listing, account isolation and New, separately from the fresh-process encrypted-store test.

Email folder selection defaults to Inbox and uses provider folder identities for standard/custom/nested folders, search, paging, counts and Mark all as read. Folder creation requires exact provider-ID readback; uncertain creation is explicitly unconfirmed and does not repeat a provider write. YouTube retains the same media inset when main is maximized before opening it.

Release publication, installed-package verification, physical microphone/device behavior and exhaustive per-form coverage remain separate evidence gates. The release ledger records the exact final candidate and publication outcomes. Native VPS transcription remains unavailable until the deferred capacity benchmark passes; no company policy was enabled by these checks.
