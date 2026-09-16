# Unified Notifications and Work Hub Design

## Purpose

Make Notifications the single operational overview for VNDRLY while keeping Work Hub the place where people collaborate and complete work. Users must not have to monitor two independent inboxes, and personal tab customization must never hide required action.

## Product Model

VNDRLY records one canonical notification event. That event may be presented in more than one surface without becoming duplicate work:

- **Notifications** is the chronological event feed.
- **Work Hub** is the actionable collaboration surface.
- Informational events stay in Notifications.
- Action-required and urgent events also surface in the relevant Work Hub task, meeting, schedule, approval, or announcement view.
- Resolving the underlying work resolves the related actionable notification everywhere.

Every event has one of three attention levels:

- `informational` — history or awareness; neutral treatment.
- `action_required` — a person must respond, review, approve, schedule, or correct something; amber treatment.
- `urgent` — a safety emergency, stop-work condition, or other immediate operational risk; red treatment.

Color communicates severity, not category. Amber may pulse briefly when a time-sensitive item first appears. Red is reserved for true emergencies. Nothing flashes continuously.

## Notification Views

Two tabs are always visible and pinned at the left:

1. **All** — every visible notification in reverse chronological order.
2. **Needs Action** — every unresolved `action_required` or `urgent` item, regardless of category visibility.

Users may enable, disable, and order these category tabs:

- Tickets
- Hotlist
- Invoicing
- Compliance
- Crew
- Visitors
- Safety
- Comments
- System
- Work Hub

The Work Hub tab aggregates important Work Hub events: mentions, assigned or overdue tasks, approvals, urgent announcements, schedule changes, shift assignments, meeting invitations or changes, and meeting reminders. Routine channel activity does not create bell notifications.

## Tab Interaction

The modal width does not increase.

- The tab strip scrolls horizontally by trackpad, mouse wheel, mouse drag, and touch swipe.
- `All` and `Needs Action` remain pinned.
- The remaining tabs follow the user's saved order.
- Reordering occurs in Settings with explicit drag handles, avoiding conflict between dragging to scroll and dragging to reorder.
- The inactive tab style remains fully legible and uses the canonical branded `TogglePillButton` treatment.

## Personalization and Defaults

Visibility and delivery are separate controls:

- **Visible tabs** controls which category tabs appear in the modal.
- **Delivery preferences** controls whether a category may create in-app, push, or email notifications.
- Hiding a tab never disables delivery.

Organization administrators may define role-based defaults. Each user receives the default for their role until they customize it; a personal override then follows the user across web and iOS. The first implementation includes the data model and effective-preference resolution, while the existing organization settings surface hosts the role-default editor.

If a hidden category contains unread notifications, the Settings gear shows a restrained amber attention pulse and a count. Selecting it identifies the hidden categories with unread activity. `Needs Action` still exposes required work from hidden categories.

## Work Hub Integration

Work Hub events use their dedicated categories and preferences rather than being forced into System or Crew. The initial event set is:

- message mention
- task assigned, updated, overdue, or completed
- approval requested or resolved
- urgent announcement
- shift assigned, changed, started, or ended
- meeting invitation, change, cancellation, and reminder

A meeting reminder is generated fifteen minutes before the occurrence. It is time-sensitive, links to the exact meeting, and provides a **Join Meeting** action when joining is available.

Gate and field attendance events are classified consistently:

- ticket crew check-in/check-out appears under Crew;
- configured gate-shift start/end events also appear under Crew;
- merely signing into VNDRLY does not create a crew notification.

## Direct Actions

Notification rows expose only actions valid for their event:

- Join Meeting
- Review or Open Ticket
- Open Hotlist Job
- Approve or Reject
- Acknowledge
- Open Work Hub Task
- Snooze

Actions call the same authoritative workflow used by the destination page. They do not create a parallel status. A successful action updates the notification and destination views immediately; a failure preserves the item and shows an actionable error.

## Grouping, Deduplication, and Resolution

Repeated reminders update or group one logical alert instead of continually inserting unread rows. Each event family defines a stable correlation key containing the user, subject, event family, and relevant lifecycle generation.

- A changed subject may reopen a resolved alert as a new generation.
- Grouped alerts show occurrence count and latest timestamp.
- Opening a group shows its history.
- Snooze suppresses attention until the selected time without marking the work complete.
- Resolution records who or what resolved the item and when.

Historical rows remain read-only; no production notification history is deleted by this feature.

## Delivery Reliability

The implementation must also correct the verified audit defects within this feature boundary:

- add independent Safety delivery preferences;
- preserve notification query parameters and anchors when navigating;
- support all web and iOS destination types used by Notifications;
- add cursor pagination so users can reach records older than the newest page;
- remove duplicate mark-read requests;
- use user-scoped mobile event cursors;
- stop marking notification emails as delivered while the sender is disabled;
- add stable per-user deduplication to automated inactivity reminders;
- map Work Hub events to their actual Work Hub categories;
- expose Work Hub in the category UI.

Email remains visibly unavailable until real delivery is configured and verified. No preference UI may imply that a disabled transport is active.

## Data and API Shape

Additive database changes only:

- user notification presentation preferences: visible category keys and ordered category keys;
- organization/role notification presentation defaults;
- notification attention level, correlation key/generation, grouped occurrence count, snooze time, resolved time, and resolver metadata;
- independent Safety preference fields;
- user-scoped notification event cursor support.

The server returns effective presentation preferences after applying platform defaults, organization-role defaults, and user overrides. Clients render that result and do not reimplement precedence rules.

All notification mutations remain recipient-scoped. Direct actions re-check authorization against the underlying ticket, job, meeting, task, or safety event.

## Empty, Loading, and Failure States

- Empty category: state what belongs there and show no fabricated data.
- Hidden unread categories: signal through Settings and Needs Action.
- Rate limit or temporary outage: preserve the last loaded list, show retry timing, and keep manual retry.
- Unsupported destination: show a safe fallback with the notification details; never navigate to an unrelated page.
- Offline iOS actions: preserve the notification and retry only idempotent operations.

## Accessibility

- Tabs, drag handles, badges, and icon buttons have accessible names and minimum touch targets.
- Reordering also supports keyboard controls and move-up/move-down actions.
- Attention is conveyed by text, icon, and count as well as color.
- Reduced-motion preference disables pulse animation.

## Verification

Tests must prove:

- effective defaults and user overrides;
- hidden-category unread signaling;
- pinned tabs and saved ordering;
- horizontal scrolling without accidental reorder;
- Work Hub category mapping and event generation;
- fifteen-minute meeting reminders and deduplication;
- shared resolution and snooze behavior;
- every supported web and iOS destination;
- pagination beyond the first page;
- recipient authorization on reads, mutations, events, and direct actions;
- disabled email is never stamped delivered;
- existing notification behavior remains compatible.

Verification includes focused API, web, and mobile suites, typechecks, locale parity, and a read-only production smoke check after deployment. No destructive database operation is permitted.

## Acceptance Criteria

The feature is complete when:

1. Users can choose and order visible notification tabs on web and iOS.
2. All and Needs Action stay pinned and expose required work safely.
3. Hidden unread categories activate the Settings attention indicator.
4. Important Work Hub events appear once, in the correct category, with the correct action and destination.
5. Repeated reminders group instead of flooding the inbox.
6. Completing underlying work resolves the actionable notification across surfaces.
7. The verified audit defects in this design are fixed and covered by regression tests.
8. The notification modal keeps its current width and receives the separately approved branded header and pill treatment.
