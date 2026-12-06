# iOS Work Hub, Gate and Admin modal/form source audit

Scope: native iOS components and the retained Admin embedded stand-in. This inventory is source inspection, not physical-device visual approval. Counts identify JSX declarations (dynamic lists can render more controls). Parent scroll owners and the shared modal viewport are considered alongside each caller.

## Findings and fixes

- Gate handoff notes: replaced the remaining white raw native modal with the shared dark keyboard-aware modal, a bounded scroll body, padded multiline text, visible save errors, and guarded exits while saving.
- Gate presence detail dialog: uses the same modal coordinator and keyboard avoidance, retains its inline heading/one close button, and gives the close control a 44-point target.
- Shared modal: custom inline-close layouts now reserve top/bottom device safe areas. Existing persistent close/cancel footer, body shrink, nested-step coordination and dirty-draft protection remain.
- Modal draft fields: readable dark defaults, 44-point minimum height, horizontal/vertical text padding, 16-point text, readable placeholder and brand selection color; caller-specific styles still apply.
- Work Hub task assignment/resolution, task-to-ticket link, training follow-up and onboarding assignment dialogs: bounded scroll bodies keep long member/assignment lists and save/close actions reachable with a keyboard or short viewport. Task-to-ticket now has an inline title.
- Work Hub project, staffing and away-reply date pickers: scrollable date-selection bodies keep Done reachable on short screens.
- Work Hub project and staffing fields: added vertical padding and minimum height; meeting scheduler taps persist through the keyboard.
- Create Gate Here: action row wraps, visible error text, dark-surface scroll indicator, exits locked during save. Billing dialog exits also reflect saving state.

## Admin parity

`app/vendor-admin.tsx` still renders `GateWebPage path="/"`; it is intentionally retained. Admin navigation, Groups at the bottom of Employees, Subscriptions above Manage Groups, Flagged Tickets at the bottom of Ticket Tracking, Analytics/Catalog labels and navigation ordering are owned by the current embedded web page. No native Admin replacement or duplicate Groups/Subscriptions/Visitors/Flagged/Gate Log entries were added. Existing native field-worker and gatekeeper navigation remains role-specific. AskVConversation attachment/voice work is unchanged.

## Inventory

All in-scope source files were inventoried for modal/form declarations and scroll ownership. Modal callers and shared controls were reviewed for light surfaces, constrained viewports and action reachability; affected callers were inspected directly. Files with no own modal/input declaration inherit their screen/shared controls and are omitted from this table. A `no` in the scroll column means scrolling belongs to a parent/shared editor or the file contains a compact picker/control.

| Source under artifacts/vndrly-mobile | Modal declarations | Field declarations | Scroll owner in source |
|---|---:|---:|---|
| `components/GateAssumeWatchFlyout.tsx` | 1 | 0 | yes |
| `components/GateChangeOver.tsx` | 0 | 7 | yes |
| `components/GateDailyBillingPanel.tsx` | 0 | 5 | no |
| `components/GateDutyCard.tsx` | 0 | 1 | no |
| `components/GateHistory.tsx` | 1 | 2 | yes |
| `components/GateSelectField.tsx` | 1 | 0 | yes |
| `components/GateSiteGateSelect.tsx` | 1 | 1 | yes |
| `components/GateVisitActions.tsx` | 1 | 1 | no |
| `components/WorkHubAvailability.tsx` | 0 | 2 | no |
| `components/WorkHubCallTranscript.tsx` | 0 | 1 | yes |
| `components/WorkHubCalls.tsx` | 2 | 1 | yes |
| `components/WorkHubChannelMembers.tsx` | 0 | 1 | no |
| `components/WorkHubChatInbox.tsx` | 1 | 2 | yes |
| `components/WorkHubConversation.tsx` | 0 | 1 | yes |
| `components/WorkHubDeviceSettings.tsx` | 0 | 1 | no |
| `components/WorkHubLiveMeetings.tsx` | 1 | 0 | yes |
| `components/WorkHubMeetings.tsx` | 1 | 1 | yes |
| `components/gate/GateAppShell.tsx` | 1 | 0 | yes |
| `components/gate/GateAskVStatus.tsx` | 1 | 2 | yes |
| `components/gate/GateChrome.tsx` | 0 | 1 | yes |
| `components/gate/GateDashboardAdminDialogNative.tsx` | 0 | 1 | yes |
| `components/gate/GateDashboardAssumeWatchNative.tsx` | 1 | 1 | yes |
| `components/gate/GateDashboardBillingDialogs.tsx` | 1 | 5 | yes |
| `components/gate/GateDashboardHandoffCard.tsx` | 1 | 5 | yes |
| `components/gate/GateDashboardSupervisorCard.tsx` | 0 | 1 | no |
| `components/gate/GateDashboardWatchCard.tsx` | 0 | 1 | yes |
| `components/gate/GateEntryNativeCard.tsx` | 0 | 2 | no |
| `components/gate/GateIncidentReportNative.tsx` | 1 | 2 | yes |
| `components/gate/GateLiveMap.tsx` | 2 | 0 | yes |
| `components/gate/GateLogArrivalDetailsNative.tsx` | 1 | 0 | yes |
| `components/gate/GateLogExportNative.tsx` | 2 | 0 | yes |
| `components/gate/GateLogQueryNative.tsx` | 1 | 1 | yes |
| `components/gate/GateLogRecordDetailsNative.tsx` | 1 | 0 | yes |
| `components/gate/GateMapAdministrationCard.tsx` | 0 | 2 | no |
| `components/gate/GateMapAdministrationNative.tsx` | 0 | 1 | yes |
| `components/gate/GateMapCreateGateNative.tsx` | 1 | 4 | yes |
| `components/gate/GateMapGateFlyoutNative.tsx` | 1 | 0 | no |
| `components/gate/GateMapPinFlyoutNative.tsx` | 1 | 4 | yes |
| `components/gate/GateMapTimeControlNative.tsx` | 0 | 1 | no |
| `components/gate/GateOfflineLog.tsx` | 1 | 2 | yes |
| `components/gate/GatePresenceNativeCard.tsx` | 1 | 1 | yes |
| `components/gate/GateShiftNotesHeaderNative.tsx` | 0 | 1 | no |
| `components/gate/GateTaskHopperNative.tsx` | 0 | 2 | no |
| `components/profile/GateLocationsCard.tsx` | 1 | 3 | yes |
| `components/work-hub/CalendarAtAGlance.tsx` | 1 | 0 | yes |
| `components/work-hub/CalendarAwayRepliesCard.tsx` | 1 | 2 | no |
| `components/work-hub/CalendarCoverageCard.tsx` | 1 | 2 | yes |
| `components/work-hub/CalendarCreationForm.tsx` | 1 | 7 | yes |
| `components/work-hub/CalendarGateDefinitions.tsx` | 0 | 6 | no |
| `components/work-hub/CalendarMonthCard.tsx` | 0 | 4 | no |
| `components/work-hub/CalendarProjectTimelineCard.tsx` | 2 | 0 | yes |
| `components/work-hub/CalendarStaffingAssignments.tsx` | 1 | 5 | yes |
| `components/work-hub/CalendarStaffingCard.tsx` | 0 | 3 | no |
| `components/work-hub/CalendarStaffingControls.tsx` | 1 | 3 | no |
| `components/work-hub/CalendarStaffingPlan.tsx` | 0 | 7 | no |
| `components/work-hub/CommunicationConnections.tsx` | 1 | 0 | no |
| `components/work-hub/CommunicationsDrawer.tsx` | 1 | 1 | yes |
| `components/work-hub/CommunicationsPollsPanel.tsx` | 0 | 1 | no |
| `components/work-hub/ConnectedWorkspace.tsx` | 0 | 3 | yes |
| `components/work-hub/CreateProjectModal.tsx` | 2 | 1 | yes |
| `components/work-hub/FilesInventory.tsx` | 0 | 6 | no |
| `components/work-hub/FormCampaignEditor.tsx` | 1 | 12 | yes |
| `components/work-hub/FormCampaignResponse.tsx` | 0 | 1 | no |
| `components/work-hub/HomeCertificates.tsx` | 1 | 1 | yes |
| `components/work-hub/HomeTaskActions.tsx` | 1 | 1 | yes |
| `components/work-hub/HomeWorkforce.tsx` | 1 | 0 | no |
| `components/work-hub/InventoryManagement.tsx` | 0 | 1 | no |
| `components/work-hub/InventoryRecovery.tsx` | 0 | 1 | no |
| `components/work-hub/InventoryRegistration.tsx` | 0 | 1 | no |
| `components/work-hub/InventoryTransfer.tsx` | 0 | 1 | no |
| `components/work-hub/NativeAugmented.tsx` | 0 | 3 | no |
| `components/work-hub/NativeCalendarPage.tsx` | 2 | 0 | yes |
| `components/work-hub/NativeOperations.tsx` | 0 | 1 | no |
| `components/work-hub/NativeRepository.tsx` | 0 | 2 | no |
| `components/work-hub/NativeRepositoryFiles.tsx` | 0 | 1 | no |
| `components/work-hub/NativeShiftResponse.tsx` | 0 | 1 | no |
| `components/work-hub/NativeWorkHubCard.tsx` | 1 | 1 | yes |
| `components/work-hub/NewConversation.tsx` | 0 | 2 | yes |
| `components/work-hub/TaskAssignment.tsx` | 1 | 3 | yes |
| `components/work-hub/TaskTicketLink.tsx` | 1 | 1 | yes |
| `components/work-hub/WorkHubHomeSearch.tsx` | 0 | 1 | no |
| `components/work-hub/WorkHubSearch.tsx` | 0 | 4 | no |
| `components/work-hub/library/AssignmentReview.tsx` | 0 | 1 | no |
| `components/work-hub/library/BundleEditor.tsx` | 0 | 3 | no |
| `components/work-hub/library/DeliveryEditor.tsx` | 0 | 3 | no |
| `components/work-hub/library/EmployeeResponse.tsx` | 0 | 1 | no |
| `components/work-hub/library/LibraryEditor.tsx` | 0 | 1 | no |
| `components/work-hub/library/LibraryWorkspace.tsx` | 0 | 1 | yes |
| `components/work-hub/library/OnboardingNotice.tsx` | 1 | 0 | yes |
| `components/work-hub/library/OwnerAssignment.tsx` | 0 | 1 | no |

## Verification and limits

Focused component tests passed: 7 files, 22 tests (`DismissibleModal`, `WorkHubMeetings`, `CalendarCoverageCard`, `TaskAssignment`, `CalendarProjectTimelineCard`, `useCalendarAwayReply`, `HomeWorkforce`). They cover modal close/draft protection, nested presentation, meetings, calendar coverage and task assignment with network saves mocked. Changed TSX files also passed TypeScript parser checks and `git diff --check`. Final exact-tree typechecks, full unit checks, release smoke checks and preview rendering are performed by the release owner. No database writes were made by this audit. Physical iPhone/iPad keyboard, Dynamic Type, landscape and VoiceOver verification remain device checks; source inspection cannot certify those layouts.

## Runtime follow-up: one inline close

The live iOS-preview incident form exposed both modal chrome and its own header X. Incident reporting, billing, Assume Watch, arrival/record details and New Chat now declare `contentHasCloseControl` when providing an inline X. Decorative billing/watch backdrops do not expose an additional Close control. Menu/cancel-only forms keep the shared X because they have no inline header X. The incident dismiss control is disabled during submission. Focused shared-modal/actual incident and New Chat tests passed: 2 files, 10 tests. The incident regression asserts exactly one accessible Close button, absence of duplicate modal chrome, no submit side effect and a disabled close while submitting.

## Error visibility parity follow-up

A source census of `components` and `app` found hidden real failure/reason fragments concentrated in the native Gate adapters. The Admin stand-in still inherits the web form fixes; no replacement Admin page was introduced. Work Hub did not contain matching hidden error fragments.

Native Gate now shows existing failures from Assume Watch (load failure, wrong calendar gate, changed handover and submit), billing scope/estimate/automation, handoff/sign/note/photo/list, supervisor recovery, entry/capture, incident, map reads and activity confirmation, Gate administration/edit choices, pin create/edit/share/remove failures, map-time validation, shift-note groups, Gate arrival/record/photo details and report export/delivery. Existing entry-header status strings are rendered. Visible alerts use a shared translator/sanitizer: meaningful server reasons remain intact; transport errors and machine codes become readable translated messages. Success statuses keep status styling.

Loading placeholders, empty counts and decorative fragments remain unchanged. The activity card's `hideUnavailable` flag remains effective. No business request or pending-command mutation handler was changed in this error-visibility pass.

Prepared focused cases in `components/gate/GateFormNotice.test.tsx`: transport/code sanitation versus preserved server reason; Assume Watch errors/calendar-change reasons with disabled pending confirmation and explicit Retry; a failed handoff note that stays readable and retains its locked original payload/operation ID on retry. The coordinating release runs these cases and the mobile typecheck after its active web suite; this pass did not launch competing tests.

Focused follow-up verification: `GateFormNotice.test.tsx` passed all 3 cases after supplying a stable Expo UUID fixture and allowing RN Web's press responder one event-loop turn after its busy/disabled transition. The retry test still clicks the actual button and verifies locked draft text plus the exact original payload/operation ID. The focused run emitted no invalid View text-child warnings; notice conditions use Boolean guards. The pure mobile locale scanner also reports zero orphans after removing the sole verified retired `askv.removePhoto` leaf from both locales (3,551 leaves each; identical key sets).

## Rebuilt native preview smoke

The actual React Native Gate page at localhost:8081 passed all eight isolated headless-browser scenarios: typed and V-assisted check-in/out, check-in/out server failures, and check-in/out network loss followed by synchronization. The V cases use the actual AskV composer and SSE client-intent processing, then explicit confirmation on the native form. Every scenario recorded exactly one crossing attempt; offline synchronization kept the original fields, observation time and operation ID and produced one stubbed canonical receipt despite repeated activation. No iframe Gate page was used.

The smoke exposed a real preview issue: typed check-in and checkout failures used native Alert alone. Gate now also retains a friendly inline form/log error while preserving native Alert behavior. The affected Gate screen suite passed 60 tests, including the two new error-visibility regressions. Mobile typecheck passed on this final source.

Evidence: `.local/dec6-native-smoke.json` (8/8), `.local/dec6-native-smoke-final.log`, `.local/dec6-native-smoke-*.png`, `.local/dec6-native-gate-regression-passed.log`, and `.local/dec6-mobile-typecheck-after-native-smoke.log`. The harness performs one canonical authentication login; every subsequent browser API read and mutation is intercepted with faithful fixtures. It makes no shared business-database writes. Speech-provider operation and physical iPhone/iPad behavior were not tested (`speechProviderTested: false`, `physicalDeviceTested: false`).
