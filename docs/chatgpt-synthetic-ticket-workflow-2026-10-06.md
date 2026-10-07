# ChatGPT synthetic ticket workflow verification

Verified through the installed VNDRLY connection in ChatGPT, using Synthetic OpenAI Reviewer (user 1069, fictional partner 609). This is actual tool and embedded authorization-panel execution, not a scripted API substitute.

- Created ticket 100006 at fictional site 392 for vendor 1107, work type 322743, with no assigned worker. Saved result: awaiting_acceptance / pending_arrival, 2026-10-07T00:34:20.702Z.
- Updated only its description to `SYNTHETIC ChatGPT ticket create/edit/cancel verification 20261006 — edited through ChatGPT; no real work`. Saved result timestamp: 2026-10-07T00:38:44.561Z. A separate canonical read confirmed persistence.
- Cancelled that ticket with the synthetic verification reason. Saved result: cancelled / off_site, 2026-10-07T00:39:52.841Z.
- A separate ChatGPT canonical read confirmed the final description and cancelled / off_site state, zero crew, zero line items, zero GPS points, no check-in/out, mileage, or payment receipt.

Chat: https://chatgpt.com/c/6ac58054-3430-83ea-bc1c-dd5d4cddfe6c

Local screenshot: `.local/chatgpt-ticket-create-edit-cancel.jpg` (ignored evidence artifact).

This verifies partner-admin ticket creation, description editing, and cancellation. It does not verify worker acceptance, device location/photo capture, parts/labor entry, submission, approval, or payment. Ticket 100005 was used only for reference reads and was not mutated by this workflow.

The same chat read Gate stations for site 392. All three returned no active shift; unavailable shift snapshots must not be interpreted as proof that nobody is on site. This was not a gatekeeper-account check-in/out test.

## Durable planned-read checkpoint

After production API deployment and ChatGPT tool refresh, the same synthetic account resumed task `23598d53-27fd-4eb6-bf6b-4e32ec7f443a` at task version 5 / plan version 4. Its eligible communications step ran `get_work_hub_briefing` successfully and received a signed read receipt. The authenticated embedded action panel saved that exact receipt at 2026-10-07T00:42:48.082Z, operation `06db0930-0183-427e-82f9-8dcc6e393c1e`.

A separate read-only resume confirmed task version 6 / plan version 5, communications state waiting, observed timestamp 2026-10-07T00:41:55.884Z, and the persisted `plan-read:aa94fbdd-e399-4394-9cfb-183ab9652407:get_work_hub_briefing:5923f2775ac286cddf6b4ab32007c3a3b74460199f896f1e616b4cbe761c1a32` reference. Business work remained incomplete. No messages, schedules, or other plan steps were executed. Local proof: `.local/chatgpt-plan-read-checkpoint-resumed.jpg`.

This proves read → authenticated checkpoint → independent resume in ChatGPT. It does not establish an unattended background executor.
