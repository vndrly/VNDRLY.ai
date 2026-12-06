# Work Hub modal and form audit — 2026-12-06

Scope: source inspection of Work Hub, implementation-a, and delegated Equipment workspace. This is a source audit and targeted regression record; it does not claim every dialog was visually exercised. Shared shell/header primitives and native app parity are handled by the coordinating audit.

## Findings fixed

- Explicit scoped `hub-form-dialog` styles carry dark controls and readable text into portals, independent of page inheritance or unavailable utility generation; padded 40px fields, 88px textareas, labels and focus affordances.
- The second Communications crew editor lacked `hub-groups-dialog`, although the first group editor used the complete explicit stylesheet. Both now use that implementation.
- The Communications stylesheet globally hid status/error/loading content in every dialog while Communications was mounted. Removed that suppression so save errors and progress remain visible.
- Training follow-up and File details sheets now opt into the existing branded modal chrome. File details uses SheetHeader/Title/Description instead of a second close control and hidden heading.
- Floating active/incoming calls have explicit viewport bounds, scrolling and desktop width rules.
- Call invite popover has an explicit readable dark palette and bounded scrolling.
- Crew job assignment and external connector message inline forms receive explicit grid/field styling.
- Equipment add/edit/assign/check-out/check-in/connect/disconnect/location share padded 40px controls, dark native date/select UI, 88px notes, keyboard focus, wrapping footer and existing mini-card actions. Busy dismissal guard is preserved explicitly.
- Library controls and actions receive explicit 40px minimums, padding, focus indication and checkbox/radio label alignment.
- ImplementationSurface supplies scoped field styles for inline implementation forms; obsolete asset components are not currently imported by a product consumer outside their own implementation modules.

## Overlay inventory inspected

| Source | Dialogs or flyouts inspected | Disposition |
| --- | --- | --- |
| `work-hub.tsx` | Delete channel; Modify checklists; checklist management/edit flyout | Alert marker added; managed-crews flyouts reuse explicit chrome/layout |
| `collaboration.tsx` | Edit group; Edit crew; conversation reply composer | Reuse group editor CSS for both editors; scoped form marker |
| `communication-connections.tsx` | Provider connection/account/disconnect | Scoped marker; preserve OAuth links and pending/error content |
| `calendar-summary-cards.tsx` | Calendar record summaries and settings | Scoped marker; shared mini-card shell |
| `calendar-task-flyout.tsx` | Add task, optional crew/person assignment | Existing task/schedule stylesheet; shared flyout geometry |
| `day-agenda-dialog.tsx`, `calendar-fill-shift.tsx` | Selected-day agenda, fill shift and weekly assignment | Existing flyout and shared field/layout rules; saves unchanged |
| `gate-calendar-scheduling.tsx` | Define/edit shifts; add event | Existing schedule stylesheet; shared flyout |
| `coverage-gaps.tsx` | Reassign coverage editor | Existing coverage-assignment stylesheet; shared flyout |
| `work-crews.tsx` | Create crew; announcements; inline assign-job form | Existing crew modal CSS; new inline field marker |
| `workforce-panel.tsx` | Employee work profile | Scoped marker; definition list/action stylesheet retained |
| `project-timeline.tsx` | Milestone preview and finance details | Scoped marker; readable wrapping definition values |
| `polls.tsx` | Review poll/policy | Scoped marker; existing poll form/action styles |
| `form-campaigns/index.tsx` | Create/edit/revise/review/publish poll and acknowledgement | Scoped marker; existing campaign CSS and retry logic |
| `poll-overview-row.tsx` | Take/end/results/edit/loading poll states | Scoped marker; existing ballot/results CSS |
| `repository-file-details.tsx` | File metadata, categories, folder/trip, training augmentation | Branded sheet header, one close control, fields |
| `training-message-button.tsx` | Training follow-up, delivery retry, sent confirmation | Branded sheet chrome and field marker |
| `library/catalog-course-actions.tsx` | Assign course/certification, person/role/group selections | Scoped marker; search/choices remain available |
| `library/entry-notice.tsx` | New assignments | Scoped marker; preserve assignment navigation |
| `library/guided-training.tsx` | Guided answer correction/acknowledgement | Scoped marker; preserve original score, remediation and dismissal behavior |
| `visitor-notification-detail.tsx` | Photo viewer and pagination | Existing explicit photo geometry and focus restoration; media remains contained |
| `notification-tree.tsx` | Custom in-panel notification detail and action variants | Existing flex shell/scroll body and renewal/safety/ticket styles; no mutation behavior changes |
| `floating-call.tsx` | Incoming/active persistent call panel | Added explicit viewport bound/scroll and responsive widths |
| `call-controls.tsx` | Invite participant | Explicit dark and bounded popover |
| `calls.tsx` | Start call/device selection | Existing calls CSS, panel collision boundary and bounded device list |
| `live-meetings.tsx`, `meeting-edit-control.tsx` | Schedule/start/edit meetings | Existing explicit flyout bounds/form CSS; field minimum raised to 40px and logo to 44px |
| `meeting-preview.tsx` | Agenda, invite attendee, attachment menus | Existing meeting-specific popup CSS and collision handling |
| `conversation-attachments.tsx` | Camera/photo/file attachment chooser | Existing attachment chooser; shared popover primitive supports its utilities |
| `dashboard-task-assignment.tsx` | Reassign task | Explicit task flyout stylesheet |
| `dashboard-task-completion.tsx` | Completion resolution | Explicit task-resolution form styles |
| `dashboard-task-ticket-link.tsx` | Link task/ticket | Explicit managed-task form/time grid styles |
| `request-shift-coverage.tsx` | Inline shift-off confirmation | Existing calendar panels/actions; no independent portal |
| `equipment/equipment-form.tsx` | All eight equipment action variants | Concrete field/focus/footer fixes described above |

## Embedded form paths inspected

New chat/channel and participants; channel notes, receipt OCR/review, file upload/share/folders/audience; email compose/drafts/account selection and connector messaging; meetings and scheduling/availability/shift assignment; crew announcements and job assignment; credential renewal; travel forms and copies; library editor/delivery/employee responses/training policy/practice/exams and service connections; inventory registration/custody/transfers/recovery/claims/holds/policy-management inline forms. Existing feature-specific CSS and mini-card action components are reused; request payloads, authorization, operation IDs, save/retry state and score handling are unchanged.

Finance/import-export/subscriptions are coordinated separately by the root audit.

## Verification

Targeted command: `pnpm --filter @workspace/vndrly exec vitest run src/components/work-hub/project-timeline.test.tsx src/components/work-hub/training-message-button.test.tsx src/components/equipment/equipment-form.test.tsx --maxWorkers=1`

Observed: 3 test files passed; 7 tests passed. No shared-database actions. Repository-wide checks, browser rendering and native parity are recorded by the coordinating release, not asserted by this source audit.
