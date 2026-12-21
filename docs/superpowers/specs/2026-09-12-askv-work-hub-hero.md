# Ask V Work Hub Hero Specification

## Outcome

Ask V must be able to read, explain, prepare, and perform every valid Work Hub operation available to the signed-in user. Organization administrators receive every toolbox capability within their active company organization. Other users receive only capabilities authorized by their organization membership, resource participation, and record ownership.

## Authorization invariants

- Tool visibility is an optimization, never authorization. Every execution reuses the canonical Work Hub server policy.
- Organization administrators can use every organization-level tool for their active company.
- Private chats and private meeting threads remain participant-scoped. Administrative compliance access, if ever added, must be a separate audited workflow.
- Cross-company resources require explicit membership or invitation.
- File audience and meeting consent remain enforced.
- Legal holds, platform retention minimums, and non-destructive database rules cannot be bypassed.
- Every mutation has an operation id, is idempotent, is audited, and reauthorizes immediately before execution.
- High-impact actions require an exact preview and explicit confirmation.

## Toolbox families

1. Command center and search: briefings, unread/overdue/required actions, authorized cross-module search, timelines, workload, and exception summaries.
2. People, crews, channels, and chats: discovery, creation, updates, membership, invitations, preferences, and access explanations.
3. Messages and notes: read, search, summarize, draft, send, edit, delete, react, mark read, and extract decisions/actions.
4. Tasks, forms, checklists, approvals, announcements, and shifts: full lifecycle operations within capability scope.
5. Calendar and scheduling: availability, events, meeting types, booking, rescheduling, and conflict detection.
6. Calls and voicemail: presence, call history, start/respond/end, voicemail playback/transcription/summary/deletion, and callback work.
7. Meetings and replay: agenda, participant/consent state, join/leave/end, audio state, questions, catch-up, transcript/replay search, files, assignments, and follow-ups.
8. Files and notes: search, metadata, upload/finalize, download, versions, favorite, recycle/restore, audience/share/revoke, and attachment.
9. Finance: summaries, drafts, email preparation, approval actions, and authorized reports.
10. Administration and governance: audit, imports/exports, metrics, retention, legal holds, and organization configuration.

## Tool delivery

- Replace the broad generic payload surface with narrow typed tools grouped into dynamic Work Hub packs.
- Preserve the legacy generic tools temporarily for compatibility, but do not advertise them when a typed tool exists.
- Select the pack from the current `/work-hub/:module` path and allow `select_tool_pack` to switch packs conversationally.
- Expose a compact core plus the relevant family rather than the entire catalog on every voice turn.
- Return verified action receipts and exact deep links after successful operations.
- Multi-step workflows execute authorized primitives sequentially, preserve partial progress, and never claim an unconfirmed step completed.

## Voice and demo-readiness contract

- Ask V voice stays open for a multi-turn session until the user turns it off, the connection ends, or an explicit safety/session boundary applies.
- Voice context selects the correct Work Hub pack on web and iOS.
- Background speech, fragments, and unrelated media never approve pending actions.
- Confirmation is bound to one exact pending action and cannot cross organization, page, session, or capture boundaries.
- Microphone ownership is exclusive between Ask V, Gate voice, meeting audio, transcription, and recording.
- Mute, unmute, stop, reconnect, device change, and page navigation do not leak stale audio frames.
- Meeting join/leave, participant consent, recording, live transcription, replay, voice notes, and voicemail fail safely and recover visibly.
- Provider capacity, network loss, duplicate frames, late callbacks, and permission denial have deterministic user-facing outcomes.
- Web and iOS expose equivalent tool permissions and confirmation behavior.
- Demo readiness requires focused voice suites, full web/mobile/API gates, browser workflows, and the available native/cloud compile evidence.

## Confirmation tiers

- Tier 0: read, search, summarize, navigate, draft, and access explanations.
- Tier 1: reversible personal state such as mark read, favorite, availability, acknowledgement, or replay progress; execute on an explicit command and return undo where supported.
- Tier 2: messages, invitations, assignments, scheduling, uploads, audience changes, calls, announcements, and shared notes; show exact preview and confirm.
- Tier 3: deletion, member removal, finance decisions, import apply, exports containing sensitive data, retention, legal holds, and company-wide publication; strong exact-impact confirmation.

## Acceptance

- No advertised tool can route to an unsupported action.
- No Work Hub API operation intended for conversational use is left only behind the legacy mega-tool.
- Organization-admin positive coverage exists for every family within its company.
- Cross-organization, nonparticipant-private-resource, stale-membership, malformed-input, duplicate-operation, and confirmation-bypass tests fail closed.
- Voice and meeting regression suites have zero failures, followed by all repository release gates.

