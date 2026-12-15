# Configurable ticket preparation and sign-offs

Local implementation, December 13, 2026. No release or shared business-data
import was performed. MidCon integration remains deferred.

The existing ticket routing document remains the preparation record. Supplier
catalog codes, matched partner service codes and accounting codes remain
distinct. The existing profile controls required coding, signature requirements,
delivery channel, ticket-first/invoice-with-backup/self-billing and payment-clock
rules. This change adds named, assigned company approval roles to that profile;
it does not introduce another ticket or approval system.

Company administrators can configure ordered or parallel roles for their own
company, per ticket or as vendor/partner defaults. Generic service-call,
equipment-rental and five-role internal-review examples are editable starters,
not claims about a named operator's rules. Roles must have a label and an actual
reviewer. The other company's current default roles survive saves from an older
ticket snapshot. Existing ticket revisions retain their frozen policy.

Submission copies the approval profile into the integrity-checked proof packet
and creates the required company approval requests in the same transaction.
Missing or suspended signers block submission and roll back both operations.
Each stamp stores the actor, name at decision time, actual server time, role,
proof revision/digest, comment and retry operation ID. These are application
audit stamps, not PKI certificate signatures. Ordered roles cannot sign early;
parallel roles all remain required. V and ChatGPT cannot sign as someone else.

Returning work requires a reason, changes the ticket to `kicked_back`, retains
the proof and stamps, and writes the ticket status audit atomically. Corrected
work requires a new submitted revision and new sign-offs. Final ticket approval,
invoice approval milestones and payment remain separate stages. Required
company sign-offs cannot be bypassed through either final ticket approval or
recording a routing approval event. Replaying an uncertain decision returns its
existing receipt rather than creating a second stamp.

The ticket master card keeps visited panels mounted and supports SiteCom's
fullscreen viewport, including menus, nested cards and PTT. Preparation rules
remain in Job details & visits; sign-off actions appear in Finish & review and
the existing Work Hub required-actions queue. Reviewer options load only when
their editor is opened.

## Shared assistant workflow

1. `get_ticket_preparation`: read current coding, exact catalog matches,
   source/service binding, required fields, profile, allocations and problems.
2. `save_ticket_preparation`: after confirmation, save the reviewed complete
   document using its current version and a stable retry operation ID.
3. Existing ticket operations collect work, evidence and quantities and submit
   the frozen proof. Preparation metadata never substitutes for that evidence.
4. `get_ticket_approval_route`: read actual reviewers, current revision, pending
   roles and saved stamps. `manage_work_hub_approval` can request a one-off route
   or decide the caller's assigned role after confirmation.
5. `record_ticket_routing_event`: record actual external references and milestones
   using the current version. Recording is not sending to a portal, receiving
   customer approval, executing payment or approving the financial ticket.
6. Read back the record and use existing authorized final ticket/invoice actions
   only when the required reviews and proof checks pass.

These tools use the canonical endpoints and are present in the local ticket
voice tool pack and shared registry. No updated ChatGPT plugin package has been
published in this local-only batch.

## Validation and remaining boundaries

Focused API, assistant, shared routing and web tests cover order, assigned actor,
five signatures, proof changes, company ownership, current default preservation,
correction reasons and idempotency. Four fresh isolated PostgreSQL tests cover
the actual transactions, including automatic profile routing and rollback for an
inactive signer. Test databases were retained; shared tickets were not changed.
Local browser checks used real served components and response-only example
approvals: 1280x720 fullscreen, no horizontal overflow, 32px action buttons and
17px/22px bold titles. Unsaved example drafts and temporary interception were
discarded afterward.

Actual Flywheel/Warwick/Mach service catalogs and their configured company rules
still require authoritative source data. External delivery adapters, camera
hardware, MidCon-specific operational forms and the broader Field Ops/native
screen consolidation remain separate unfinished product work. No H2S thresholds
or operator-specific approval policy were invented.
