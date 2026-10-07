# Public Interactive VNDRLY Demo Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let anonymous visitors evaluate Vendor and Partner workflows with complete fictional records and isolated temporary changes.

**Architecture:** A permanent versioned fixture creates a fresh visitor workspace in a dedicated demo environment. Authentication maps visitors to server-owned workspace identities; normal authorization stays in force. External providers are replaced with a simulated outbox, and expiry revokes visitor access independently of closing a browser tab.

**Tech Stack:** Existing TypeScript, Express, React, Drizzle/Postgres, Zod, Vitest and Playwright; no new dependencies.

**Spec:** docs/public-interactive-demo-design.md (approved by user).

## Global Constraints

- Never reset or seed over production, canonical demo accounts, or customer records.
- One fictional Vendor and Partner per visitor workspace; no shared mutable visitor account.
- Dates are relative to session start.
- No real delivery, financial transfer, accounting synchronization, camera feed or GPS claim.
- Existing role/site permissions and audit protections remain effective.
- Navigation remains available after AI allowance is exhausted.

## Review Focus

- Concurrent sessions must not share records, files or cached Ask V conversations.
- Background workers must neither contact external recipients nor invalidate a complete fictional relationship.
- Role switching cannot grant platform administration or cross-session access.
- Expired sessions must lose access even if the browser never sends an unload event.
- Partial fixture creation must never expose a half-configured workspace.

## Task 1: Fictional baseline and fixture validation

Files: create artifacts/api-server/src/lib/public-demo/fixture.ts and fixture.test.ts.

Interface: createPublicDemoFixture(start: Date) returns a serializable versioned, relational fixture; validatePublicDemoFixture(fixture) rejects broken links, missing permissions and incoherent ticket states.

- [ ] Generate fictional organizations, service catalogue, qualified people, approved relationship, sites and explicit Gate contractor assignments.
- [ ] Add tickets covering both status axes, schedules, meetings, tasks, channels, inventory custody, certifications and financial examples.
- [ ] Test relative dates, complete references, required roles and per-call independent mutation.
- [ ] Review fixture for accidental real organizations, personal information and misleading simulated features.

## Task 2: Dedicated demo runtime and session authority

Files: create public-demo/runtime.ts, sessions.ts, sessions.test.ts and routes/publicDemo.ts; integrate the public route allowlist and route registration.

Interface: provisionWorkspace(fixture) atomically returns an isolated workspace handle and identities; issueSession(handle, persona) returns an expiring server-owned session. Persistence adapters must be chosen after verifying existing query isolation, not by adding a client-provided tenant id.

- [ ] Verify a dedicated database/runtime target distinct from production before any fixture insert.
- [ ] Implement atomic provisioning, rate limits, signed session binding, idle/absolute expiry, resume, Start over and End demo.
- [ ] Apply server-side workspace authorization to all routes, attachments, Ask V and background tasks.
- [ ] Test simultaneous visitors, foreign identifiers, revoked tokens, spoofed role changes and failed provisioning.

## Task 3: External-effect simulation

Files: create public-demo/effects.ts and effects.test.ts; integrate existing SMS/email/call/payment/accounting boundaries and worker dispatch.

- [ ] Save simulated deliveries and payment results only inside the visitor workspace.
- [ ] Reject use of production credentials and provider connections from the demo runtime.
- [ ] Test that a fake meeting, ticket, message and approval save actual demo records while provider clients are never invoked.
- [ ] Bound AI, upload and storage use without disabling ordinary navigation.

## Task 4: Public entry and in-app controls

Files: create public-demo entry/session components and tests; modify marketing-home.tsx and app routing, auth and locale files.

- [ ] Add Demo as Vendor and Demo as Partner alongside Request a guided demo.
- [ ] Auto-enter the selected fictional administrator with no password handling by the visitor.
- [ ] Show persistent Demo labeling, guided optional tasks, approved role switching, Start over and End demo.
- [ ] Keep real-user sessions separate from demo sessions; do not sign a customer out to launch the demo.

## Task 5: End-to-end launch

- [ ] Validate fixture and isolated runtime with two concurrent browsers.
- [ ] Complete ticket, Gate check-in/out, meeting and inventory workflows through Ask V and read back saved results.
- [ ] Verify session expiry/reset, upload isolation, provider traps and AI limits.
- [ ] Run mandatory repository gates, deploy the dedicated demo runtime, then enable public entry.
- [ ] Verify the actual public page and workflow before calling it launched.
