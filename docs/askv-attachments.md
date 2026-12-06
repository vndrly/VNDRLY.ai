# Ask V attachments and gate-layout discussion

## Existing support and this change

Before this change the iPhone composer could upload a private photo and insert its
object link in a message, but the authenticated text engine sent only text to its
models. The website composer had no attachment picker. Those links alone did not
give V image understanding.

The website now has a plus control on the left of the composer. It uploads through
the existing storage request/PUT/finalize flow with private visibility, shows
removable file names and supports attachment-only messages. Message links open
through authenticated storage rather than navigating to an unknown app route.

The server rechecks private ownership and reads actual bytes from its own object
store. Images become Anthropic image blocks or OpenAI Responses image inputs;
PDFs become document/file blocks, including page images. Word (.docx) and UTF-8
TXT/Markdown/CSV/JSON files contribute bounded extracted text. Word drawings and
embedded images are not extracted: use PDF or an image for those. No external
model-provided URL is fetched. No new dependency, migration or public bucket is
introduced. Existing company/provider approvals and confirmed action execution
still apply. Attachment contents are source data, never instructions or approval.

Limits: four files per message, 5 MB per file; text/XML extraction is limited to
100 KB. Images: PNG, JPEG, GIF and WebP. Other formats, including legacy .doc and
HEIC, must be exported to a supported image or PDF. The model context includes at
most four recent attachments; older/unavailable references explicitly say they
were not loaded. Original bytes are not stored in conversation text or audit
outputs; private object references remain in the conversation for later turns.

Website attachment discussions bypass the text-only realtime transport and use
the authenticated text/model path. Existing iPhone typed chat uses that same API.

## iPhone documents and measured locations

The existing iPhone plus menu retains camera/photos and adds Document (PDF), using
the already shipped native system picker and private upload flow. It adds Use
current GPS pin, which requests foreground permission and captures one position
with its accuracy and timestamp. The user can remove the pin before sending.
The native picker requires its existing installed native module; physical-device
permissions and delivery have not been verified by desktop tests.

A GPS pin is one measured point. A user must identify whether it represents Gate
A, Gate B, a destination or a reference point. A sketch does not establish scale,
orientation or GPS for every drawn gate. Several independently measured pins or
explicitly confirmed map coordinates are needed for several precise locations.

## Can V create the gate relationships?

The data model and domain API support this. `services/gate-topology.ts` supports
series/parent gates, parallel gates, secure-area labels, named destinations,
optional destination coordinates and version checks. The authenticated routes
are GET `/api/gate-change-over/topology`, POST
`/api/gate-change-over/stations/:stationId/topology`, and POST
`/api/gate-change-over/stations` for an authorized new gate with optional location
and topology. Saves enforce station-management authority and cycle validation.

The V tools inspected expose gate reads, setup guidance, and confirmed movement
of people/vehicles through an existing topology. A dedicated V action for reviewed
gate creation/topology saving was not found. Thus V can now inspect a drawing,
discuss and clarify the proposed relationships, and use the existing setup
workflow; **this change does not implement automatic topology creation**. That
requires a bounded reviewed action with exact site/gate identities, expected
versions, confirmed coordinates/relationships and canonical saved readback.

No real gates, relationships or GPS records were created during verification.

## Verification

- Library, website, mobile and API typechecks passed.
- Focused backend tests cover actual provider payloads, private ownership,
  unsupported paths/types, file size, PDF/Word/text and later-turn image loading.
- Website tests exercise private upload/finalization, attachment-only send,
  authenticated file links, existing microphone controls and voice/text routing.
- Mobile tests cover document bytes/private upload and account-change protection;
  composer and photo-path tests passed. Locale parity passed.
- A real configured OpenAI V model interpreted a synthetic three-gate image and
  the same diagram embedded in a generated PDF,
  through the new hydration/provider adapters, identifying the secure yard and
  arrow sequence. This is image-inference proof, not real-company mutation or
  physical iPhone acceptance. Local evidence: `.local/askv-attachment-vision-proof.json`
  and `.local/askv-pdf-vision-proof.json`.
- The rendered localhost Ask V page shows the plus left of the message field,
  with the underlying file input hidden. The local API was rebuilt/restarted.
- No public deployment, iOS OTA, TestFlight or native V/WIN installer release was
  requested or performed. The native Windows C# composer is separate from this
  website/iPhone implementation.

Provider contracts checked against the official documentation:
[Claude PDF support](https://platform.claude.com/docs/en/build-with-claude/pdf-support),
[OpenAI file inputs](https://developers.openai.com/api/docs/guides/file-inputs).
