# SiteCom operating gates, field tickets and camera capture

Local development batch, December 13, 2026. Not a shipped camera deployment.

## What exists

Five configured gates can remain on one site while only two are operational.
Gate identity/history survives deactivation. Assume Watch now activates an
authorized inactive gate in the same transaction as watch custody. Independent
posts retain independent SiteCom tickets; explicit topology/site links reuse the
linked scope's open ticket. Watch/duty records retain operator, times and ticket
binding. Activation is recorded in `gate_shift_actions`; administrative closure
retains its versioned `work_hub_audit_log` record. Closure still requires the
watch to end first. Releasing a watch is not itself proof that a physical gate
closed. Linked Gate logs use the existing authorized traffic scope, including
historical crossings through gates that are now inactive.

Field workers can create a self-service ticket on site, start an eligible
assigned/open ticket and record work/evidence. `routes/field.ts` implements field
self-create and optional verified check-in. Ask V/ChatGPT expose permissioned
`manage_ticket_record`, `set_ticket_lifecycle`, comments and review actions;
ChatGPT requires the matching grant, current authorization and confirmation.
Tool availability is not evidence that a particular worker has those grants.
Camera crossing evidence must not start/end labor, approve charges, reopen a
closed invoice or substitute for actual job evidence.

Gate visits already store entry/exit times, GPS evidence and private photos.
`ticket-gate-proof.ts` and the web/native ticket proof components read visits
whose saved `gate_capture.ticketId` matches the authorized ticket. Today that
server-assigned ticket link comes from a verified Fleet arrival run. It is not
yet automatically made for an ordinary welder/service ticket. Names, plates and
company text are not reliable authorization or ticket identity.

## Capture socket implemented locally

`artifacts/api-server/src/cameras/crossing-capture.ts` supplies the snapshot
adapter contract, signed gateway transport, validation, private object storage,
deduplication and camera audit receipts. It builds on existing camera registry,
streaming playback and `site_visits.gate_capture`; no new database table or
external package is required.

- New committed perimeter entries/exits trigger capture asynchronously. Crossing
  saves do not wait for a camera or roll back because capture failed.
- An authenticated current Gate operator can explicitly retry the saved event:
  `POST /api/gate-change-over/:stationId/captures/:visitId` with
  `{ "direction": "entry" }` or `exit`.
- A pending admission/clearance is not a crossing; an exit needs a saved exit.
  Internal secure-area movements cannot impersonate perimeter photos.
- Binding is server configured using `SITECOM_CAPTURE_BINDINGS`, a JSON object
  keyed by station UUID, each value containing optional `entry` and `exit`
  camera-channel UUIDs. Separate channel/gate directions remain explicit.
- The channel must belong to the same site's enrolled, online, unrevoked gateway.
  No client-provided camera URL or credentials are accepted.
- Set `CAMERA_CAPTURE_SIGNING_SECRET` only when deploying a compatible gateway.
  This batch does not set it or enable any camera. Demo YouTube players never
  implement this adapter and never supply proof.
- The gateway now implements `POST /v1/crossing-captures` at its registered HTTPS
  base URL. Verify `x-vndrly-signature` as HMAC-SHA256 of the exact body. The
  signed body contains captureId, visitId, siteId, stationId, direction,
  occurredAt, requestedAt, optional already-verified ticketId and channelId. The gateway
  must authorize that channel and preserve this capture identity across retries.
- Return `{channelId,capturedAt,contentType,imageBase64}` using JPEG or PNG.
  API checks channel identity, image signature/size and capture time within five
  seconds of the recorded crossing. Late retries need the actual archived
  frame at that time; a current frame is not historical crossing proof.
  Time/channel correlation does not itself verify a driver's identity, read a
  plate or authorize admission; those remain separate recorded facts.
- An adapter has eight seconds. Rejected/late data cannot become proof. No
  provider or offline hardware produces `unavailable`; other bounded failures
  produce `failed`. Receipts live under `gate_capture.automaticCapture` and in
  `camera_audit_log`. Successful frames append to existing private images with
  phase, channel, actor, capture time, receipt time and SHA-256.
- PostgreSQL advisory locking prevents duplicate successful attachments across
  concurrent API workers/retries. Original manual images and the verified
  ticket link are preserved. This is a snapshot socket; existing playback
  supplies live video. Video clip recording and automatic crossing detection
  are not implemented by this change.

The included gateway adapter reads each channel's optional local `snapshotUrl`
and `snapshotAuthorizationEnv` in `camera-gateway.json`. The latter names a
gateway environment variable containing the camera's HTTP Authorization value;
neither that value nor the LAN URL leaves the gateway. Only locally configured
HTTP(S) sources are fetched, without redirects. No camera credentials are added
by this batch. Some cameras need a model-specific authenticated adapter instead.
The included adapter takes live JPEG/PNG snapshots; it explicitly rejects old
crossings instead of returning a present frame. Archive adapters can implement
the same API contract later.

Connecting real hardware still requires configuring its gateway's snapshot
URL or hardware adapter, channel/direction mapping and credentials, then testing time
synchronization, access, image quality, outages and reconnects on that site.
This is not a claim that an unknown camera supports snapshots or archive lookup.
Automatic hooks currently cover the canonical online perimeter visit routes;
offline backfill/other crossing sources need an explicit historical-capture
policy. There is no unbounded retry worker or fabricated recovery image.

## Work Hub follow-through

Use the existing ticket as the job's identity: select assigned/open work or
create authorized work, confirm the actual site/service/worker, record evidence,
then close for review. For remediation, retain the previous job/weld reference;
do not silently reopen finalized billing records.

Add an explicit, audited ordinary-field visit-to-ticket association using the
actual worker/crew and ticket/site/vendor authorization. Support several gate
crossings per job and several valid work sessions per visit without guessing
from matching text. Permit authorized parties to see crossing proof without
exposing another vendor's prices or private job records. Keep missing photos,
ambiguous associations and camera outages visible for review. Capture can then
append evidence to that same visit/ticket identity without changing its labor
clock or office status.

The ticket proof view currently projects linked crossing evidence, not a complete
Gate opening/closing/watch audit report. A combined operational/ticket audit
projection remains part of this Work Hub follow-through; existing audit records
must be reused rather than calling that projection complete today.
