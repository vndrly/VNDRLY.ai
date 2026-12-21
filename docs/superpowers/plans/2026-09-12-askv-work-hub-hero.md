# Ask V Work Hub Hero Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Ask V a complete, typed, company-scoped Work Hub toolbox and prove every Ask V, meeting, transcription, voicemail, and shared microphone path is demo-ready.

**Architecture:** Add a dedicated Work Hub workflow router that advertises small page-aware tool packs and resolves typed tools into existing Work Hub APIs. The APIs remain the authorization boundary; tool metadata controls availability, confirmation, audit, and client behavior but never grants access. Voice hardening uses the existing single-owner audio/session abstractions and adds integration contracts across web, iOS, meeting, Gate, voicemail, and realtime Ask V.

**Tech Stack:** TypeScript 5.9, Express 5, React 19, Expo, Vitest, Playwright, PostgreSQL/Drizzle, Zod, Anthropic tool use, OpenAI realtime voice, WebRTC, AssemblyAI transcription.

**Spec:** `docs/superpowers/specs/2026-09-12-askv-work-hub-hero.md`

## Global Constraints

- No new external dependency or architectural replacement without explicit user approval.
- Organization admins receive all toolbox capabilities only within their company organization.
- Private collaboration remains participant-scoped; legal holds and retention minimums remain authoritative.
- No destructive database action, force push, history rewrite, credential rotation, or live-data reset.
- New behavior follows strict red-green-refactor TDD with focused tests before broader gates.
- Full ship means all seven release tracks, including TestFlight submission.

---

### Task 1: Typed Work Hub catalog and dynamic packs

**Files:**
- Create: `artifacts/api-server/src/assistant/work-hub-tools.ts`
- Modify: `artifacts/api-server/src/assistant/tools.ts`
- Modify: `artifacts/api-server/src/assistant/tool-registry.ts`
- Modify: `artifacts/api-server/src/assistant/tool-packs.ts`
- Test: `artifacts/api-server/src/assistant/work-hub-toolbox.test.ts`
- Test: `artifacts/api-server/src/assistant/tool-packs.test.ts`

**Interfaces:**
- Produces: `WORK_HUB_TOOLS`, `WORK_HUB_TOOL_NAMES`, `WorkHubToolFamily`, and `workHubToolFamilyForPath(path)`.
- Consumes: existing `AskVToolDefinition`, role normalization, and `select_tool_pack` behavior.

- [ ] Write failing behavioral tests proving each `/work-hub/:module` path receives core tools plus its family, organization admins receive every family, and ordinary roles do not receive administrative families.
- [ ] Run the focused tests and confirm failure because no Work Hub workflow families exist.
- [ ] Define narrow schemas for command center, collaboration, tasks/forms, scheduling, calls, meetings, files, finance, and governance tools.
- [ ] Add family-aware tool selection and explicit pack switching while retaining legacy tool compatibility without advertising duplicate tools.
- [ ] Run focused tests and confirm all catalog/pack cases pass.
- [ ] Commit the independently testable toolbox catalog slice.

### Task 2: Typed request resolver and execution boundary

**Files:**
- Create: `artifacts/api-server/src/assistant/work-hub-tool-runtime.ts`
- Modify: `artifacts/api-server/src/routes/assistant.ts`
- Modify: `artifacts/api-server/src/routes/assistantRealtime.ts`
- Test: `artifacts/api-server/src/assistant/work-hub-tool-runtime.test.ts`
- Test: `artifacts/api-server/src/routes/assistantRealtime.test.ts`

**Interfaces:**
- Consumes: `WORK_HUB_TOOL_NAMES` and the existing authenticated internal API caller.
- Produces: `resolveWorkHubToolRequest(name, input)` returning `{ method, path, body, confirmationTier }` or a typed refusal.

- [ ] Write failing table-driven tests with hand-derived method/path/body expectations for every typed tool and malformed/missing-target cases.
- [ ] Run focused tests and confirm failure because the resolver does not exist.
- [ ] Implement deterministic mappings to the existing Work Hub endpoints, preserving operation ids, expected versions, owner/context envelopes, and endpoint authorization.
- [ ] Route regular and realtime Ask V through the same resolver and action-confirmation machinery.
- [ ] Run focused tests and confirm every advertised tool resolves and every unknown or malformed tool fails closed.
- [ ] Commit the typed execution boundary slice.

### Task 3: Company-admin completeness and resource privacy

**Files:**
- Modify: `artifacts/api-server/src/work-hub/context-access.ts` only if a missing organization-admin capability is demonstrated.
- Modify: `artifacts/api-server/src/assistant/tool-registry.ts`
- Test: `artifacts/api-server/src/assistant/work-hub-admin-capabilities.test.ts`
- Test: `artifacts/api-server/src/work-hub/context-access.test.ts`
- Test: `artifacts/api-server/src/work-hub/collaboration-access.test.ts`

**Interfaces:**
- Consumes: canonical `createWorkHubAccess` and resource policies.
- Produces: a test matrix mapping every toolbox family to required capabilities and visibility rules.

- [ ] Write failing matrix tests proving an organization admin can invoke every company-scoped family and non-admins receive only authorized tools.
- [ ] Add negative tests for foreign organizations, private-chat nonparticipants, revoked membership, cross-company invitations, file audience, and meeting participation.
- [ ] Run tests and confirm the exact missing capability or metadata failures.
- [ ] Apply only the minimal capability/metadata corrections; never grant permissions in a model prompt.
- [ ] Run the complete access and collaboration policy suites.
- [ ] Commit the permission completeness slice.

### Task 4: Confirmation tiers, action receipts, and composed workflows

**Files:**
- Create: `artifacts/api-server/src/assistant/work-hub-action-plan.ts`
- Modify: `artifacts/api-server/src/assistant/confirmation.ts`
- Modify: `artifacts/api-server/src/assistant/tool-result.ts`
- Test: `artifacts/api-server/src/assistant/work-hub-action-plan.test.ts`
- Test: `artifacts/api-server/src/assistant/askv-pending-confirmation-typed.test.ts`
- Test: `artifacts/api-server/src/assistant/askv-idempotency.test.ts`

**Interfaces:**
- Produces: `prepareWorkHubActionPlan`, confirmation-tier metadata, per-step receipts, and partial-progress results.
- Consumes: typed tools, operation-id persistence, expected versions, and audit metadata.

- [ ] Write failing tests for immediate reversible actions, Tier 2 previews, Tier 3 impact summaries, confirmation binding, duplicate retries, stale versions, partial success, and exact deep-link receipts.
- [ ] Run tests and confirm current generic confirmation cannot represent the new contracts.
- [ ] Implement sequential authorized primitives with no silent continuation after a failed or unconfirmed step.
- [ ] Run focused confirmation, idempotency, audit, and tool-result suites.
- [ ] Commit the safe workflow-orchestration slice.

### Task 5: Ask V voice context and capture safety

**Files:**
- Modify: `artifacts/api-server/src/assistant/tool-packs.ts`
- Modify: `artifacts/api-server/src/assistant/voice-context.ts`
- Modify: `artifacts/api-server/src/routes/assistantRealtime.ts`
- Modify only as failures require: web/mobile Ask V audio-session modules.
- Test: `artifacts/api-server/src/assistant/voice-context.test.ts`
- Test: `artifacts/api-server/src/routes/assistantRealtime.test.ts`
- Test: web/mobile Ask V voice session, state, natural-language, metrics, and audio-session suites.

**Interfaces:**
- Consumes: Work Hub family routing and existing pending-confirmation state.
- Produces: page-aware realtime tools, capture-epoch isolation, and long-lived multi-turn behavior.

- [ ] Write failing tests for every Work Hub page family, company switch, navigation update, repeated capture, background speech, cross-capture confirmation, stop/restart, and reconnect.
- [ ] Run the focused voice tests and record every real failure before changing production code.
- [ ] Implement minimal context/tool updates and any demonstrated capture/session fixes.
- [ ] Run Ask V voice suites on API, web, and mobile until all pass with no warnings.
- [ ] Commit the Ask V voice slice.

### Task 6: Meeting, transcription, voicemail, Gate, and shared-microphone audit

**Files:**
- Modify only files whose behavior fails a new regression under `artifacts/api-server/src/work-hub`, `artifacts/vndrly/src`, or `artifacts/vndrly-mobile`.
- Test: existing meeting audio, meeting workspace, replay, transcription, voicemail/calls, Gate voice, PCM, native audio, and streaming suites.
- Test: add `artifacts/api-server/src/work-hub/voice-demo-readiness.test.ts` for cross-surface contracts that are not currently covered.

**Interfaces:**
- Consumes: current audio ownership, meeting consent, streaming admission, and transcription services.
- Produces: deterministic capture ownership and recovery across every voice surface.

- [ ] Write failing cross-surface tests for Ask V versus meeting ownership, mute/re-enable epochs, leave/end cleanup, device loss, denied permission, provider capacity, duplicate/late frames, voicemail transcription failure, replay controls, and Gate/meeting transitions.
- [ ] Run focused suites and separate actual product failures from unsupported-host device evidence.
- [ ] Fix each demonstrated defect with the smallest production change and rerun its red-green test.
- [ ] Run all API, web, and mobile voice/meeting suites together to expose shared-state interference.
- [ ] Record native compile/device-only evidence requirements without misreporting Windows-host limits as passing.
- [ ] Commit the cross-surface voice hardening slice.

### Task 7: Evaluations, UI receipts, and browser demo flows

**Files:**
- Modify: `artifacts/api-server/src/assistant/__evals__/tool-use.eval.ts`
- Modify as needed: Work Hub Ask V page and assistant panel components.
- Test: Work Hub Ask V web tests and Playwright Work Hub flows.

**Interfaces:**
- Consumes: typed tools, action plans, receipts, and page-aware voice tools.
- Produces: end-to-end demo workflows and visible verified outcomes.

- [ ] Add failing tool-selection evaluations for representative admin, manager, member, field, cross-company, private-chat, meeting, finance, and governance prompts.
- [ ] Add browser flows for morning briefing, message-to-task, meeting follow-up, file audience, call availability/voicemail, and an administrator multi-step workflow.
- [ ] Implement only UI handling required by failed flows, including exact links, progress, confirmation, partial results, and recovery.
- [ ] Run focused eval and browser suites to green.
- [ ] Commit the demo workflow slice.

### Task 8: Full verification, independent review, and full ship

**Files:**
- Modify only demonstrated defects discovered by gates or review.
- Update: release evidence and relevant user-facing documentation.

**Interfaces:**
- Consumes: exact unchanged release tree.
- Produces: verified web, API, Supabase, OTA, and TestFlight release evidence.

- [ ] Run `pnpm lint:i18n`.
- [ ] Run `pnpm run typecheck`.
- [ ] Run focused voice/meeting aggregate suites.
- [ ] Run `pnpm run test:web`, `pnpm run test:mobile`, and the isolated `pnpm run test:api`.
- [ ] Run the mandatory root `pnpm test`, including Playwright.
- [ ] Review the complete diff for permission bypass, privacy, confirmation, idempotency, and unsupported advertised operations.
- [ ] Correct every confirmed finding with failing-first regression coverage and rerun affected gates.
- [ ] Invoke the finishing-development-branch workflow and advance the approved exact tree through all seven full-ship tracks.
- [ ] Verify public web, API health, migrations/storage if changed, OTA group, TestFlight submission, repository cleanliness, and release evidence before claiming completion.

