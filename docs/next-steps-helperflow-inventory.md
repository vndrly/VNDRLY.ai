# Next Steps helperflows

| Flow | Role and trigger | Prerequisites and next action | Saved completion and waiting |
| --- | --- | --- | --- |
| Start Your First Gate Watch | Company admin setting up Gate, assigned operator when scheduled | Authorized site → station → eligible employee with site access → shift → reviewed assignment → Assume Watch | Saved watch and its automatic ticket. Wait for shift start, the assigned operator, or ticket confirmation. |
| Watch handoff and notes | Outgoing and incoming operators at the same gate | Active outgoing watch → review open items and save notes → sign turnover → incoming review and Assume Watch | Saved notes and handoff, followed by incoming watch and ticket. Outgoing operator waits for coverage. |
| Restore staffing | Authorized supervisor or scheduler with a saved coverage gap | Saved alert → inspect exact shift → review eligible staff → save replacement assignment or personally cover when permitted | Actual watch coverage resolves the alert. A scheduled replacement can still be waiting to take over. |
| Schedule a gate shift | Authorized scheduler with an uncovered shift or station | Authorized station/date → save shift → review and save eligible assignment | Shift and eligible assignment saved. Wait for the operator to start the watch. |
| Manage gate | Authorized station editor | Authorized site → choose station → review location, links and active status → save | Saved station configuration matches the edit. A blocked edit remains in the existing editor. |
| Staff visibility | Gate Map user with staff access, on demand | Choose authorized site → Reveal Staff → choose available staff | Read-only. Wait for an available position when no current location is available. |
| Employee management | Company admin with a staffing prerequisite | Existing person or new hire → save profile → save site access and role → check eligibility | Active eligible employee at the scoped site. Wait for account setup when necessary. |
| Profile completion | Worker with a missing profile field or photo | Open own profile → enter missing details → save → upload photo if absent | Required saved profile fields and photo exist. |
| Existing credentials | Worker with a saved credential missing documentation or expired | Open own credentials → select existing record → update documentation and dates | Saved current record and supporting document. Pending review stays with the reviewer. |
| Company documents | Authorized office user with an outstanding request | Open matching document request → upload requested file → submit | Saved submission clears the upload action. Pending review remains with the reviewer. |
| Services and rates | Authorized company catalog editor with an unpublished catalog | Review services → set rates → review and publish | Saved current catalog version. A draft remains unfinished. |


### Comms Workspace Autoflows (2026-12-15)

The Comms Home/Summary slot is now Workspace, with an Autoflows queue backed by
`NextStepsProvider.workflows`. It uses the existing account-scoped saved workflow
response and priority ordering, rather than a separate task or completion store.
Start/Resume selects the existing workflow, follows its existing action, and opens
Ask V with the workflow identity, reason and saved record context. V is asked to
check current state, preserve saved values and request submission explicitly.
Navigation and closing the modal do not complete a workflow; existing saved-result
verification and account-summary invalidation remain authoritative.

The queue covers workflows already returned by account Next Steps and registered
page helpers. It is not yet a complete inventory of every application workflow.
An empty queue means that source returned no pending workflows, not that all work
throughout the application has been completed. Refresh reuses that same scoped
query. The Workspace title, description and right-aligned branded Refresh control
share a compact header in embedded and fullscreen Comms.


### Add task/services to an existing open ticket (2026-12-15)

This is an additive workflow on a ticket already in progress, not ticket creation.
Add Task -> Attach to ticket -> find existing number -> verify partner/site ->
filter real partner catalog by code/name/description -> select vendor-offered
services -> explicitly save the task. Task creation and service attachment share
the existing command transaction. Each assignee's task can refer to the same
ticket and service IDs; unassigned work remains in the company hopper.

Ticket Linked tasks accumulates dated, authenticated-worker contributions for
those services. Save work records minutes, optional quantity and work notes in
append-only task events, with task-version concurrency checks and operation-ID
replay protection. It neither generates invoice charges nor completes/submits
the ticket. Existing SiteCom and field-ticket lifecycle controls remain in force;
previously submitted tickets cannot accept additions through this mechanism.
Legacy lump-sum task attributions remain readable.

V uses get_task_ticket_options and get_ticket_task_work for current data, and
manage_task_ticket_work attach/record through server-bound confirmation. Existing
manage_work_hub_task create accepts payload.ticket {ticketId,serviceIds}; it does
not create a field ticket. Never infer performed work, hours, quantity or worker
identity from an assignment or a planned service.
