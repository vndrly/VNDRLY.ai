# Ask V navigation and interaction coverage

This inventory distinguishes navigation guidance, client interaction, canonical
business operations, and verified persistence. A passing workflow-group test does
not certify every page, role, form, modal, popup, or device.

## Surfaces

| Surface | Existing mechanism | What must be verified separately |
| --- | --- | --- |
| Web | Page context, declared client intents, domain tools, explicitly exposed controls | Rendered destination, controlled form state, validated submission, saved readback |
| iOS (iPhone and iPad) | Native screen control registrations, domain tools, specialized embedded Gate bridge | Per-screen registration, phone/tablet layout, device permissions, current company and role, saved readback |
| ChatGPT plugin | Role/grant-dependent MCP tools and embedded workspace views | Authenticated tool exposure, exact operation arguments, user confirmation, executor result and durable readback |
| V/WIN | Native workflow intents and reviewed VNDRLY WebView controls | Native form state, exact control matching, review expiry, domain save/readback, installed build parity |

The source pass identified 177 web route occurrences and 104 Expo route-file
candidates. These are search candidates, not unique reachable pages or successful
walkthroughs. Dynamic branches, repeated controls, roles, and device states must
be expanded before claiming exhaustive coverage.

## Required case dimensions

For each reachable page and role, record how Ask V discovers and explains it,
opens the rendered destination, edits supported fields, selects options, validates
required values, presents the exact save review, accepts confirmation, submits
once, and reads the saved result back. Separately cover permission denials,
disabled and missing controls, ambiguous labels, stale page context, cancel/back,
unsaved changes, uploads and picker cancellation, offline failures, retries, and
multi-step handoffs. Mark unexecuted cases unverified.

## Confirmed scope boundaries

- A DOM focus operation is not a field edit, button activation, or saved result.
- A URL change alone is not proof that its destination rendered.
- A field can save immediately on change. Unannotated fields must not be treated
  as harmless draft edits; changing an autosaving setting requires its existing
  confirmed operation.
- A registered non-saving dialog opener does not authorize its form submission.
- Native first-employee onboarding progress is not repeatable employee creation,
  a sent invitation, or completion of legal onboarding requirements.
- Plugin metadata and source tool names do not prove a particular account's
  authenticated grants or the published plugin's behavior.
- V/WIN WebView controls are restricted to the supported VNDRLY page and exact
  current control. Passwords, authentication codes, private inputs, file pickers,
  off-origin links, ambiguous controls, and custom widgets need separate supported
  pathways.
- Simulated transcripts do not measure speech recognition. Physical iOS device
  behavior and voice accuracy remain distinct verification layers.

## Staff profile form coverage

The repeatable operational staff-profile flow is separate from first-employee
onboarding, account enrollment, portal login, certification and invitations.

| Surface | Implemented staff-profile contract | Required release evidence |
| --- | --- | --- |
| Web | Exact registered draft controls, role/site/notification choices, modal-bound review and one-use confirmation; stable user/company pending-operation recovery across tabs | Controlled dialog tests, actual API normalization, actor changes, lost responses, canonical receipt/readback |
| iOS | Repeatable Staff profile route plus existing Gate staff editor; field/role/site controls and consumed expiring review; secure pending-operation recovery | Native screen tests, serialized roster projection, screen remount/storage failure; physical-device rendering remains separate |
| V/WIN | Existing native staffing review/save path plus narrow registered web-control bridge; encrypted pending operation, awaited handler completion and exact saved readback | Native staffing assertions, asynchronous bridge tests and installed package verification |
| Plugin | Explicit staff-profile read/write scopes and authenticated action approval; current vendor-office authority or explicit platform-admin company target | Advertised scope checks and isolated-database atomic save, replay, stale request and rollback cases |

The canonical coordinator saves profile details, operational roles, site access
and a durable operation receipt together. Retries retain the original approved
operation. An empty receipt read does not authorize a new creation. Full profile
readback uses its permission-checked exact projection; bounded field/office
rosters are not substituted for it. Existing grants are not expanded implicitly.

Managed-contractor and existing-account linking retain their separate canonical
paths. Unknown contractor creation without its returned ID or an authoritative
receipt stays unresolved; matching names do not establish saved identity.
These specific form repairs do not certify every nested picker, page, role or
workflow. Exact validation and publication evidence belongs in the release ledger.

## Evidence discipline

Keep source inventories, mocked unit tests, model argument tests, isolated
database persistence tests, browser walkthroughs, and installed/published checks
as separate evidence columns. Record the exact source commit, role/company
scope, surface, action, expected result, observed result, and remaining limit.
Never report all workflows complete from representative cases alone.

The reproducible development inventory and source references are stored in the
local `askv-full-ui` evidence directory. Its broad lexical occurrence totals are
an investigation index, not a certification score.

## December 6 third-pass reconciliation

The earlier inventory and coverage matrix are historical snapshots, not current completion certificates. The old focus-only web-control and missing employee-control findings were repaired in the current candidate. Actual model-to-durable-save chains are evidenced by the isolated task run 47621274577 and employee run 47624039880; neither implies complete runtime coverage of every form or physical device.

The current V/WIN follow-up adds a single-row Conversation heading with New, Archive dropdown, archive-current, and PDF icons. Current text is retained locally with Windows-user encryption and actor/membership/company/role scoping until explicit New; archived text opens read-only. Pending tool actions are not replayed from stored text. The synthetic desktop harness covers restore, archive listing, account isolation and New, separately from the fresh-process encrypted-store test.

Email folder selection defaults to Inbox and uses provider folder identities for standard/custom/nested folders, search, paging, counts and Mark all as read. Folder creation requires exact provider-ID readback; uncertain creation is explicitly unconfirmed and does not repeat a provider write. YouTube retains the same media inset when main is maximized before opening it.

Release publication, installed-package verification, physical microphone/device behavior and exhaustive per-form coverage remain separate evidence gates. The release ledger records the exact final candidate and publication outcomes. Native VPS transcription remains unavailable until the deferred capacity benchmark passes; no company policy was enabled by these checks.
