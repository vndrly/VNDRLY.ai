# Next Steps and Helperflow Library Implementation Plan

**Goal** — Keep each signed-in user caught up by showing up to five actions they can take now, with a role-aware library available on demand.

**Architecture** — Extend the existing account Next Steps service and panel. Build candidates from saved operational records, merge signals about the same issue, then rank eligible actions. Use the same helperflow definitions for the ranked queue and the searchable library.

**Tech stack** — Existing Express and TypeScript API, React web panel, and Vitest. No new dependencies.

## 1. Connect the signals

- [ ] Extend `artifacts/api-server/src/services/account-next-steps.ts` using existing reads for notifications, dashboard summaries, calendar shifts, tasks, and tickets. Reuse shared reads where practical. Add saved handoff, gate visit, roster, site-access, credential, and onboarding signals where they determine an actual action.
- [ ] For every candidate, carry the company, record, site/gate or shift when relevant, responsible role, reason, deadline or age, action link, and saved completion condition. Apply the same permissions as the destination page and recheck them when acting.
- [ ] Merge signals about the same issue for the same user. Verify that an uncovered shift referenced by calendar, dashboard, and notification produces one action. Track unavailable sources separately from successfully checked sources.
- [ ] Keep in-app evaluation separate from delivery. Verify MidCon's hold stays in effect and surfacing an action sends no email, SMS, or push.

## 2. Rank and render the queue

- [ ] Extend `artifacts/vndrly/src/lib/next-steps-model.ts` and `artifacts/vndrly/src/components/next-steps.tsx` to show at most five eligible actions, each with why it appeared and where to act. Show the remaining count and let the user open the rest of the queue.
- [ ] Rank safety emergencies and work stoppages first, then imminent deadlines and coverage gaps, overdue or blocked work, newly assigned work, and unfinished setup. Use deadline and staleness within those bands. Use configured partner priority only among similarly urgent actions, with a stable final ordering.
- [ ] Allow routine reminders to be snoozed. Bring them back at the chosen time or sooner when the situation worsens or the deadline moves up. Urgent items can displace routine ones.
- [ ] When responsibility passes, give the next authorized person the action and show the prior owner what they are waiting for. Remove completed actions once the saved result confirms completion. Show **You're caught up** only when the relevant checks succeeded and nothing actionable remains. Distinguish loading and unavailable checks.

## 3. Build the Helperflow Library

- [ ] Create a searchable, page- and role-aware library. Document each flow's trigger, authorized role, direct entry point, steps, exceptions, and saved finish line. Walk through each flow with representative records before marking it ready. Keep evergreen instructions available on demand and promote them into Next Steps only when an actionable record exists.
- [ ] **Gatekeeper** — Review assigned shift, assume watch, prepare shift notes for handoff, review and accept handoff, report a discrepancy, confirm an inner arrival, record an inner checkout, process an early turnaround, record a return to the inner gate, change a destination, confirm final departure, and review an aged visit where authorized.
- [ ] **Gate supervisor or delegated scheduler** — Create a shift, assign a gatekeeper, replace an unavailable gatekeeper, resolve an uncovered watch, follow up on a missing handoff, resolve a discrepancy, and address an assignment affected by expiring credentials.
- [ ] **Authorized office staff** — Complete vendor profile, add applicable tax IDs, add services to the catalog, add a gatekeeper, grant site access, and resolve a partner document request. Confirm the exact ROI document label and completion rule before exposing that prompt. Awaiting review clears the upload action. Workers can complete their profile, add a photo, and enter existing credentials. Exclude assigned VNDRLY/U courses and training requests.
- [ ] **Authorized Gate Map users** — Create or move a gate, manage series or parallel links, mark a gate active or inactive, remove a gate where permitted, and reveal staff locations. Reveal Staff is available on demand to users with access.
- [ ] **Authorized billing staff** — Review a new ticket, address a kicked-back ticket, amend details, invoice, close, and start the next billing period. Use saved ticket states to decide when to surface these flows.
- [ ] **Start Your First Gate Watch** — Carry company, site, station, and shift through setup, access, scheduling, assignment, and Assume Watch. The office sees what it is waiting for once the gatekeeper owns the action. Verify the saved watch and its automatically started ticket before clearing the workflow. If the watch exists and the ticket is unconfirmed, report that state without prompting another Assume Watch.

## 4. Verify and deploy

- [ ] Extend existing service and panel tests for duplicate signals, role boundaries, five-slot ranking and overflow, partner priority, snooze escalation, incomplete reads, and saved completion. Walk through admin, office, supervisor, and gatekeeper views with relevant work and with none.
- [ ] Compare signed-in Work Hub and Vendor Dashboard cold and repeat visits with Next Steps enabled and disabled. Use the same account and company. Record time to usable page separately from time to populated panel, trace duplicate reads, and confirm the assigned-training request is absent.
- [ ] Use the optimized deployment path in `docs/release-fast-path.md`. Verify the signed-in live panel and library, and verify the MidCon hold after any API release.
