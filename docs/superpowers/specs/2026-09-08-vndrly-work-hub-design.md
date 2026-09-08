# VNDRLY Work Hub Architectural Design

**Date:** 2026-09-08

**Status:** Written design for product review; implementation plan intentionally deferred

**Release contract:** One integrated web and iOS release, including one TestFlight build. The phases below are implementation and rollout controls inside that release, not separately shipped products.

## 1. Executive summary

Work Hub is VNDRLY's native collaboration and operational coordination subsystem. It gives vendor administrators, office employees, foremen, field employees, gatekeepers, and partner users one permission-aware place for messages, files, notes, tasks, checklists, forms, announcements, schedules, meetings, search, and AskV-assisted follow-up. `Work Hub` appears as a left-navigation destination on web and as a first-class authenticated destination on iOS.

The recommended architecture is a modular Work Hub domain inside the existing Express/PostgreSQL monolith, with shared TypeScript contracts consumed by the React web and Expo iOS clients. All records carry an owning organization and an explicit operational context. A central authorization service derives access from the current authenticated membership plus ticket, site, crew, gate, or partner/vendor relationships. This avoids a second identity or permission model and makes tenant isolation testable at one boundary.

VNDRLY remains authoritative for schedules, tasks, identities, permissions, notes, files, search, meetings, and archives. Microsoft 365 is optional and read-only in this release: an administrator may connect a tenant and select calendars whose events are imported as labeled external projections. An audio provider may supply media transport, recording, and transcription behind an adapter, but VNDRLY owns every business record and user experience. No provider or dependency is selected by this design.

The design reuses the current comment, attachment, notification, SSE, mobile push/deep-link, scheduling, ICS, AskV, membership, approval, and audit foundations where their contracts are sound. Existing ticket and Hotlist comments remain intact and are surfaced through adapters in Work Hub rather than rewritten or duplicated during this release.

## 2. Goals and non-goals

### 2.1 Goals

- Make operational context—not a generic social feed—the organizing principle.
- Give each user a personal Home view of schedules, tasks, mentions, approvals, announcements, training/expiration items, and meetings.
- Support channels attached to organizations, tickets, sites, crews, and gates.
- Deliver threaded messages, mentions, reactions, read state, attachments, voice notes, search, lightweight shared notes, tasks, reusable checklists, recurring forms, acknowledgements, approvals, and targeted announcements.
- Unify native shifts, availability, open shifts, swaps, coverage, ticket schedules, meetings, deadlines, and approved read-only external calendar events.
- Deliver audio-only meetings directly in VNDRLY web and iOS, including the complete meeting lifecycle and archive.
- Extend existing notifications, push, deep links, preferences, urgent delivery, and digest behavior.
- Make Work Hub content available to permission-aware universal search and AskV with citations and confirmation-gated writes.
- Preserve reliable mobile use under intermittent connectivity through durable idempotent mutations, local drafts, upload retry, and explicit sync state.
- Define retention, versioning, exports, and auditable administration from the start.
- Ship vendor and partner organization experiences, including authorized gate-company continuity, in the same integrated release.

### 2.2 Non-goals for this release

- Replacing VNDRLY authentication, membership, ticket, site, crew, gate, certification, or approval domains.
- Making Microsoft 365 required, two-way calendar synchronization, or using Outlook as the scheduling source of truth.
- Selecting, purchasing, or installing an audio/recording/transcription provider before a separate dependency decision.
- Video meetings, screen sharing, webinar features, dial-in telephony, public/anonymous meetings, or federation with external chat systems.
- Full office-document co-authoring. Operational notes use lightweight structured rich text with version history; uploaded office files remain versioned attachments.
- Replacing existing ticket/Hotlist comment persistence in this release. Work Hub can present those threads through a compatibility adapter.
- Autonomous AskV writes. Suggested tasks, assignments, announcements, approvals, and schedule changes require a human confirmation.
- The adjacent Gate/AskV visual refinements listed in section 25.

## 3. Existing foundations and reuse decisions

| Capability | Current VNDRLY foundation | Work Hub decision |
|---|---|---|
| Contextual discussion | Ticket and Hotlist comments support mentions, attachments, edit history, soft removal/restoration, participant lookup, read receipts, notifications, and live invalidation | Keep current records and endpoints. Add a `LegacyThreadAdapter` so ticket/Hotlist discussion can appear in contextual Work Hub views. New organization/site/crew/gate channels use the new model. A later migration is optional and outside this release. |
| Files | Supabase Storage, guarded upload/download routes, attachment URLs | Reuse storage and server-authorized access. Add Work Hub file metadata, versions, checksums, ownership, context, retention, and scan state; never expose a bucket as an authorization boundary. |
| Real-time updates | PostgreSQL `LISTEN/NOTIFY`, monotonic event sequences, SSE, heartbeat, `Last-Event-ID` gap detection and refetch | Create one Work Hub event envelope and scoped SSE stream using the same pattern. Events invalidate/refetch authoritative rows; they are not the database. |
| Notifications | In-app notification table, preferences, dedupe keys, SSE inbox updates, browser notifications, Expo push, email/digest seams, synchronized read operations | Extend the type/category registry and deep-link resolver. Preserve one notification inbox and one per-user read state. Add urgency, digest class, and Work Hub preference dimensions additively. |
| Scheduling | Ticket schedule fields/routes, certification warnings/blocking, crew conflicts, reminders, ICS endpoint, web schedule, mobile 14-day foreman schedule | Add a native calendar projection service that merges source records without copying them. Shifts/availability/open shifts/meetings get their own authoritative records. Ticket schedules stay authoritative in `tickets`. |
| Mobile | Expo iOS app, push registration, deep-link resolution, notification views, audio-session handling, ticket voice clips | Extend routes and push mappings. Reuse proven audio permission/session patterns, but isolate meeting audio from AskV and push-to-talk ownership. Add an offline outbox. |
| Identity/authorization | Cookie sessions, `user_org_memberships`, active context switching, vendor/partner/field roles, ticket/site/gate access helpers | Centralize Work Hub policy evaluation around active membership and resource relationships. Do not create Work Hub-only users or shadow roles. |
| AskV | Permission-aware tools, citations/source links, action confirmation, action audit, web/iOS voice surfaces | Add read tools over authorized Work Hub projections and confirmation-gated write tools. Reuse audit and client refresh contracts. Meeting summarization is asynchronous and source-linked. |
| Audits/approvals | Existing audit tables, soft deletion patterns, approval workflows, export audits | Use immutable Work Hub audit events plus domain histories. Reuse the common approval execution vocabulary while keeping approvals context-bound. |

The current foundations are patterns to reuse, not permission shortcuts. In particular, existing ticket comment participant fan-out is broader than some future channel membership rules; all Work Hub reads and events must pass the central policy service.

## 4. Architectural approach and alternatives

### 4.1 Recommended: modular domain in the existing monolith

Add a `work-hub` domain to the API server, shared contracts/client generation, and focused web/iOS feature modules. PostgreSQL remains the transactional store; Supabase Storage holds binary content; current workers handle reminders, recurring materialization, digests, indexing, retention, and provider jobs. The audio and Microsoft integrations are ports with disabled default adapters.

Benefits: atomic writes with existing operational records, immediate reuse of identity and notifications, no distributed authorization drift, simpler release operations, and the lowest cross-tenant risk. The main risk is module size, addressed by explicit subdomain boundaries and route/service/repository separation.

### 4.2 Rejected: separate collaboration microservice

A separate service could scale chat and meetings independently, but it would duplicate identity/context resolution, introduce cross-service transactions, complicate offline conflict handling, and widen the leak surface. Current scale and the one-release requirement do not justify it. The provider-facing ports preserve a future extraction seam.

### 4.3 Rejected: provider-led Microsoft/Teams workspace

Using Teams/Outlook as the core would speed some commodity features but violate native availability, make Microsoft required, fragment mobile UX, and create competing sources of truth. Microsoft remains an optional labeled input through a narrow adapter.

## 5. System context and ownership

```text
Web React client ---------\
                          >-- VNDRLY API -- Work Hub domain -- PostgreSQL
iOS Expo client ----------/         |              |          Supabase Storage
                                    |              |
                                    |              +-- background jobs/outbox
                                    |
                                    +-- WorkHubEventStream (SSE) + notification/push pipeline
                                    +-- Search/AskV projection layer
                                    +-- CalendarConnector port ---- Microsoft adapter (optional)
                                    +-- MeetingMediaProvider port - specialist provider (unselected)
```

VNDRLY owns the canonical IDs and lifecycle for channels, messages, files, notes, tasks, forms, announcements, shifts, meetings, attendance, agendas, transcripts, summaries, exports, and audit records. Provider identifiers are opaque references stored only on connector/session records. Provider outages cannot prevent native non-provider Work Hub operations.

## 6. Domain modules and boundaries

Each module exposes service methods and typed API contracts; callers do not query another module's tables directly except through documented read projections.

1. **AccessContext** resolves the active membership, platform-admin status, resource relationships, and a normalized `ScopeGrant` for every request.
2. **Channels** owns channel definitions, context bindings, membership overrides, favorites, and channel visibility.
3. **Messaging** owns new Work Hub threads, messages, mentions, reactions, read cursors, voice-note metadata, edits, and soft deletion. `LegacyThreadAdapter` reads current ticket/Hotlist discussions.
4. **Content** owns file metadata/versions, upload sessions, operational notes, note revisions, and context-bound downloads.
5. **WorkManagement** owns tasks, assignees/watchers, checklist templates/runs/items, recurring form templates/instances/responses, acknowledgements, and approval requests/decisions.
6. **Announcements** owns targeting, delivery snapshots, required acknowledgement, reminders, closure, and reporting.
7. **Scheduling** owns shifts, availability, open shifts, claims, swaps, coverage, native operational-calendar projections, conflicts, and qualifications. It reads ticket schedules but does not copy or mutate them except through existing ticket scheduling services.
8. **Meetings** owns meeting series/occurrences, roles, invitations, RSVP, agenda, attendance, chat linkage, consent, archives, transcript segments, summaries, and exports. `MeetingMediaProvider` performs media-specific operations.
9. **Notifications** maps domain events into the existing notification pipeline, urgency/digest policy, push payloads, and deep links.
10. **Search** indexes authorized Work Hub entities and existing operational records into a permission-filtered projection.
11. **AskV Work Hub Tools** reads through Search/domain services and proposes mutations through existing confirmation/audit contracts.
12. **Connectors** owns company-authorized external connections, encrypted credentials, selected resources, sync cursors, projections, health, and revocation. `CalendarConnector` is its first port.
13. **Governance** owns policies, legal holds, retention jobs, export jobs, and immutable audit events.
14. **WorkHubEvents** publishes durable domain-event rows and fan-out hints. Consumers are idempotent.

## 7. Context, tenancy, and authorization

### 7.1 Scope model

Every Work Hub aggregate has exactly one `ownerOrgType` (`vendor`, `partner`, or `gate_company`) and `ownerOrgId`. A record may additionally bind to one operational context:

- `organization(ownerOrg)`
- `ticket(ticketId)`
- `site(siteId)`
- `crew(crewId or stable crew context key)`
- `gate(siteId, gateCompanyOrgId)`
- `meeting(meetingId)` as a child context whose parent is one of the above
- `personal(userId)` only for private drafts/preferences, never shared business records

The database stores typed nullable foreign keys plus a checked `context_type`; it does not trust a free-form polymorphic ID alone. A context resolver verifies that the bound resource is visible to the owner and the acting membership at creation time.

### 7.2 Policy evaluation

Every list, detail, search, download, SSE subscription, export, and provider webhook reconciliation calls `authorizeWorkHub(actor, action, resource)`. The result includes `allow/deny`, effective organization, reason code, and field redactions. It is evaluated from the authenticated user and active membership, never from client-supplied role or organization IDs.

Baseline capabilities:

| Actor | Default capability inside authorized context |
|---|---|
| Vendor organization admin | Create/manage org and operational channels; target members; manage schedules, meetings, policies, exports, and connector settings; view vendor-owned records across authorized partner sites |
| Vendor office member | Participate in granted contexts; create ordinary messages/files/notes/tasks; scheduling and announcement administration only when delegated |
| Foreman | Participate in assigned ticket/site/crew contexts; coordinate assigned crew; acknowledge, complete tasks/forms, and join meetings |
| Field employee | Participate only in assigned/invited contexts; manage own availability, tasks, acknowledgements, RSVP, and shift requests |
| Partner organization admin | Equivalent organization-level Work Hub administration for partner-owned contexts and partner sites; visibility into cross-org contexts only when the operational relationship grants it |
| Partner member/AP | Participate according to membership and existing role capabilities; approvals remain capability-specific |
| Gate-company admin | Retain access to records and collaboration owned by the gate company across partner sites for which the gate company is currently or historically authorized; may administer gate-company members and exports |
| Gatekeeper | Participate in assigned gate/site contexts and relevant meetings/tasks; cannot browse unrelated vendor/partner content |
| VNDRLY platform admin | Support access only through explicit platform capability, audited on every sensitive read/export; no implicit use in ordinary tenant UX |

### 7.3 Cross-organization collaboration

Cross-org access is explicit. A channel has one owner and may have `channel_grants` to another organization, site relationship, ticket participant set, or named users. Grants specify capabilities (`view`, `post`, `upload`, `manage_tasks`, `schedule`, `host_meeting`, `export`) and effective dates. Revocation blocks future access immediately; retention rules determine whether records are retained for the owning organization.

A user switching organization context receives a distinct authorization scope and unread projection. IDs alone never authorize access. Search documents, SSE events, notifications, and deep links are re-authorized at open time.

### 7.4 Gate-company continuity

Gate collaboration created under a gate-company-owned channel stays owned by that company. Site authorization is captured in a temporal `gate_site_grant` with start/end and grant source. Ending the relationship removes access to new partner-owned material but does not erase gate-company-owned records or the company's permitted historical archive. Partner-owned content shared into the gate channel follows its owner's retention and post-revocation grant policy. This distinction must be visible in exports and audit logs.

## 8. Data model

All new tables use bigint/identity or the repository's established key convention, UTC timestamps, explicit foreign keys, and indexes beginning with owner/scope. Enumerated states are database-checked and mirrored in Zod/OpenAPI. Additive tables are preferred over altering high-traffic legacy tables.

### 8.1 Core collaboration

- `work_hub_channels`: owner org, context type and typed context FKs, name, kind, visibility, lifecycle, retention policy, created/archived metadata.
- `work_hub_channel_grants`: channel, grantee kind/id, capabilities, effective window, issuer.
- `work_hub_channel_members`: explicit user membership, channel role, notification override, joined/removed timestamps. Derived ticket/site participation is not redundantly copied here.
- `work_hub_threads`: channel, optional parent entity, title, state, created/resolved metadata.
- `work_hub_messages`: thread/channel, author, body document/version, client mutation ID, reply-to, edited/deleted metadata.
- `work_hub_message_mentions`: message, mentioned user, delivery state.
- `work_hub_message_reactions`: message, user, normalized emoji; unique per message/user/emoji.
- `work_hub_read_cursors`: user/channel and optional thread cursor, last event/message ID and timestamp.
- `work_hub_voice_notes`: message, file version, duration, codec, waveform summary, transcription state/text reference, consent/provenance.

Message content uses a versioned JSON document schema restricted to paragraphs, lists, links, and mentions plus a normalized plain-text column for preview/search. It does not accept executable HTML. Edits append `work_hub_message_versions`; deletion is soft and audited.

### 8.2 Files and notes

- `work_hub_files`: owner/context, logical filename, media type, lifecycle, retention/legal-hold state.
- `work_hub_file_versions`: file, storage object key, byte size, checksum, uploader, scan state, created timestamp. Object keys are opaque and downloads require a fresh authorized server response.
- `work_hub_notes`: owner/context/channel, title, current revision, status.
- `work_hub_note_revisions`: note, revision number, document JSON/plain text, author, conflict parent, created timestamp.

Notes use optimistic revision numbers. Concurrent edits return `409 note.revision_conflict` with the current revision; clients preserve the local draft and offer retry/copy rather than silently overwriting.

### 8.3 Tasks, checklists, forms, approvals, announcements

- `work_hub_tasks`, `work_hub_task_assignees`, `work_hub_task_dependencies`, `work_hub_task_activity`.
- `work_hub_checklist_templates`, `work_hub_checklist_template_versions`, `work_hub_checklist_runs`, `work_hub_checklist_items`.
- `work_hub_form_templates`, `work_hub_form_template_versions`, `work_hub_form_schedules`, `work_hub_form_instances`, `work_hub_form_responses`.
- `work_hub_ack_requests`, `work_hub_ack_recipients`.
- `work_hub_approval_requests`, `work_hub_approval_steps`, `work_hub_approval_decisions`.
- `work_hub_announcements`, `work_hub_announcement_audience`, `work_hub_announcement_recipients`.

Audience and assignment records are snapshotted at publication/assignment time for proof, while newly eligible users may be added only through an explicit audience policy. Template versions are immutable once used. Recurrence stores a validated rule plus timezone; a worker materializes only a bounded future horizon and uses a unique series/occurrence key.

### 8.4 Workforce scheduling

- `work_hub_shifts`: owner/context, start/end/timezone, required role/qualifications, capacity, status.
- `work_hub_shift_assignments`: shift, user/person, state, assignment source, confirmation.
- `work_hub_availability`: user, interval, availability type, timezone, recurrence/version.
- `work_hub_open_shift_claims`: shift, claimant, state, qualification snapshot.
- `work_hub_shift_swap_requests` and `work_hub_shift_swap_participants`.
- `work_hub_schedule_conflicts`: source references, severity, rule code, evaluation timestamp, resolution/override and actor.

Certification and qualification truth remains in existing employee/work-type records. Conflicts are derived evidence, not an alternate certification database. Ticket schedules remain in `tickets`; the operational calendar reads them through a projection.

### 8.5 Meetings

- `work_hub_meeting_series`: owner/context, title, timezone, recurrence, defaults.
- `work_hub_meetings`: occurrence, scheduled interval, lifecycle, channel/thread, agenda note, provider session reference, recording/transcription policy.
- `work_hub_meeting_participants`: user, role (`host`, `co_host`, `presenter`, `attendee`), invitation and RSVP states.
- `work_hub_meeting_attendance`: join/leave spans, device class, provider participant reference.
- `work_hub_meeting_consents`: participant, consent policy version, recording/transcription choices and timestamps.
- `work_hub_meeting_artifacts`: artifact kind, file/transcript/note/summary reference, generation state, retention.
- `work_hub_transcript_segments`: meeting, stable segment, timestamps, speaker mapping/confidence, text, revision/provenance.
- `work_hub_meeting_summaries`: source transcript version, summary, decisions, open questions, suggested actions, model/provenance, approval state.

Meeting chat uses the normal Messaging module in a meeting-bound channel/thread. Agenda and collaborative notes use Content notes. Suggested tasks are not tasks until a user confirms creation.

### 8.6 Connectors, search, events, governance

- `work_hub_connector_accounts`, `work_hub_connector_resources`, `work_hub_connector_sync_state`, `work_hub_external_events`.
- `work_hub_search_documents`: entity reference, owner/context, normalized text/metadata, source version, indexed timestamp. Authorization is always checked against source records; this projection cannot grant access.
- `work_hub_domain_events`: event ID, aggregate/version, owner/context, type, payload schema version, actor, timestamp, dispatch state.
- `work_hub_audit_events`: immutable actor/action/target, scope, reason, request correlation, before/after redacted metadata, provider/export references.
- `work_hub_retention_policies`, `work_hub_legal_holds`, `work_hub_export_jobs`.
- `work_hub_idempotency_keys`: actor/organization/key, request hash, result reference, expiry; unique within actor and operation family.

## 9. API design

All routes live below `/api/work-hub`, use the existing session cookie/auth middleware, return stable machine-readable error codes, and are described in OpenAPI for Orval generation. List endpoints use opaque cursor pagination. Mutations accept `Idempotency-Key`; mobile also sends `clientMutationId`. A reused key with a different request hash returns `409 idempotency.key_reused`.

Representative resources:

```text
GET  /home
GET  /channels                     POST /channels
GET  /channels/:id                 PATCH /channels/:id
GET  /channels/:id/messages        POST /channels/:id/messages
PATCH/DELETE /messages/:id
PUT/DELETE /messages/:id/reactions/:emoji
PUT  /channels/:id/read-cursor

POST /uploads                      POST /uploads/:id/complete
GET  /files/:id/download
GET/POST/PATCH /notes...

GET/POST/PATCH /tasks...
GET/POST /checklist-templates...    POST /checklist-runs/:id/items/:itemId/complete
GET/POST /form-templates...         POST /form-instances/:id/submit
POST /acknowledgements/:id/acknowledge
POST /approvals/:id/decisions
GET/POST/PATCH /announcements...

GET/POST/PATCH /shifts...
POST /shifts/:id/claim
POST /shift-swaps                  POST /shift-swaps/:id/decision
GET/PUT /availability
GET  /calendar

GET/POST/PATCH /meetings...
POST /meetings/:id/join-token
POST /meetings/:id/consent
POST /meetings/:id/hand-raise
POST /meetings/:id/recording/start|stop
GET  /meetings/:id/catch-up
GET  /meetings/:id/transcript

GET  /search
GET/POST/DELETE /settings/connectors/microsoft...
GET/PATCH /settings/preferences
POST /exports
GET  /events
```

### 9.1 Event contract

Every event uses:

```json
{
  "id": "opaque-monotonic-or-ulid",
  "type": "work_hub.message.created",
  "schemaVersion": 1,
  "occurredAt": "ISO-8601",
  "owner": { "type": "vendor", "id": 42 },
  "context": { "type": "ticket", "id": 812 },
  "aggregate": { "type": "message", "id": "...", "version": 1 },
  "actorUserId": 7,
  "data": { "minimal": "invalidation metadata only" }
}
```

The `/events` SSE stream is user-scoped after authorization. It sends heartbeats and a hello sequence, accepts `Last-Event-ID`, and emits `work_hub.gap` when replay is not safe; clients then invalidate/refetch. Sensitive bodies, transcript text, file URLs, and tokens are excluded. Provider webhooks never publish directly: they validate, normalize into a transaction, append a domain event, and acknowledge idempotently.

## 10. Messaging, files, and collaborative notes behavior

- Organization channels are explicitly created; ticket/site/crew/gate channels may be provisioned lazily on first authorized use with a unique context key.
- Threaded replies are one level in the main UI but retain reply references for future rendering. Channel timeline ordering uses server timestamps and stable IDs.
- Mentions resolve only among users authorized for the channel. Attempting to mention an unauthorized user fails; it never silently grants access.
- Reactions use a controlled Unicode allowlist initially. Counts are aggregated server-side.
- A channel read cursor marks messages at or before a stable event/message ID as read. Reads synchronize across web/iOS; notification read state is updated by an explicit mapping, not assumed merely because an SSE event arrived.
- Voice notes upload through the standard file flow, then attach to a message. Local recording is preserved until completion is confirmed. Transcription, if enabled, is asynchronous and permission-bound.
- Upload initiation validates context, media type, quota, and expected size. Completion verifies object metadata/checksum and creates the file version. Abandoned objects are cleaned after a grace period.
- Search and preview omit files still pending validation/scanning. Download authorization is checked every time and returns a short-lived response or streams through the API.
- Notes expose presence hints only if cheap to support; correctness relies on revisions, not presence. The release does not promise character-by-character CRDT collaboration.

## 11. Tasks, forms, acknowledgements, and approvals

Tasks can bind to a channel or operational record, have multiple assignees/watchers, due dates, priority, dependencies, checklist linkage, evidence attachments, and completion requirements. State changes append activity and emit events.

Checklist and form templates are organization-owned and versioned. Starting a run pins the template version. Forms use a constrained schema (text, number, date/time, choice, boolean, signature/acknowledgement, attachment) with server validation. Recurring instances are materialized idempotently in the company's timezone and remain usable offline after download.

Acknowledgements record the exact content version, user, timestamp, device/request metadata, and optional comment. Announcements requiring acknowledgement snapshot recipients and report pending/acknowledged/overdue counts without exposing one company's roster to another.

Approvals use explicit request type, requested action/payload hash, ordered or parallel steps, eligible approver policy, expiration, and decision audit. Approval does not execute arbitrary code: a registered action handler re-authorizes and validates the underlying entity at execution time. Existing ticket/accounting approval flows remain authoritative and may be surfaced in Home through adapters rather than duplicated.

## 12. Scheduling and unified operational calendar

The calendar API returns normalized `CalendarItem` projections from authoritative sources:

- ticket schedules and reminders from existing ticket scheduling;
- Work Hub shifts, open shifts, availability constraints, swaps, tasks/due dates, form due dates, announcements, training/certification expirations, and meetings;
- optional Microsoft events from `work_hub_external_events`.

Each item includes `source`, `sourceId`, `authoritativeSystem`, `readOnly`, owner/context, timezone, deep link, and version. Microsoft items are visually labeled `Microsoft 365` and always `readOnly: true`. VNDRLY items never become Microsoft-owned after display in the same calendar.

Conflict evaluation checks overlap, travel/site feasibility where data is available, working-hour/availability rules, active assignments, and required certifications/qualifications. Results are either blocking or warning by organization policy. Overrides require a reason and an authorized actor and are audited. Because certifications can change, the service evaluates at assignment and re-evaluates before shift/ticket start; it does not persist qualification as truth.

Open-shift claim and swap decisions are transactional: lock the shift, re-authorize, re-evaluate capacity/conflicts/qualification, update assignment, append audit/event, then notify. Stale clients receive a conflict with the latest state.

## 13. Audio meeting architecture

### 13.1 User lifecycle

Users create immediate, scheduled, or recurring audio meetings within an authorized context. Invitations support RSVP and reminders. At join, VNDRLY authenticates and authorizes the user, records consent status, then issues a short-lived least-privilege provider token. The meeting UI remains inside VNDRLY on web/iPhone/iPad.

Roles are host, co-host, presenter, and attendee. Baseline controls include join/leave, mute/self-unmute subject to host policy, host mute, active speaker, participant list, meeting text chat, hand raise, RSVP, and attendance. Recording/transcription controls are limited to host/co-host and organization policy.

If recording or transcription starts, every participant sees and hears a clear indicator and must satisfy the configured consent policy before contributing audio. Join/consent/recording transitions are audited. The design requires counsel-approved policy text before rollout; it does not encode jurisdiction-specific legal advice.

Afterward, the catch-up page combines agenda, collaborative notes, attendance, recording metadata/playback, timestamped transcript, AskV summary, decisions, open questions, and proposed action items. Transcript search results deep-link to an authorized playback timestamp. Exports may include recording metadata, transcript, notes, attendance, summary, and action items according to administrator policy.

### 13.2 `MeetingMediaProvider` port

```ts
interface MeetingMediaProvider {
  createRoom(input): Promise<ProviderRoomRef>;
  issueJoinToken(input): Promise<ShortLivedJoinGrant>;
  updateParticipantRole(input): Promise<void>;
  startRecording(input): Promise<ProviderJobRef>;
  stopRecording(input): Promise<void>;
  fetchRecording(input): Promise<ProviderRecordingRef>;
  requestTranscription(input): Promise<ProviderJobRef>;
  deleteProviderArtifacts(input): Promise<void>;
  verifyWebhook(input): Promise<VerifiedProviderEvent>;
  health(): Promise<ProviderHealth>;
}
```

The interface passes VNDRLY opaque meeting/participant IDs and policy flags, not broad database access. The adapter translates provider webhooks into normalized events such as participant joined/left, recording ready, transcript ready, and provider failure. Secrets stay server-side. Join tokens expire within minutes and are scoped to one meeting/user/role.

Provider selection criteria, requiring separate user approval before dependency introduction:

- high-quality low-latency audio on Safari/Chrome and native iOS/iPadOS;
- first-class React Native or standards-based support without forcing another app;
- server-issued scoped tokens, signed/replay-resistant webhooks, role/mute controls, active-speaker events, and regional availability;
- recording and timestamped speaker-attributed transcript export through documented APIs;
- consent/indicator support, configurable storage region/retention/deletion, encryption, DPA/SOC 2 posture, and auditable sub-processors;
- predictable participant/minute, recording, egress, and transcription cost;
- observability, SLA, rate limits, sandbox/testing, data portability, and an exit path that preserves VNDRLY archives;
- no provider ownership of VNDRLY identity, calendar, notes, tasks, search, or long-term archive.

Until an adapter is configured, meeting creation may be feature-flagged off while all non-meeting Work Hub capabilities remain native. For the approved release, the flag cannot be enabled for customers until a provider has been separately selected, integrated, and passed acceptance; the subsystem design itself does not authorize that dependency.

### 13.3 Audio-session coexistence

Web and iOS implement a single audio-focus coordinator with owners `meeting`, `askv`, and `voice_note/ptt`. Joining a meeting pauses AskV listening and blocks voice-note/PTT recording; leaving restores the prior eligible state only after explicit user-visible transition. Incoming calls, headset changes, backgrounding, interruptions, and permission denial yield recoverable meeting state. The provider SDK must not directly own global application navigation or notification state.

## 14. Microsoft 365 connector boundary

### 14.1 Administrative flow

`Microsoft 365 Connect` appears in company administration only. An authorized company admin initiates OAuth with least-privilege delegated or application permissions appropriate to the selected approach, completes tenant consent, sees only eligible calendars, selects specific Outlook/shared/company calendars, and chooses a sync window. Connection, resource selection, errors, last sync, and disconnect are visible and audited.

Tokens are encrypted at rest with server-managed keys, never returned to clients or logs, and revoked/deleted on disconnect. The connector is tenant-bound and organization-bound; a token from one organization cannot service another.

### 14.2 `CalendarConnector` port

```ts
interface CalendarConnector {
  beginAuthorization(input): Promise<AuthorizationRedirect>;
  completeAuthorization(input): Promise<ConnectorAccount>;
  listResources(account): Promise<ExternalCalendar[]>;
  syncWindow(input): Promise<ExternalEventPage>;
  refreshAuthorization(account): Promise<ConnectorAccount>;
  revoke(account): Promise<void>;
  health(account): Promise<ConnectorHealth>;
}
```

The sync worker stores a normalized, read-only projection containing external event ID/version, selected calendar, title, start/end/timezone, availability, location, limited attendee metadata if authorized, source URL, sensitivity/redaction state, and last-seen timestamp. It does not create native shifts or meetings. Deleted upstream events are tombstoned in the projection. Delta tokens/cursors are per selected calendar, and full resync is bounded.

Private/sensitive events default to `Busy` unless an administrator has explicitly authorized and policy permits more detail. Microsoft text never bypasses output encoding or search authorization. A connector failure shows stale/last-synced state and never blocks native calendar operations.

The connector framework anticipates future task/file/calendar adapters by separating authorization, resource selection, sync cursors, normalized projections, and action capabilities. All future write capabilities require a new reviewed port method, explicit company enablement, per-action authorization, idempotency, and audit; they are not implicitly authorized by calendar read consent.

## 15. Notification integration and discipline

New Work Hub domain events map to the existing notification pipeline rather than creating a second inbox. Categories add `work_hub`, `meetings`, and `scheduling` while retaining current categories for adapted ticket events. Preferences support in-app, push, immediate email when available, digest, and mute/override by category/channel.

Delivery classes:

- **Urgent:** imminent uncovered shift, meeting host cancellation close to start, explicit urgent announcement, safety/compliance-linked required action. Urgent can bypass digest but respects platform safety policy and permitted quiet-hour exceptions.
- **Action required:** assignment, approval, acknowledgement, RSVP, form/task due, swap decision. Immediate in-app/push by default; email policy may be immediate.
- **Conversational:** direct mention or reply. Mention is immediate; ordinary replies may group.
- **Informational:** reactions, non-required announcements, routine changes. Digest/group by default.

Dedupe keys include event type, recipient, aggregate/version, and occurrence. Fan-out snapshots recipients after authorization. Deep links carry opaque resource IDs and navigate to Home, channel/thread, task/form/approval, schedule/shift, announcement, meeting lobby/catch-up, or transcript timestamp. Both clients mark the notification read through the same API when the target successfully opens; an inaccessible/revoked target shows a safe unavailable state and does not leak its title.

## 16. Offline, retry, and conflict behavior

Web provides local drafts and retry for interrupted uploads. iOS provides an encrypted per-user outbox and bounded offline cache for recently authorized channels, Home cards, assigned tasks/forms, schedules, meeting metadata, drafts, and pending attachments. Logout, membership switch, remote access revocation signal, or cache expiry clears inaccessible cached content.

Queueable operations include message send, reaction, read cursor, task/checklist/form progress, acknowledgement, availability update, RSVP, and attachment upload. Approval decisions, shift claims/swaps, meeting host controls, recording consent/start, connector administration, and exports require an online re-authorization because stale execution is unsafe.

Each queued mutation records active membership ID, context, client ID, idempotency key, entity base version, dependency IDs, attempt count, and attachment state. Processing is ordered per aggregate but parallel across independent aggregates. Retry uses exponential backoff with jitter for network/5xx/429 responses and honors `Retry-After`. Validation/403/404/409 errors stop automatic retry and produce an actionable item.

Temporary client IDs are reconciled to server IDs. The API guarantees at-most-one logical effect for a valid idempotency key. Last-write-wins is limited to low-risk personal preferences/read cursors. Versioned shared records return explicit conflicts. Uploads use resumable/multipart support if the existing storage path supports it; otherwise the client safely restarts by checksum without duplicating the logical file.

SSE is an acceleration layer. Reconnect with a gap always refetches affected authoritative queries. Push never carries authoritative content beyond the minimum preview allowed by preferences.

## 17. Search and AskV

Universal operational search covers authorized channels/messages, files and extracted metadata, notes, tasks/checklists/forms, announcements, shifts, meetings, transcript segments, and existing tickets/sites/crews/gates. Filters include company, context, entity type, date, author/assignee, status, and source. Search results contain a source deep link and highlighted text only after source authorization.

Indexing occurs from durable domain events and records source version. Deletes, grant changes, membership changes, and retention actions trigger removal/re-evaluation. Query execution first derives accessible scopes, applies them in SQL, then authorizes result hydration. No client-side filtering of a cross-tenant result set is acceptable. Highly sensitive transcript/recording content can be excluded by organization policy.

AskV additions:

- summarize unread authorized channels, a thread, announcement responses, schedules, or a meeting;
- answer questions with source links to exact messages, notes, tasks, or transcript timestamps;
- suggest action items, owners, due dates, meeting decisions, and open questions;
- propose task/form/announcement/schedule updates but route every write through the existing confirmation UI and action audit;
- re-authorize sources at tool execution and again at confirmed write;
- omit or state inaccessible sources rather than infer hidden content.

Generated summaries store source IDs/versions, generation timestamp, model/prompt policy identifier, and status. When sources change, the UI marks the summary stale. Meeting summary facts are suggestions until a human confirms decisions/action items.

## 18. Web experience

The left navigation adds `Work Hub` for authenticated users with any eligible membership. The Work Hub shell contains:

- **Home:** prioritized `Today`, `Needs you`, `Mentions`, and `Upcoming` cards with filters and deep links.
- **Channels:** organization and contextual channel list, unread badges, favorites, search, thread view, composer, files/notes/tasks tabs, and context header linking back to the ticket/site/crew/gate.
- **Calendar:** day/week/month/list views combining native sources and visibly labeled Microsoft projections; scheduling actions remain contextual.
- **Meetings:** lobby/live audio room and later catch-up/archive.
- **Search:** global results with scope/type/date filters and AskV entry.
- **Admin settings:** templates, notification defaults, retention/export, connector health, meeting policies, and organization-level audit access.

Responsive layouts keep the primary action and context visible. Keyboard navigation, focus management, captions/transcripts after availability, semantic live-region updates, sufficient contrast, and screen-reader labels are acceptance requirements. Audio controls show device, connection, recording/consent, and interruption state without relying on color alone.

## 19. iOS/iPadOS experience

Work Hub is a native-feeling Expo route reachable from authenticated navigation and every relevant push deep link. Phone uses Home-first navigation with channel/calendar/meeting/search destinations; iPad uses a split view when space permits. Lists are virtualized and cursor-paginated.

The composer supports text, mention selection, camera/file attachments, and hold/tap voice-note recording with upload state. Drafts and outbox state survive process restarts. Users can see `Waiting to send`, `Uploading`, `Needs attention`, and `Sent` without duplicate optimistic entries.

The live meeting view prioritizes mute, leave, active speaker, participant list, hand raise, and chat. It handles microphone permission, route changes, Bluetooth/headsets, interruptions, screen lock/background policy, and reconnection. VNDRLY must document whether background audio is enabled and request only required entitlements during the separately approved provider implementation.

Mobile caches are scoped to the signed-in user plus active membership. Switching from vendor to partner context cannot show the previous context's channel names or previews.

## 20. Migrations and deployment safety

Implementation uses additive, guarded migrations only:

1. Create new Work Hub tables, checks, indexes, sequences, and restricted grants with `IF NOT EXISTS`-safe deployment scripts where the repository's production path requires it.
2. Add nullable notification preference/source fields with defaults that preserve existing behavior.
3. Provision new private storage prefixes/bucket policies only if required, without altering existing objects.
4. Register every migration in the API deployment workflow before server restart and add workflow contract tests.
5. Deploy code able to tolerate absent/empty new records before enabling flags.

There is no destructive reset, drop, truncate, delete-all, restore-over-live, or `drizzle push`. No existing comments, schedules, notifications, credentials, or storage objects are rewritten. Backfills, if needed for search projections, are resumable, scoped, rate-limited, read existing rows, and insert/upsert only derived Work Hub projection data. Rollback disables feature flags and workers while retaining additive schema/data for later safe cleanup by a separately approved migration.

## 21. Observability and operations

Every request and async job carries a correlation ID, actor user, active membership, owner/context (hashed or ID-safe in metrics), operation, outcome, duration, and error code. Logs must never contain message bodies, transcript text, file contents, OAuth tokens, join tokens, or raw provider webhook payloads.

Key metrics and alerts:

- API latency/error/403/409/429 rate by Work Hub operation;
- outbox retry age, idempotency replay, upload completion/failure/orphan count;
- SSE connections, reconnects, sequence gaps, publish/consume lag;
- notification creation-to-delivery latency, dedupe, push failure, digest backlog;
- recurrence and reminder job lag, schedule conflict evaluation failures;
- search indexing lag, stale documents, authorization-denied hydration;
- Microsoft sync age/error/throttle/token-refresh/revocation state per connection;
- meeting join success/time, reconnect rate, audio quality indicators available from provider, webhook lag, recording/transcription job age/failure;
- retention/export queues, deletion/provider-cleanup failures, legal-hold skips;
- tenant-isolation canaries and unexpected zero-scope or cross-owner query detections.

Administrative health views expose safe status and last-success timestamps. Runbooks cover provider outage, Microsoft throttling/consent revocation, stuck uploads, SSE gaps, notification backlog, search lag, recording/transcript failure, and access-revocation incidents.

## 22. Testing strategy

### 22.1 Unit and contract tests

- Authorization decision tables for every role, context, grant lifecycle, membership switch, gate-company historical rule, and platform-admin audit requirement.
- Scope-first repository queries and negative cross-tenant fixtures using colliding IDs/names.
- State machines for tasks, approvals, announcements, shifts/swaps, meetings, consent, retention, and exports.
- Recurrence/timezone/DST, conflict/qualification, audience snapshot, idempotency, optimistic-version, and retry classification tests.
- Event schema/version/dedupe/gap tests; notification routing, preference, urgency, digest, and deep-link parity tests.
- Adapter conformance suites using fake Microsoft and media providers, including invalid signatures, replays, reordering, duplication, deletion, throttle, and outage.
- Search indexing and source re-authorization tests; AskV citation and confirmation tests.

### 22.2 API integration tests

Use the isolated test database. Cover create/list/detail/mutation/export/download/SSE for each domain, database constraints, concurrent claims/decisions, revoked access, short-lived tokens, signed webhooks, upload completion, and retention/legal-hold behavior. Assert denied requests reveal neither existence nor metadata where appropriate.

### 22.3 Web and iOS tests

- Home prioritization, unread synchronization, channel/thread behavior, attachment/voice-note lifecycle, note conflicts, task/form/ack/approval flows.
- Calendar source labels and read-only Microsoft behavior; shifts, swaps, conflicts, and stale-state recovery.
- Meeting lobby/live/catch-up, roles, hand raise/chat, consent/recording indicators, reconnect, device interruption, and transcript timestamp navigation.
- Push/browser notification deep links and mark-read parity.
- Offline queue restart, duplicate suppression, membership switch/cache purge, upload retry, and permanent-error recovery.
- Accessibility, localization parity (English/Spanish), phone/iPad responsive layouts, and dark/light/organization branding.

### 22.4 End-to-end and release validation

Run the mandatory `lint-i18n`, `typecheck`, `test-web`, `test-api`, full `test`, and relevant native build checks. Add multi-actor scenarios spanning vendor admin, partner admin, field employee, gatekeeper, and gate-company admin. Validate one unchanged release tree across web, API/Supabase migrations/storage, iOS OTA, and a single TestFlight build. No phase is accepted solely on mocked provider behavior once customer meeting flags are enabled.

## 23. Internal delivery phases and one-release rollout

These phases reduce integration risk but accumulate behind flags. They do not create five releases.

1. **Foundation:** AccessContext, owner/context schema, event/outbox/idempotency, channel shell, Home projection, feature flags, audit/retention skeleton.
2. **Collaboration:** messaging, legacy ticket/Hotlist adapter, files, notes, reactions/read state, voice notes, notifications, offline outbox, search indexing.
3. **Work coordination:** tasks, checklists, forms, announcements, acknowledgements, approvals, schedules/availability/open shifts/swaps/calendar and conflict evaluation.
4. **Meetings and intelligence:** meeting domain/UI, selected provider adapter, recording/transcription/consent/archive, catch-up, AskV summaries/actions, transcript search.
5. **Connector and hardening:** Microsoft read-only calendar adapter, admin policies/exports, scale/security/accessibility/localization, full cross-platform regression.

Feature flags are server-evaluated by environment and allowlisted organization: `work_hub_core`, `work_hub_coordination`, `work_hub_meetings`, `work_hub_microsoft_calendar`, and `work_hub_askv`. Hidden flags must also reject APIs. Internal and pilot tenants use production-shaped data isolation tests. General enablement occurs only when all approved release capabilities—including meetings and the selected provider integration—pass acceptance in the same release candidate.

The final ship is one commit set advanced to `main`, one web/API/Supabase release, one iOS OTA group where compatible, and one integrated TestFlight binary/build. A partial flag rollback may disable a malfunctioning connector/provider without removing native Work Hub, but the initial release is not declared complete until the integrated web and TestFlight acceptance gates pass.

## 24. Retention, versioning, export, and audit

Organization administrators configure policy within platform minimum/maximum constraints by content class: messages, files, voice notes, notes, tasks/forms, announcements, meeting chat, recordings, transcripts, and summaries. The effective policy is snapshotted on governed records. Legal holds suspend deletion and provider cleanup.

Retention is two-step: mark expired/tombstoned, then purge binary/provider artifacts and redact or remove permitted content after a recovery grace period. Metadata required for audit may be retained separately with content hashes and no body. Failures retry and alert. Cross-org content follows the owning organization's policy; exports identify ownership and shared context.

Version history applies to edited messages, notes, files, templates, forms, announcements, meeting agendas/summaries, and policy changes. Ordinary users see appropriate revision history; sensitive admin audit access is separately authorized.

Exports are asynchronous, immutable snapshots with requester, scope, policy, source versions, file manifest/checksums, creation/expiry, download audit, and short-lived access. Supported meeting export components are recording metadata/link or permitted package, transcript, notes, attendance, summary, and confirmed/unconfirmed action items. Export generation re-authorizes at start and download.

Audit events cover grants, sensitive reads, exports/downloads, retention/legal holds, connector consent/resource changes, meeting role/recording/consent events, approval decisions, schedule overrides, AskV proposals/confirmations, and platform support access.

## 25. Adjacent Gate/AskV visual checklist (outside Work Hub architecture)

The following previously discussed refinements remain a separate adjacent workstream. They must not reuse Work Hub domain tables as a shortcut or expand this subsystem's scope:

- AskV listening waveform and processing dots.
- Gate branded quick-action and duration buttons.
- Selected-location typography and information consolidation.
- Fixed-height `On Site Now` card with current occupants, recent activity, and full History.
- MidCon vendor-admin gate-log access.

They may ship in the same eventual release train if independently approved and tested, but are not Work Hub acceptance criteria or implementation phases.

## 26. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Cross-company leakage through lists, search, SSE, notifications, files, exports, or provider callbacks | Central AccessContext; owner-first indexes/queries; source re-authorization; minimal events/push; adversarial tenant tests; signed webhook mapping; audit canaries. |
| Scope is too broad for one coordinated release | Internal phased construction behind flags, stable module ports, end-to-end vertical slices, one release-candidate integration window, explicit acceptance gates. |
| Notification overload | Delivery classes, per-category/channel preferences, grouping/digest, quiet hours, dedupe, targeted audiences, measured delivery volume. |
| Offline duplicates or stale destructive decisions | Idempotency, aggregate versions, safe-operation allowlist, online-only sensitive actions, explicit conflict UI. |
| Audio provider lock-in/outage | Narrow port, VNDRLY-owned archive/identity/context, exportability criteria, provider health/degraded UI, no dependency selection in this design. |
| Recording/transcription privacy and legal exposure | Clear consent and indicators, organization policy, restricted access, retention/legal hold, audit, counsel-approved language before enablement. |
| Microsoft becomes an accidental source of truth | Read-only normalized projections, prominent source labels, no native mutation from sync, independent native operation during outages. |
| Search/AskV exposes stale or revoked content | Source versioning, grant-change invalidation, authorization before hydration/tool use, citations, stale markers, confirmation-gated writes. |
| Monolith becomes tangled | Subdomain services/repositories, shared contracts, registered domain-event consumers, adapter conformance tests, no cross-module table access outside projections. |
| Mobile cache survives context revocation | Encrypted per-user/membership cache, purge on switch/logout/revocation, bounded TTL, server authorization on every mutation/open. |
| Migration/release failure affects production data | Additive guarded migrations, no destructive operations/backfills, disabled flags by default, deployment contract tests, rollback by flags. |

## 27. Acceptance criteria

### Architecture and isolation

- Work Hub is visible as an authorized navigation destination on web and iOS and uses the same authenticated membership/context model as VNDRLY.
- Every aggregate has one owner organization and validated operational context; every API, event, search result, file access, export, notification, and deep link is server-authorized.
- Automated adversarial tests prove isolation among at least two vendors, two partners, and a gate company with overlapping site/ticket relationships.
- Gate-company administrators retain their organization's permitted historical gate collaboration while losing unauthorized new partner content after grant expiry.

### Collaboration and work coordination

- Authorized users can use contextual channels, threads, mentions, reactions, synchronized unread state, attachments, voice notes, search, and versioned notes on web/iOS.
- Existing ticket and Hotlist comments appear without duplicating or rewriting their source data.
- Tasks, reusable/versioned checklists, recurring forms, acknowledgements, approvals, and targeted required-ack announcements work end to end with audit and notifications.
- Home accurately prioritizes the signed-in user's schedules, tasks, mentions, approvals, announcements, training/expirations, and meetings.

### Scheduling and notifications

- Calendar combines authoritative native records and explicitly labeled read-only Microsoft projections without copying external events into native schedules.
- Shifts, availability, open shifts, claims, swaps, and coverage enforce current conflict and qualification policy transactionally and audit overrides.
- All new event types reach the existing inbox and appropriate push/browser/email/digest seams with synchronized read state, preferences, dedupe, urgency discipline, and working web/iOS deep links.

### Meetings

- Authenticated authorized users join immediate, scheduled, and recurring audio-only meetings inside VNDRLY web/iPhone/iPad without opening another meeting app.
- Host/co-host/presenter/attendee roles, mute, active speaker, participant list, chat, hand raise, RSVP, reminders, and attendance operate correctly.
- Recording and transcription cannot start without configured policy and clear participant consent/indicators; access, download, retention, and deletion are administrator-controlled and audited.
- Catch-up provides agenda, notes, attendance, recording metadata/playback, searchable timestamped transcript, AskV summary, decisions, open questions, and suggested tasks; writes require confirmation.
- Provider outage/reconnect and audio-focus interaction with AskV/voice-note/PTT have tested recoverable states.

### Offline, governance, and operations

- Supported iOS mutations survive restart/network loss, retry idempotently, expose status, and never cross active memberships; sensitive stale actions require online confirmation.
- Retention, legal hold, versioning, export, and immutable audit behavior is implemented and tested for every content class, including provider artifacts.
- Observability reports latency, failures, backlog, sync/index freshness, delivery, provider health, and isolation signals without logging sensitive content.

### Release

- Required repository validation gates, provider conformance/live integration tests, multi-actor end-to-end scenarios, accessibility/localization checks, and production-shaped smoke tests pass on the exact release tree.
- Work Hub core, coordination, meetings, Microsoft read-only sync, and AskV integration are delivered as one integrated web/iOS release with one TestFlight build; internal flags/phases are not represented as separately completed releases.
- No destructive database operation, credential rotation, unapproved external dependency, two-way Microsoft write, or autonomous AskV write is introduced.

## 28. Decisions fixed by this design

- Product/navigation name: **Work Hub**.
- Architecture: modular domain within the existing API/DB deployment, not a new service.
- One integrated release; implementation phases and feature flags are internal controls only.
- VNDRLY is authoritative; Microsoft 365 is optional, labeled, and read-only.
- Existing ticket/Hotlist comments are adapted, not migrated or duplicated in this release.
- One central authorization policy governs Work Hub across vendor, partner, field, and gate-company contexts.
- Meetings are native VNDRLY experiences with an unselected provider behind an adapter.
- Search and AskV re-authorize sources; AskV writes always require human confirmation.
- Mobile offline support uses a membership-scoped idempotent outbox, with sensitive operations online-only.
- Schema changes are additive and guarded; rollback is feature-disablement rather than destructive reversal.

## 29. Implementation-plan handoff

After the user reviews and approves this written design, the next step is the `writing-plans` phase. That plan should decompose the internal phases into reviewable vertical slices while preserving the single integrated release contract. It must identify exact files, migrations, tests, provider-decision gate, and release validation. No implementation work is authorized by this document alone.
