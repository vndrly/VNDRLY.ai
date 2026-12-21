// Tool catalog visible to Claude on every assistant turn.
//
// Extracted from `routes/assistant.ts` so the eval suite in
// `__evals__/tool-use.eval.ts` can import the *exact* tool set the
// production route advertises. Importing the route file directly
// would drag in the full Express router, the DB pool, and every
// handler, which a focused eval has no reason to load.
//
// Tool _execution_ still lives in `routes/assistant.ts#runTool` —
// this module is schema-only.

import type { Anthropic } from "@workspace/integrations-anthropic-ai/sdk";
import { WORK_HUB_CONTEXT_KINDS } from "@workspace/api-zod";
import { WORK_HUB_TOOLS } from "./work-hub-tools";
import { CHANGE_OVER_TOOLS } from "./change-over-tools";
import { MARKETPLACE_TOOLS } from "./marketplace-tool-catalog";

// Screens the model is allowed to deep-link to. Mirrored in the
// route's `buildDeepLink` switch and in the per-role allow lists in
// `assistant/permissions.ts`. When you add a screen, update all
// three call sites.
export const DEEP_LINK_SCREENS = [
  "vndrly-u", "equipment-tracking", "workflows",
  "dashboard",
  "onboarding-partner",
  "onboarding-vendor",
  "onboarding-field",
  "tickets",
  "ticket-detail",
  "site-locations",
  "site-location-detail",
  "field-employees",
  "field-employee-detail",
  "vendors",
  "vendor-detail",
  "partners",
  "partner-detail",
  "invoices",
  "invoice-detail",
  "bills-to-pay",
  "statement",
  "reports",
  "vendor-analytics",
  "partner-analytics",
  "vendor-catalog",
  "partner-catalog",
  "catalog",
  "catalog-health",
  "crew-map",
  "crew-replay",
  "site-map",
  "gate-log",
  "gate-billing",
  "visitors",
  "notification-preferences",
  "notifications-inbox",
  "field-home",
  "safety-inbox",
  "safety-event-detail",
  "askv-audit",
  "communications-health",
  "work-hub",
  "work-hub-channels",
  "work-hub-calendar",
  "work-hub-stash",
  "work-hub-files",
  "work-hub-tasks",
  "work-hub-meetings",
  "work-hub-search",
  "work-hub-item", "work-hub-inventory", "work-hub-settings", "work-hub-implementation-exports", "shift-notes", "profile", "gate",
] as const;

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "query_work_hub",
    description: "Read permission-scoped Work Hub information. Results are restricted by the caller's current organization and role on the server.",
    input_schema: { type: "object", properties: { domain: { type: "string", enum: ["home", "calendar", "tasks", "channels", "messages", "meetings", "transcripts", "files", "notes", "people", "announcements", "shifts", "forms", "search", "summaries", "action_suggestions"] }, id: { type: "string" }, query: { type: "string" }, start: { type: "string" }, end: { type: "string" } }, required: ["domain"], additionalProperties: false },
  },
  {
    name: "propose_work_hub_action",
    description: "Propose a consequential Work Hub write. Every call requires explicit user confirmation before execution, an idempotency operation id, expected version where applicable, and server-side authorization/audit.",
    input_schema: { type: "object", properties: { action: { type: "string", enum: ["create_channel", "invite_channel_member", "post_message", "create_note", "create_task", "update_task", "create_shift", "claim_shift", "create_meeting", "publish_announcement", "acknowledge_announcement", "publish_form_template", "publish_checklist_template", "assign_form", "assign_checklist", "submit_form", "respond_checklist", "request_approval", "decide_approval"] }, operationId: { type: "string", format: "uuid" }, owner: { type: "object", properties: { type: { type: "string", enum: ["vendor", "partner"] }, id: { type: "number" } }, required: ["type", "id"], additionalProperties: false }, context: { type: "object", properties: { kind: { type: "string", enum: [...WORK_HUB_CONTEXT_KINDS] }, id: { anyOf: [{ type: "number" }, { type: "string" }] } }, required: ["kind", "id"], additionalProperties: false }, expectedVersion: { anyOf: [{ type: "number" }, { type: "null" }] }, targetId: { type: "string" }, payload: { type: "object" } }, required: ["action", "operationId", "owner", "context", "payload"], additionalProperties: false },
  },
  ...WORK_HUB_TOOLS,
  ...MARKETPLACE_TOOLS,
  ...CHANGE_OVER_TOOLS,
  {
    name: "lookup_user_progress",
    description:
      "Returns the current onboarding progress for this user's org (current step, completed steps, skipped steps, and the partial payload). The step named in the prompt is a snapshot and is not the answer. When the user asks where they are in onboarding, what step they are on, what is left, or what is already saved, call this before answering. Do not call this first when the user already provided an explicit write (e.g. set company name to X) — call set_onboarding_field instead.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "start_onboarding",
    description:
      "Ensures an onboarding progress row exists for this user's org and returns it. Safe to call repeatedly. Does not change data the user has already entered.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "set_onboarding_field",
    description:
      "Proposes writing a single field into the onboarding payload. Use dot.notation for nested keys (e.g. 'firstSite.address'). When the user already provided an explicit exact value, do not call lookup_user_progress first; call this to prepare the change. Summarize the exact field and value if the server requests confirmation, then wait for the user's reply. Never infer missing values or confirmation. Re-checks role permissions server-side.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Dot-path of the field to set (e.g. 'brandPrimaryColor', 'firstSite.address', 'rates.hourlyRate')." },
        value: {
          description: "The exact user-provided value. Write nested object fields individually using a dot-path.",
          anyOf: [
            { type: "string" },
            { type: "number" },
            { type: "boolean" },
            { type: "array", items: { anyOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] } },
          ],
        },
      },
      required: ["path", "value"],
      additionalProperties: false,
    },
  },
  {
    name: "complete_onboarding_step",
    description:
      "Marks a step as completed (or skipped) and advances `currentStep` to the next provided value. Use when the user has finished gathering data for a step.",
    input_schema: {
      type: "object",
      properties: {
        step: { type: "string", description: "The step key being completed (e.g. 'company-basics')." },
        nextStep: { type: "string", description: "The step key to advance to. Use 'done' when the wizard is finished." },
        skipped: { type: "boolean", description: "True if this step was skipped instead of completed. Defaults to false." },
      },
      required: ["step", "nextStep"],
      additionalProperties: false,
    },
  },
  {
    name: "finalize_onboarding",
    description:
      "Submits the wizard for final completion. Calls the same /onboarding/:orgType/:orgId/complete endpoint the UI uses, which validates that every required field for the persona is present and writes the canonical partner/vendor records. Only call when the user confirms they're ready to finish — not for intermediate step advances.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "lookup_open_invoices",
    description: "Returns up to 10 open (unpaid or partially paid) invoices for this user's org, with totals and due dates. Use this instead of query_invoices when the user asks for open, unpaid, or outstanding invoices without extra filters; this lookup does not impose query_invoices' default 90-day creation window.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "lookup_open_tickets",
    description:
      "Returns up to 10 in-flight tickets (status not closed) visible to this user, with site, vendor, and status. Use this — not query_tickets — when the user asks which tickets are still in flight, still open, or open right now with no extra filters.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  // ─────────────────────────────────────────────────────────────
  // Read-only DATA tools. All scoped to the caller's role + org by
  // ../assistant/data-tools.ts (defense-in-depth) — admin sees
  // everything, partner/vendor are clamped to their org, field
  // employees are blocked from aggregate metrics.
  // ─────────────────────────────────────────────────────────────
  {
    name: "query_tickets",
    description:
      "Lists or counts tickets in the caller's scope with optional filters: status (e.g. 'in_progress', 'kicked_back', 'completed'), vendorId, siteId, sinceDays (default 30, max 365), limit (default 10, max 50), countOnly (true to return just a count). Use this for 'how many tickets', a status filter, a date window, or a filtered list. Do not use this for 'which tickets are still in flight / still open right now' with no extra filters — call lookup_open_tickets instead.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", description: "Lifecycle status filter, e.g. 'initiated','in_progress','pending_review','submitted','approved','kicked_back','completed','closed','cancelled'." },
        vendorId: { type: "number" },
        siteId: { type: "number" },
        sinceDays: { type: "number", description: "Window in days (1-365). Defaults to 30." },
        limit: { type: "number", description: "1-50, defaults to 10. Ignored when countOnly is true." },
        countOnly: { type: "boolean", description: "Return just the count for the filtered window." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_gps_trail",
    description:
      "Returns a summary of the mobile GPS trail captured during a single ticket: number of points, first/last timestamps, max speed (m/s), lowest battery level seen, and the most recent (lat, lng). Caller must be able to see the ticket in their scope. Use for 'where is the crew on ticket #123', 'how long was the drive', or to verify a vendor was actually on site.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
      },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_vendor_performance",
    description:
      "Returns vendor performance numbers in the window: count + avg/min/max of partner-submitted ratings (1-5), and the kickback rate (share of tickets sent back for rework). Vendors see only their own; partners see only the vendors who worked their sites; field employees are blocked.",
    input_schema: {
      type: "object",
      properties: {
        vendorId: { type: "number", description: "Optional — defaults to the caller's vendor for vendor accounts." },
        sinceDays: { type: "number", description: "Window in days (1-365). Defaults to 30." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_visits",
    description:
      "Returns visitor (guest) check-in counts in the caller's scope. Filters: siteId, sinceDays (default 7), activeOnly (still on site, no check-out yet). Returns total visits + how many included a safety acknowledgment. Field employees are blocked. For a vendor this counts only visitors the vendor hosts, never the traffic at a gate it staffs; for gate check-in counts use query_gate_log.",
    input_schema: {
      type: "object",
      properties: {
        siteId: { type: "number" },
        sinceDays: { type: "number", description: "Window in days (1-365). Defaults to 7." },
        activeOnly: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_field_metrics",
    description:
      "Aggregate operational KPIs in the caller's scope: ticket counts by status bucket (open/completed/kicked_back/cancelled), completion rate, kickback rate, average on-site minutes (check-in to check-out), total miles logged via odometer, and how many tickets had a mobile GPS trail or odometer reading. Use for 'how are we doing', 'what's our completion rate', 'how much driving did the crew do this week'. Field employees are blocked.",
    input_schema: {
      type: "object",
      properties: {
        sinceDays: { type: "number", description: "Window in days (1-365). Defaults to 30." },
        vendorId: { type: "number", description: "Narrow to one vendor (admins/partners only)." },
        siteId: { type: "number", description: "Narrow to one site." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_invoice_summary",
    description:
      "Aggregate invoice totals in the caller's scope: count, total billed, total paid, count of open and past-due. Vendor sees their own; partner sees what they owe; admin sees all. Field employees are blocked.",
    input_schema: {
      type: "object",
      properties: {
        sinceDays: { type: "number", description: "Window in days (1-365). Defaults to 30." },
        status: { type: "string", description: "Optional status filter, e.g. 'open','paid','past_due'." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_sales_tax_by_state",
    description:
      "Returns sales tax collected by US state for a calendar period — taxable sales, exempt sales, tax collected, and effective rate per state. Uses the same engine as Reports → Sales tax. Scoped to the caller's vendor or partner org. Use for questions like 'how much sales tax did we pay in Texas YTD?' or 'sales tax by state this year'. Optional state filter (e.g. 'TX'). Field employees are blocked.",
    input_schema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year", "ytd"],
          description: "Period shortcut. Defaults to 'ytd'.",
        },
        state: { type: "string", description: "Optional two-letter state code filter (e.g. 'TX', 'NM')." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_nec1099_summary",
    description:
      "Returns 1099-NEC payment totals for a calendar year — same aggregation as Reports → 1099. Vendors see totals paid to them per partner; partners see totals paid to each vendor; admins see platform-wide (capped). Includes the $600 IRS threshold context. Use for 'how much did we pay vendor X on 1099-NEC this year?' or 'YTD 1099 totals'. Field employees are blocked.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "number", description: "Calendar tax year (e.g. 2026). Defaults to the current UTC year." },
      },
      additionalProperties: false,
    },
  },
  // ── Field / foreman ticket drill-down (mobile-friendly) ─────────
  {
    name: "query_ticket_detail",
    description:
      "Returns a rich summary for one ticket: work type, site, status, check-in/out, odometer miles, crew count, note/attachment counts, payment receipt flag. Field employees and foremen may call this for any ticket they are assigned to, on the crew roster for, or foreman on. Vendors/partners/admins see tickets in their org scope.",
    input_schema: {
      type: "object",
      properties: { ticketId: { type: "number" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_proof_packet",
    description:
      "Returns proof-to-pay readiness for one visible ticket: GPS/time evidence, mileage, billable parts/labor/equipment lines, approval, payment record, missing evidence, and a short recommendation. Use for 'is ticket # ready to invoice/pay/defend', 'what proof is missing', or 'proof packet for ticket #'. Scoped like query_ticket_detail.",
    input_schema: {
      type: "object",
      properties: { ticketId: { type: "number" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_crew",
    description:
      "Lists active crew members on a ticket: names, roles, acknowledgment status, when added. Use for 'how many field employees on this job', 'who is on the crew', 'did everyone ack'. Scoped to the same ticket visibility as query_ticket_detail.",
    input_schema: {
      type: "object",
      properties: { ticketId: { type: "number" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_labor",
    description:
      "Per-person hours and estimated labor cost for one ticket from check-in records, plus ticket odometer miles. Use for 'total hours on ticket #', 'labor cost for this crew', 'how many miles we drove'. Scoped like query_ticket_detail — field employees see tickets they work or foreman.",
    input_schema: {
      type: "object",
      properties: { ticketId: { type: "number" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_notes",
    description:
      "Returns recent ticket notes and photo/document attachment URLs. Use for 'were there pictures on this job', 'what notes were left', 'maintenance notes from last visit'. Scoped like query_ticket_detail.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
        limit: { type: "number", description: "1-50, defaults to 10." },
      },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_work_type_history",
    description:
      "Lists recent tickets for a work type (e.g. 'Maintenance', 'Frac') optionally at one site. Answers 'when was maintenance last performed', 'last time we did X at this pad', with ticket numbers and dates. Field employees see only tickets in their scope; vendors/partners see their org's jobs.",
    input_schema: {
      type: "object",
      properties: {
        workTypeName: { type: "string", description: "Partial match on work type name, e.g. 'Maintenance'." },
        workTypeId: { type: "number" },
        siteId: { type: "number" },
        sinceDays: { type: "number", description: "1-365, defaults to 365." },
        limit: { type: "number", description: "1-50, defaults to 10." },
      },
      additionalProperties: false,
    },
  },
  // ── Vendor / partner financial toolbox ────────────────────────
  {
    name: "query_invoices",
    description:
      "Lists individual invoices (number, status, amounts, due date) in the caller's scope within a creation-date window (defaults to 90 days). Use for explicitly filtered invoice lists or specific invoice detail, not just totals. For open, unpaid, or outstanding invoices without extra filters, use lookup_open_invoices instead so older unpaid invoices are not silently omitted. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        sinceDays: { type: "number", description: "1-365, defaults to 90." },
        status: { type: "string", description: "e.g. open, paid, sent, overdue." },
        limit: { type: "number", description: "1-50, defaults to 20." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_invoice_lines",
    description:
      "Line-level invoice detail for a period (same engine as Reports exports): labor, mileage, parts, tax, 1099 category per line. Use for 'break down this invoice', 'show labor lines YTD', 'what was billed for ticket X on invoices'. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year", "ytd"],
          description: "Period shortcut. Defaults to ytd.",
        },
        limit: { type: "number", description: "1-50, defaults to 25." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_ar_aging",
    description:
      "Accounts-receivable aging buckets (current, 1-15, 16-30, 31-60, 60+ days past due). Vendors see what each partner owes them; partners see what they owe each vendor. Field employees blocked.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "query_revenue_summary",
    description:
      "Revenue/spend breakdown for a period. Vendors: by work type (default), partner, or site. Partners: by work type, vendor, or site. Use for 'revenue by service type YTD', 'how much did we spend with vendor X', or 'break that down by site'. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year", "ytd"],
          description: "Defaults to ytd.",
        },
        breakdown: {
          type: "string",
          enum: ["work_type", "partner", "vendor", "site"],
          description: "Vendors: work_type, partner, or site. Partners: work_type, vendor, or site.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_crew_cost",
    description:
      "Crew hours billed vs internal labor cost and margin per employee (vendor only). Same engine as Reports crew-cost card. Use for 'labor margin', 'what did we bill vs pay the crew'. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        preset: {
          type: "string",
          enum: ["this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year", "ytd"],
          description: "Defaults to ytd.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_1099_k_summary",
    description:
      "1099-K card-payment totals for a tax year (gross amount, transaction count). Same engine as Reports → 1099-K. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "number", description: "Tax year. Defaults to current UTC year." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_1099_misc_summary",
    description:
      "1099-MISC box totals (rents, royalties, other income, medical, attorney) for a tax year. Same engine as Reports → 1099-MISC. Field employees blocked.",
    input_schema: {
      type: "object",
      properties: {
        year: { type: "number", description: "Tax year. Defaults to current UTC year." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_safety_events",
    description: "List or count safety events (near miss, injury, stop-work) in the caller's scope. Filters: status, siteId, openOnly, sinceDays, countOnly.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string" },
        siteId: { type: "number" },
        openOnly: { type: "boolean" },
        sinceDays: { type: "number" },
        limit: { type: "number" },
        countOnly: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_safety_metrics",
    description: "Returns safety score (0-100), days without recordable, open HiPo count, and formula explanation for org or site.",
    input_schema: {
      type: "object",
      properties: { siteId: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_site_operational_status",
    description: "Returns whether a site is active/inactive and the last stop-work safety event if any.",
    input_schema: {
      type: "object",
      properties: { siteId: { type: "number" } },
      required: ["siteId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_site_locations",
    description: "Lists site locations in scope with active/inactive status, AFE, and site code. For vendors, include sites with accepted work or a Gate contractor assignment, plus previews of sites with open job offers addressed to the vendor. Label offer_pending rows 'Offer pending' and describe them as offers awaiting acceptance. Optional search and inactiveOnly filter. Results are paginated: when hasMore is true, pass nextOffset as offset with the same search, inactiveOnly and limit for the next page. Never treat the first page as all sites. Search here is literal; for spoken or partial Gate names use open_screen with query to resolve authorized gate matches before claiming no match.",
    input_schema: {
      type: "object",
      properties: {
        search: { type: "string" },
        inactiveOnly: { type: "boolean" },
        offset: { type: "integer", minimum: 0 },
        limit: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_site_detail",
    description: "Site detail: geofence, status, assigned vendors, last stop-work link.",
    input_schema: {
      type: "object",
      properties: { siteId: { type: "number" } },
      required: ["siteId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_notifications",
    description: "Lists recent unread (or all) in-app notifications for the signed-in user.",
    input_schema: {
      type: "object",
      properties: {
        unreadOnly: { type: "boolean" },
        limit: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_attention_briefing",
    description:
      "Returns a role-scoped daily AskV briefing of what needs attention now: unread notifications, open/stale/due tickets, pending review tickets, live crew count, and for office roles open/past-due invoices, open safety events, and expiring crew certifications. Use this for 'what needs my attention today', 'what should I look at first', 'daily briefing', 'loose ends today', or 'what is urgent'. Excludes IRS 1099 filing/registration work.",
    input_schema: {
      type: "object",
      properties: {
        sinceDays: { type: "number", description: "Window in days for recent operational context. Defaults to 30, max 365." },
        limit: { type: "number", description: "Rows per ticket bucket, 1-50. Defaults to 8." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_live_crew",
    description: "Tickets currently en route, on location, or on site — live crew map snapshot.",
    input_schema: {
      type: "object",
      properties: { siteId: { type: "number" }, limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_crew_member_status",
    description:
      "Find one crew member by name/email/id and return their current active ticket, lifecycle/check-in state, latest GPS point, distance to site, and location source. Use for 'where is Bob', 'is Daniel on site', or 'show me Joe's current status'. Vendor admins, foremen, partners, and admins only. Current GPS is ticket-scoped, so if multiple workers share a ticket the response says so.",
    input_schema: {
      type: "object",
      properties: {
        crewEmployeeId: { type: "number" },
        crewMemberName: { type: "string" },
        ticketId: { type: "number", description: "Optional ticket to disambiguate the active job." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_crew_eta",
    description:
      "Estimate a crew member ETA to their active ticket site from the latest ticket GPS point and current GPS speed when available. Use for 'what is Bob's ETA', 'how long until Daniel gets here', or 'how far out is Joe'. Vendor admins, foremen, partners, and admins only.",
    input_schema: {
      type: "object",
      properties: {
        crewEmployeeId: { type: "number" },
        crewMemberName: { type: "string" },
        ticketId: { type: "number", description: "Optional ticket to disambiguate the active job." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_crew_route_summary",
    description:
      "Summarize the GPS route for a ticket or for one crew member's active ticket: approximate route miles, first/last GPS point, duration, active check-in, and site. Use for mileage/travel questions like 'how many miles has Bob driven' or 'route summary for ticket #10959'. Current GPS is ticket-scoped.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
        crewEmployeeId: { type: "number" },
        crewMemberName: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_logged_miles",
    description:
      "Return mileage logged for a visible ticket: starting/ending odometer difference when captured, approximate GPS trail miles, first/last GPS point, duration, site, and lifecycle timing. Use for field questions like 'how many miles did I log for ticket #10959' or office questions about ticket mileage. Scoped server-side, including field employees' own assigned/crew tickets.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
      },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_map_origin",
    description:
      "Resolve the origin AskV should use for map/routing questions. Use origin=current_location with currentLatitude/currentLongitude from CURRENT DEVICE LOCATION for 'where am I' or 'from me'; use origin=shop for 'from the shop'. Returns only request-scoped current coordinates or configured vendor shop coordinates. Read-only and role scoped.",
    input_schema: {
      type: "object",
      properties: {
        origin: {
          type: "string",
          enum: ["current_location", "shop"],
          description: "Defaults to current_location. Use shop for vendor/shop-origin questions.",
        },
        currentLatitude: { type: "number", description: "Current device latitude from CURRENT DEVICE LOCATION." },
        currentLongitude: { type: "number", description: "Current device longitude from CURRENT DEVICE LOCATION." },
        accuracyMeters: { type: "number", description: "Optional GPS accuracy from CURRENT DEVICE LOCATION." },
        capturedAt: { type: "string", description: "Optional timestamp from CURRENT DEVICE LOCATION." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_route_eta",
    description:
      "Estimate Mapbox driving road miles and ETA from current location or vendor shop to a visible ticket's site. Use for 'how far to ticket #10959', 'ETA to ticket #10959', 'route from the shop to ticket #10959', or 'how much time will it take from my current location to ticket #10959'. For current-location questions, pass currentLatitude/currentLongitude from CURRENT DEVICE LOCATION.",
    input_schema: {
      type: "object",
      properties: {
        origin: {
          type: "string",
          enum: ["current_location", "shop"],
          description: "Defaults to current_location. Use shop for vendor/shop-origin questions.",
        },
        currentLatitude: { type: "number", description: "Current device latitude from CURRENT DEVICE LOCATION." },
        currentLongitude: { type: "number", description: "Current device longitude from CURRENT DEVICE LOCATION." },
        accuracyMeters: { type: "number", description: "Optional GPS accuracy from CURRENT DEVICE LOCATION." },
        capturedAt: { type: "string", description: "Optional timestamp from CURRENT DEVICE LOCATION." },
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
      },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "query_ticket_mileage_audit",
    description:
      "Compare ticket mileage captured by VNDRLY against expected Mapbox road miles when an origin is available. Returns odometer miles, GPS trail miles, expected road miles from current location or shop to the ticket site, and variance. Use for 'how many miles did I log', 'did this mileage look reasonable', or 'compare logged miles to route miles for ticket #10959'.",
    input_schema: {
      type: "object",
      properties: {
        origin: {
          type: "string",
          enum: ["current_location", "shop"],
          description: "Optional. Use shop for expected shop-to-site road miles, current_location for current device to site.",
        },
        currentLatitude: { type: "number", description: "Current device latitude from CURRENT DEVICE LOCATION." },
        currentLongitude: { type: "number", description: "Current device longitude from CURRENT DEVICE LOCATION." },
        accuracyMeters: { type: "number", description: "Optional GPS accuracy from CURRENT DEVICE LOCATION." },
        capturedAt: { type: "string", description: "Optional timestamp from CURRENT DEVICE LOCATION." },
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
      },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "estimate_driving_route",
    description:
      "Estimate driving miles and ETA to a visible ticket or site location using Mapbox. Use for ticket/map questions like 'how many miles to my next ticket', 'how long to ticket #10959', 'route from the shop to this site', or 'am I close enough to check in'. Use origin=current_location with currentLatitude/currentLongitude from CURRENT DEVICE LOCATION, or origin=shop to route from the caller's vendor shop coordinates when configured. If ticketId/siteId is omitted, field employees get their next assigned scheduled/open ticket when one is visible.",
    input_schema: {
      type: "object",
      properties: {
        origin: {
          type: "string",
          enum: ["current_location", "shop"],
          description: "Defaults to current_location. Use shop for vendor/shop-origin questions.",
        },
        currentLatitude: { type: "number", description: "Current device latitude from CURRENT DEVICE LOCATION." },
        currentLongitude: { type: "number", description: "Current device longitude from CURRENT DEVICE LOCATION." },
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959. Optional when asking for next assigned ticket." },
        siteId: { type: "number", description: "Site location id when routing directly to a site." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "query_hotlist_jobs",
    description: "Open hotlist marketplace jobs visible to the caller.",
    input_schema: {
      type: "object",
      properties: { limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_hotlist_bids",
    description: "Vendor's hotlist bids with job titles and status.",
    input_schema: {
      type: "object",
      properties: { limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_vendor_catalog",
    description: "Vendor work-type catalog with unit pricing.",
    input_schema: {
      type: "object",
      properties: { vendorId: { type: "number" }, limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_partner_approvals",
    description: "Partner-vendor work type approval rows in scope.",
    input_schema: {
      type: "object",
      properties: { limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_certifications",
    description: "Employee certifications expiring within N days.",
    input_schema: {
      type: "object",
      properties: { expiringWithinDays: { type: "number" }, limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_org_contacts",
    description: "Find org contacts by company role pill (default HSE / Safety Officer).",
    input_schema: {
      type: "object",
      properties: { role: { type: "string" }, limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_flagged_tickets",
    description: "Open ticket flags awaiting review.",
    input_schema: {
      type: "object",
      properties: { limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "lookup_ticket_payment_status",
    description: "Payment/disbursement status for one ticket.",
    input_schema: {
      type: "object",
      properties: { ticketId: { type: "number" } },
      required: ["ticketId"],
      additionalProperties: false,
    },
  },
  {
    name: "lookup_accounting_connection",
    description: "QuickBooks / OpenAccountant connection status for vendor.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "query_active_visitors",
    description: "Guests currently checked in at sites (no check-out yet). For a vendor this lists only visitors the vendor hosts, never everyone on site at a gate it staffs; for that use query_gate_change_over or query_gate_log.",
    input_schema: {
      type: "object",
      properties: { siteId: { type: "number" }, limit: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "query_gate_report",
    description: "Authorized Gate Log snapshot combining visitor entries and employee ticket check-ins. This is the office report, not the Gate activity card: coverage.recordScope states which records the caller's company is shown, so report zero entries as zero within that scope and use query_gate_log for crossings at a gate. Defaults to seven days, maximum 31 days, half-open overlap [from,to). Totals cover the entire filtered snapshot; rows are paginated: use snapshotId and nextOffset to continue. Identities mean employee IDs or guest sessions, not deduplicated people. Visitor categories reflect explicit staff entries only; legacy missing categories remain unclassified. Security screening is not recorded. Never infer roles from purpose text or claim their absence from missing evidence. Employee check-ins represent routine vendor work.",
    input_schema: {
      type: "object",
      properties: {
        from: { type: "string", description: "ISO timestamp with timezone" },
        to: { type: "string", description: "Exclusive ISO timestamp with timezone" },
        siteLocationId: { type: "number" }, partnerId: { type: "number" },
        company: { type: "string" }, purpose: { type: "string" },
        category: { type: "string", enum: ["all", "routine_vendor_work", "unclassified", "visitor", "partner_admin", "vendor_admin"] },
        recordKind: { type: "string", enum: ["all", "visitor", "employee_checkin"], description: "Filter visitor records independently of unrecorded historical roles" },
        snapshotId: { type: "string" }, offset: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_stock_quote",
    description:
      "Returns the latest US equity quote for a ticker symbol. Use for questions like 'what is Exxon trading at?' — pass symbol XOM (not the company name). Finnhub is preferred when FINNHUB_API_KEY is set (near real-time); otherwise falls back to Alpha Vantage end-of-day GLOBAL_QUOTE. Available to all signed-in users; not scoped to org data.",
    input_schema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "US stock ticker, e.g. XOM (Exxon Mobil), CVX, COP.",
        },
      },
      required: ["symbol"],
      additionalProperties: false,
    },
  },
  {
    name: "get_crude_oil_price",
    description:
      "Returns the latest published West Texas Intermediate (WTI) light sweet crude price in USD per barrel using the same EIA daily spot feed as the market ticker, with Alpha Vantage as an alternate. Use for 'price of a barrel of crude', 'light sweet crude', 'WTI price', 'oil price today'. Call this tool rather than claiming you cannot access prices. State the returned observation date and that it is a daily spot price, not a live NYMEX futures tick. Weekly/monthly snapshots use Alpha Vantage.",
    input_schema: {
      type: "object",
      properties: {
        interval: {
          type: "string",
          enum: ["daily", "weekly", "monthly"],
          description: "Defaults to daily (most recent trading day).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "mark_notifications_read",
    description:
      "Marks one notification or all unread notifications as read for the signed-in user. Resolve the exact single notification or all-unread selection first; ask only if ambiguous. For a clear request, first call this tool with confirmed:false and the exact selection to register the server pending preview before asking for approval. This first call saves nothing. Show the preview, ask for a later explicit Confirm or Cancel, then reuse the same prepared selection. The server supplies confirmation authority; never treat target selection or the original request as approval.",
    input_schema: {
      type: "object",
      properties: {
        notificationId: { type: "number", description: "Mark a single notification read by id." },
        markAll: {
          type: "boolean",
          description: "When true (default if notificationId omitted), mark every unread notification read.",
        },
        confirmed: { type: "boolean", description: "Use false when registering the pending preview; reuse prepared arguments after later explicit Confirm. This model field never grants server execution authority." },
      },
      required: ["confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "schedule_ticket_crew",
    description:
      "Schedules one active crew member onto a ticket using the same server workflow as the ticket Schedule modal: scope checks, conflict detection, certification checks, schedule reminders, and crew notifications. Resolve the exact ticket, crew member and concrete scheduled date/time first; ask only if ambiguous. For a clear request, first call with confirmed:false to register the server pending preview before asking for a later explicit Confirm or Cancel; reuse the exact prepared arguments afterward. The original request is not approval. If the tool returns requiresConfirm/conflicts, summarize the conflict and ask before re-calling with force:true.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
        crewEmployeeId: { type: "number", description: "Optional exact vendor_people crew employee id when known." },
        crewMemberName: { type: "string", description: "Crew member name or email to resolve on the ticket vendor's active roster." },
        scheduledStartAt: { type: "string", description: "Exact ISO timestamp for the start time after resolving relative language like tomorrow 8am." },
        scheduledDurationMinutes: { type: "number", description: "Optional duration in minutes. Omit/null when unknown." },
        warningKinds: {
          type: "array",
          items: { type: "string", enum: ["3d", "2d", "1d", "12h", "4h", "1h", "start"] },
          description: "Optional reminder offsets. Defaults to 1d, 12h, and 1h.",
        },
        force: { type: "boolean", description: "Only true after the user confirms they want to override returned scheduling conflicts." },
        confirmed: { type: "boolean", description: "Use false when registering the pending preview; the server supplies authority only after later explicit Confirm of the exact prepared ticket, crew and start time." },
      },
      required: ["ticketId", "scheduledStartAt", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "set_ticket_flag",
    description:
      "Flags or clears a flag on a ticket using the same server workflow as the Flagged tab: ticket access checks, terminal-ticket protection, and flag notifications. Resolve the exact ticket and flag/unflag selection first; ask only if ambiguous. For a clear request, first call with confirmed:false to register the server pending preview before asking for a later explicit Confirm or Cancel; reuse the exact prepared arguments afterward. The original request is not approval.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
        flagged: { type: "boolean", description: "true to flag the ticket; false to clear the active flag." },
        reason: { type: "string", description: "Optional reason for a new flag. Keep concise; ignored when clearing a flag." },
        confirmed: { type: "boolean", description: "Use false when registering the pending preview; the server supplies authority only after later explicit Confirm of the exact prepared flag action." },
      },
      required: ["ticketId", "flagged", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "post_ticket_comment",
    description:
      "Posts a text comment into a ticket's Crew Comms/comments thread and notifies ticket participants. Resolve the exact ticket and message text first; ask only if ambiguous. For a clear request, first call with confirmed:false to register the server pending preview before asking for a later explicit Confirm or Cancel; reuse the exact prepared arguments afterward. The original request is not approval or proof of message delivery.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number", description: "Ticket number/id, e.g. 10959." },
        content: { type: "string", description: "Exact comment text to post." },
        confirmed: { type: "boolean", description: "Use false when registering the pending preview; the server supplies authority only after later explicit Confirm of the exact prepared ticket and message." },
      },
      required: ["ticketId", "content", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "search_gate_history",
    description:
      "Search authorized Gate history by any combination of visitor name, company, normalized plate, plate state, site, date range, or active status. Returns only visits visible to the signed-in Gatekeeper account, including the recorded attendant when available.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        firstName: { type: "string" },
        lastName: { type: "string" },
        company: { type: "string" },
        vehiclePlate: { type: "string" },
        plateState: { type: "string" },
        siteLocationId: { type: "number" },
        from: { type: "string", description: "ISO date or timestamp lower bound." },
        to: { type: "string", description: "ISO date or timestamp upper bound." },
        activeOnly: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "resolve_gate_check_in",
    description:
      "Resolve an authorized Gate check-in candidate from partial name, company, plate, state, or current-site clues. Returns a client-side draft with field provenance and at most one clarification. Never submits a visit.",
    input_schema: {
      type: "object",
      properties: {
        firstName: { type: "string" },
        lastName: { type: "string" },
        company: { type: "string" },
        vehiclePlate: { type: "string" },
        plateState: { type: "string" },
        purpose: { type: "string" },
        notes: { type: "string" },
        expectedDurationMinutes: { type: "number" },
        siteLocationId: { type: "number" },
        hostType: { type: "string", enum: ["partner", "vendor"] },
        hostPartnerId: { type: "number" },
        hostVendorId: { type: "number" },
        gateStationId: { type: "string", format: "uuid", description: "Exact authorized Gate location explicitly selected by the user; optional." },
        destinationId: { type: "string", format: "uuid", description: "Exact named destination from current authorized Gate topology." },
        destinationGateId: { type: "string", format: "uuid", description: "Exact inner Gate destination from current authorized topology. Choose only one destination." },
        entryCategory: { type: "string", enum: ["visitor", "routine_vendor_work", "partner_admin", "vendor_admin"] },
        latitude: { type: "number" },
        longitude: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "prepare_visitor_check_in",
    description:
      "Validate a visitor check-in draft without saving. Ask only for fields returned as missing. Collect first name, last name, company, vehicle tag and issuing state. Put all other supplied details into notes as separate bullet lines, append without overwriting existing notes and never invent details. Do not collect purpose or duration as separate form fields. The gate site supplies its host. If a supplied plate needs a state under the current policy, the tool reports it.",
    input_schema: {
      type: "object",
      properties: {
        firstName: { type: "string" },
        lastName: { type: "string" },
        company: { type: "string" },
        vehiclePlate: { type: "string" },
        plateState: { type: "string" },
        notes: { type: "string", description: "All supplied non-identity details as separate bullet lines. Preserve wording; append existing notes without duplication. Never infer omitted details." },
        siteLocationId: { type: "number" },
        hostType: { type: "string", enum: ["partner", "vendor"] },
        hostPartnerId: { type: "number", description: "Exact partner host chosen from this site context." },
        hostVendorId: { type: "number", description: "Exact assigned vendor host selected by the user." },
        platePhotoUrl: { type: "string" }, vehiclePhotoUrl: { type: "string" },
        gateStationId: { type: "string", format: "uuid", description: "Exact authorized Gate location explicitly selected by the user; optional." },
        destinationId: { type: "string", format: "uuid", description: "Exact named destination from current authorized Gate topology." },
        destinationGateId: { type: "string", format: "uuid", description: "Exact inner Gate destination from current authorized topology. Choose only one destination." },
        entryCategory: { type: "string", enum: ["visitor", "routine_vendor_work", "partner_admin", "vendor_admin"] },
        latitude: { type: "number" },
        longitude: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "confirm_visitor_check_in",
    description:
      "Use the exact current visitor check-in draft, including its saved photo evidence. In Gate check-in focus, one explicit spoken submit authorizes this call without another confirmation round. Outside focus, stage the action and obtain confirmation. The server binds approval to the saved user turn.",
    input_schema: {
      type: "object",
      properties: {
        firstName: { type: "string" },
        lastName: { type: "string" },
        company: { type: "string" },
        vehiclePlate: { type: "string" },
        plateState: { type: "string" },
        notes: { type: "string", description: "All supplied non-identity details as separate bullet lines. Preserve wording; append existing notes without duplication. Never infer omitted details." },
        siteLocationId: { type: "number" },
        hostType: { type: "string", enum: ["partner", "vendor"] },
        hostPartnerId: { type: "number", description: "Exact partner host chosen from this site context." },
        hostVendorId: { type: "number", description: "Exact assigned vendor host selected by the user." },
        platePhotoUrl: { type: "string" }, vehiclePhotoUrl: { type: "string" },
        gateCapture: {
          type: "object",
          properties: {
            images: {
              type: "array", maxItems: 12,
              items: {
                type: "object",
                properties: {
                  objectPath: { type: "string", pattern: "^/objects/uploads/[0-9a-f-]{36}$" },
                  originalPath: { type: "string", pattern: "^/objects/uploads/[0-9a-f-]{36}$" },
                  kind: { type: "string", enum: ["plate", "vehicle", "crop"] },
                  capturedAt: { type: "string", format: "date-time" },
                },
                required: ["objectPath", "originalPath", "kind", "capturedAt"],
                additionalProperties: false,
              },
            },
            arrivalRunId: { type: "string", format: "uuid" },
          },
          additionalProperties: false,
        },
        gateStationId: { type: "string", format: "uuid", description: "Exact authorized Gate location explicitly selected by the user; optional." },
        destinationId: { type: "string", format: "uuid", description: "Exact named destination from current authorized Gate topology." },
        destinationGateId: { type: "string", format: "uuid", description: "Exact inner Gate destination from current authorized topology. Choose only one destination." },
        entryCategory: { type: "string", enum: ["visitor", "routine_vendor_work", "partner_admin", "vendor_admin"] },
        latitude: { type: "number" },
        longitude: { type: "number" },
        idempotencyKey: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["firstName", "lastName", "siteLocationId"],
      additionalProperties: false,
    },
  },
  {
    name: "find_active_visitors",
    description: "Find active (not checked out) visitors by name, plate, company, or site for check-out disambiguation.",
    input_schema: {
      type: "object",
      properties: {
        query: { type: "string" },
        siteLocationId: { type: "number" },
        vehiclePlate: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "prepare_visitor_check_out",
    description: "Match active visits for check-out and report whether confirmation or a short choice is needed.",
    input_schema: {
      type: "object",
      properties: {
        visitId: { type: "number" },
        query: { type: "string" },
        siteLocationId: { type: "number" },
        notes: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "confirm_visitor_check_out",
    description: "Use the exact resolved active visit for check-out. In a voice session, call once to stage the action, then read it back for one spoken confirmation. The server automatically submits when the user confirms.",
    input_schema: {
      type: "object",
      properties: {
        visitId: { type: "number" },
        firstName: { type: "string" },
        lastName: { type: "string" },
        vehiclePlate: { type: "string" },
        notes: { type: "string" },
        gateStationId: { type: "string", format: "uuid", description: "Exact authorized Gate location explicitly selected by the user; optional." },
        latitude: { type: "number" },
        longitude: { type: "number" },
        idempotencyKey: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["visitId"],
      additionalProperties: false,
    },
  },
  {
    name: "start_paid_travel",
    description: "Start the signed-in worker's paid-travel work session for an assigned Gate shift. An explicit command such as 'start my day' is confirmation. Ask only for a missing gate or shift.",
    input_schema: { type: "object", properties: {
      stationId: { type: "string" }, workHubShiftId: { type: "string" }, idempotencyKey: { type: "string" },
      locationSharingActive: { type: "boolean" }, startLatitude: { type: "number" }, startLongitude: { type: "number" }, confirmed: { type: "boolean" },
    }, required: ["stationId", "workHubShiftId", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "assume_gate_shift",
    description: "Assume duty at a Gate station without replacing other on-duty workers. Use an explicit 'assume shift' or on-site start command as confirmation.",
    input_schema: { type: "object", properties: {
      stationId: { type: "string" }, workHubShiftId: { type: "string" }, workSessionId: { type: "string" }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" },
    }, required: ["stationId", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "set_gate_coverage_status",
    description: "For an authorized supervisor or admin, activate, pause until a date, pause indefinitely, or close a Gate staffing requirement. Requires the gate, mode, reason, and an explicit command.",
    input_schema: { type: "object", properties: {
      stationId: { type: "string" }, mode: { type: "string", enum: ["active", "paused_until", "paused_indefinitely", "closed"] }, pausedUntil: { type: "string" }, reason: { type: "string" }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" },
    }, required: ["stationId", "mode", "reason", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "admit_gate_visit",
    description: "Admit an exact Gate visit that is awaiting admission at the gatekeeper's current operating gate (the Gate page's Admit action). Read find_active_visitors or query_active_visitors first for the visit ID and its pending admission status. Requires an explicit command; never admits a visit that is not pending.",
    input_schema: { type: "object", properties: { visitId: { type: "number" }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" } }, required: ["visitId", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "recover_gate_watch",
    description: "For a Gate supervisor, emergency-recover a stuck or abandoned watch (the Supervisor card's recovery action). Read query_gate_change_over for the exact current shift ID and query_gate_recovery_operators before naming a replacement. Requires the reason or resolution and an explicit command; the supervisor acknowledges, and an assigned replacement is never recorded as having reviewed notes, signed in or started paid time. Not a normal handoff.",
    input_schema: { type: "object", properties: {
      stationId: { type: "string", format: "uuid" }, expectedShiftId: { type: "string", format: "uuid" }, reason: { type: "string", maxLength: 2000 }, targetMembershipId: { type: "integer", minimum: 1 }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" },
    }, required: ["stationId", "expectedShiftId", "reason", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "deliver_gate_report",
    description: "Email a secure Gate History or Shift Notes report link to selected eligible VNDRLY recipients. Uses the same filters and authorization as the page and never accepts free-text email addresses.",
    input_schema: { type: "object", properties: {
      recipientUserIds: { type: "array", items: { type: "number" } }, reportKind: { type: "string", enum: ["history", "shift_notes"] }, format: { type: "string", enum: ["pdf", "excel", "word"] }, filters: {"type":"object","properties":{"siteId":{"type":"integer","minimum":1},"siteIds":{"type":"array","items":{"type":"integer","minimum":1},"minItems":1,"maxItems":100},"stationId":{"type":"string","format":"uuid"},"range":{"type":"string","enum":["current_shift","previous_shift","24h","7d","14d","30d","90d","1y"]},"recordType":{"type":"string","enum":["all","arrivals","check_ins","check_outs","on_site","visitors_on_site","employees_on_site","vehicles_on_site","pending","needs_review","flagged"]},"search":{"type":"string","maxLength":200}},"required":["siteId","range","recordType"],"additionalProperties":false}, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" },
    }, required: ["recipientUserIds", "reportKind", "format", "filters", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "reconcile_stale_gate_visit",
    description: "Mark a reviewed stale Gate visit as confirmed no longer on site, with a required reason and audit trail.",
    input_schema: { type: "object", properties: { visitId: { type: "number" }, reason: { type: "string" }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" } }, required: ["visitId", "reason", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "reverse_gate_reconciliation",
    description: "For a Gate supervisor or admin, reverse a specific stale-visit reconciliation with a required reason and audit trail.",
    input_schema: { type: "object", properties: { visitId: { type: "number" }, reconciliationId: { type: "string" }, reason: { type: "string" }, idempotencyKey: { type: "string" }, confirmed: { type: "boolean" } }, required: ["visitId", "reconciliationId", "reason", "idempotencyKey", "confirmed"], additionalProperties: false },
  },
  {
    name: "set_ticket_lifecycle",
    description:
      "Mark a ticket en_route, on_location, on_site, work_complete, or off_site using existing ticket lifecycle rules. High-impact close-for-review is a different tool.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
        phase: {
          type: "string",
          enum: ["en_route", "on_location", "on_site", "work_complete", "off_site"],
        },
        latitude: { type: "number" },
        longitude: { type: "number" },
        idempotencyKey: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["ticketId", "phase"],
      additionalProperties: false,
    },
  },
  {
    name: "close_ticket_for_review",
    description: "Close a ticket for review after spoken confirmation. Pass confirmed:true only after the user confirms the exact ticket.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
        latitude: { type: "number" }, longitude: { type: "number" }, endingMileage: { type: "number" },
        idempotencyKey: { type: "string" },
        confirmed: { type: "boolean" },
      },
      required: ["ticketId", "confirmed"],
      additionalProperties: false,
    },
  },
  {
    name: "draft_safety_report",
    description:
      "Create a safety-report draft from dictated facts. Does not submit the final safety workflow. Ask for missing site, title, and event type.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        eventType: { type: "string" },
        siteLocationId: { type: "number" },
        ticketId: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "open_screen",
    description: "Open a permitted VNDRLY page on the user's current device. Product destinations: Work Hub is work-hub, SiteCom is gate, VNDRLY/U is vndrly-u, Equipment & Tracking is equipment-tracking, and the searchable registry is workflows. Use these product destinations instead of Admin. For an exact VNDRLY/U item, pass subjectType (course, bundle, assignment, training, checklist or library) and its exact string itemId from a read. For exact Equipment & Tracking, pass the equipment UUID in itemId. SiteCom is the consolidated product page; gate-dashboard and gate both open it. Map is gate-map, Site Log gate-log, Calendar work-hub-calendar. For 'open/show [site or gate name]', use gate-dashboard (or gate-map when a map is requested) and pass the spoken name in query. The server resolves partial names, partner/site/gate combinations and minor spelling differences against the current account's authorized gates. Do not require exact display wording, guess record IDs or say a site is absent before this lookup. Limited speech ambiguity such as San/Sand is supported. A genuinely ambiguous match returns candidate gates with href links: render these as clickable Markdown choices and ask one clarification. Preserve numbers exactly. Never use a fuzzy name match as authority for a mutation; resolve and confirm the exact record first. The client performs navigation and the destination checks access. Other native screens include fleet, fleet-log, fleet-map, company-operations, work-hub-attention, work-hub-safety and work-hub-my-work. Opening a page never changes its records. work-hub-stash is John’s private shelved-feature page, server-restricted to john@elerick.com. Open it only when John explicitly asks for his stash; never proactively offer or open it.",
    input_schema: {
      type: "object",
      properties: {
        screen: { type: "string" },
        siteId: { type: "integer", minimum: 1, description: "Optional exact authorized Gate site ID; prefer query for a spoken site name." },
        stationId: { type: "string", format: "uuid", description: "Optional exact authorized gate ID at siteId; prefer query for a spoken gate name." },
        staffUserId: { type: "integer", minimum: 1, description: "Gate Map: exact staff user ID from query_gate_coverage_map. Reveals and focuses the same current shared location as Reveal Staff." },
        staffDeviceId: { type:"string", maxLength:100, description:"Gate Map: optional exact device ID returned for this staff member by authorized coverage. Omit to use their newest permitted real report. Never invent a device." },
        equipmentId: { type: "string", format: "uuid", description: "Gate Map: exact equipment ID from query_map_equipment. Reveals and focuses its recorded location; preserve freshness." },
        reveal: { type: "string", enum: ["staff", "equipment"], description: "Gate Map: show all available staff or tracked equipment locations when no individual target is supplied." },
        from: { type: "string", description: "Gate Log time-window start as an ISO timestamp with timezone." },
        to: { type: "string", description: "Gate Log exclusive time-window end as an ISO timestamp with timezone." },
        range: { type: "string", enum: ["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y", "custom"] },
        recordType: { type: "string", enum: ["all", "check_ins", "check_outs", "on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site", "pending", "needs_review", "flagged"] },
        search: { type: "string", maxLength: 200 },
        page: { type: "integer", minimum: 1, maximum: 1000, description: "Gate Log records page, starting at 1. Preserve current filters when requesting the next page." },
        id: { type: "number" },
        subjectType: { type: "string", enum: ["asset", "task", "meeting", "file", "document", "announcement", "message", "note", "form", "transcript"] },
        itemId: { type: "string", format: "uuid", description: "Exact authorized item UUID; use document for a managed file-library document ID and file for a legacy finalized file ID." },
        query: { type: "string", description: "For gate-dashboard/gate-map, the user's natural site or gate name, including partial names. For Work Hub search, the search text." },
        start: { type: "string" },
        end: { type: "string" },
        types: { type: "array", items: { type: "string", enum: ["asset", "task", "meeting", "file", "announcement", "message", "note", "form", "transcript"] } },
      },
      required: ["screen"],
      additionalProperties: false,
    },
  },
  {
    name: "select_tool_pack",
    description: "Load the permitted tools needed for the next task. Use gate for visits, gate_notes for shift notes and direct Gate traffic queries, locations for Reveal Staff/Equipment, maps and distance, tickets for field work, safety for incident workflows, onboarding for setup, operations for crew/site status, finance/reports for reads, finance_actions for confirmed billing changes, catalog/marketplace for services and offers, market for prices. Fleet has fleet, fleet_cargo, fleet_maintenance and fleet_commercial packs. Work Hub has collaboration, tasks, scheduling, calls, meetings, files and administration. Use training for VNDRLY/U catalog, enrollment, credentials and learner activity; assets for Equipment & Tracking and custody, workforce for coverage, trips for recorded trips, accounts for invitations/subscriptions/displays, notifications for read state, or auto for this screen. This changes the tools available on the next reasoning step; it does not navigate, execute a domain action, or grant permissions. Select the appropriate pack rather than claiming an unavailable workflow is impossible.",
    input_schema: {
      type: "object",
      properties: { workflow: { type: "string", enum: ["auto", "gate", "gate_notes", "locations", "tickets", "safety", "onboarding", "operations", "finance", "reports", "catalog", "marketplace", "market", "fleet", "fleet_cargo", "fleet_maintenance", "fleet_commercial", "finance_actions", "notifications", "assets", "workforce", "trips", "accounts", "collaboration", "tasks", "training", "scheduling", "calls", "meetings", "files", "administration", "workday", "device_capture", "workflow_navigation", "gate_recovery", "work_hub_command"] } },
      required: ["workflow"],
      additionalProperties: false,
    },
  },
  {
    name: "focus_control",
    description: "Client capability: focus an available control on the current or just-opened screen. Use open_screen first when needed. Gate check-in controlId values: vehiclePlate, firstName, lastName, company. The Gate page shows one card at a time: gateEntry shows the check-in form; gateLog shows the Gate log; gateLogCheckedIn and gateLogCheckedOut show the corresponding Gate log tab; pending inner-gate arrivals are shown in Checked In at the assigned gate; gateLogSearch focuses the Gate log search. Work Hub dashboard: search. Work Hub tasks/managed crews: taskTitle, taskInstructions, assigneeSearch; these open the existing create task form only for users with access. When the CURRENT PAGE lists pageControls (the native iOS Gate Map and Gate Log list every card's controls there), use those ids and pass value: a choice takes one of its options; a toggle takes on or off (omit to flip); a text control takes the text it names; a native button or link takes no value. Web button/link controls with options [\"activate\"] require value \"activate\" to execute their explicitly declared non-saving action; on web, omitting value only focuses any control (including toggles). Web field changes are available only on explicitly declared draft controls. Web controls marked saves remain refused unless explicitly registered. For an explicitly registered web form (including employee, site and poll forms) use its currently offered review action to obtain exact details and a one-use confirm:<UUID> token. Present that returned review and wait for the user explicit confirmation, then send the exact token to the currently advertised confirmation control. Review and confirmation controls can differ. Use only current options, never invent or reuse expired or consumed tokens. Cancel invalidates the review. Use recover only to reconcile an already approved unresolved operation, preserving its original identity and payload; never replace it with a new create. Distinguish a saved draft from a published poll and require a separate publication review and confirmation. Generic unregistered web saves remain refused. On the Gate Map: 'take me to X gate' is show-gate; 'directions to X' is directions-to; 'how far to X' is answered from the distance on that marker's map line; 'who is on site' is answered from Site Presence and the map's People at lines, and show-site-people shows them on the map. On the native Gate Log: site-gate, traffic-view, search, range, record-type and page change the records shown; open-record and open-arrival open details; check-out-<record> corrects a missed checkout; export-download, export-email and email-send export or email the log. Native controls marked saves change saved data: first obtain the existing bound fingerprint review, read back exactly what will be saved, wait for the user's explicit confirmation, then send value \"confirmed\" within 120 seconds; this consumes that review; never send \"confirmed\" otherwise. The tool result says whether it happened. Shift and On Call are changed only with set_my_shift_status and set_my_on_call_status. Without pageControls, focusing does not fill or submit a form.",
    input_schema: {
      type: "object",
      properties: {
        controlId: { type: "string" },
        value: { type: "string", description: "Optional setting for a pageControls control: an option, on/off, text, or \"confirmed\" for a confirmed save." },
      },
      required: ["controlId"],
      additionalProperties: false,
    },
  },
  {
    name: "prefill_draft",
    description: "Client capability: prefill a draft form without saving or bypassing validation. For gate-create, use open_screen gate-map if needed, then prefill_draft with JSON values containing siteId, name, latitude, longitude, or address. For a new SiteCom site use createSite:true, partnerId from the displayed connected partner options, siteName, address, latitude, longitude, and name for the gate. New sites require actual coordinates; postal address is optional and must never be invented. The visible Gate Map administration form validates site access and reports missing fields; coordinates or address are alternatives. For an explicit user create-and-start request use the dedicated currently offered create-and-start-checkins control with exact prepared fields; no extra approval loop applies to that dedicated command. Other save controls keep their current confirmation requirements. Do not claim a gate was created until its save receipt succeeds.",
    input_schema: {
      type: "object",
      properties: {
        form: { type: "string" },
        values: { type: "string", description: "JSON object of known draft fields." },
      },
      required: ["form"],
      additionalProperties: false,
    },
  },
  {
    name: "launch_camera",
    description: "Client capability: open the device camera. On the Gate form, choose whether the user requested a plate photo or a vehicle photo.",
    input_schema: {
      type: "object",
      properties: { target: { type: "string", enum: ["plate", "vehicle"] } },
      additionalProperties: false,
    },
  },
  {
    name: "launch_maps",
    description: "Client capability: open maps for a destination.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string" }, latitude: { type: "number" }, longitude: { type: "number" } },
      additionalProperties: false,
    },
  },
  {
    name: "start_ticket_entry",
    description:
      "Client capability: start photo, parts, labor, or mileage entry with known context. Ask for missing facts; do not invent them.",
    input_schema: {
      type: "object",
      properties: {
        ticketId: { type: "number" },
        kind: { type: "string", enum: ["photo", "parts", "labor", "mileage"] },
      },
      required: ["kind"],
      additionalProperties: false,
    },
  },
  {
    name: "deep_link_to",
    description:
      "Returns a URL the user can navigate to in this web app for a given screen. When the user says 'take me to', 'just take me', 'open the X list', or 'go to' a screen, you MUST call this tool this turn. Do not reply with only a hand-written markdown path. Use this instead of describing 'click X then Y' when a single link will do. Detail screens (ticket-detail, vendor-detail, partner-detail, invoice-detail, vendor-analytics, partner-analytics, crew-replay) require `id`. Field-employee onboarding requires the invite `token`. For Reports, pass reportCard (e.g. salesTaxByState) and optional reportPreset (ytd, this_year, …) plus highlightState (e.g. TX) to open the matching card scrolled into view.",
    input_schema: {
      type: "object",
      properties: {
        screen: {
          type: "string",
          enum: [...DEEP_LINK_SCREENS],
        },
        id: { type: "number", description: "Required for detail screens (e.g. ticket-detail, vendor-analytics, partner-analytics, crew-replay)." },
        subjectType: { type: "string", enum: ["asset", "task", "meeting", "file", "document", "announcement", "message", "note", "form", "transcript"] },
        itemId: { type: "string", description: "Exact Work Hub UUID returned by an authorized read; required for work-hub-item." },
        query: { type: "string" },
        start: { type: "string" },
        end: { type: "string" },
        types: { type: "array", items: { type: "string" } },
        token: { type: "string", description: "Required for onboarding-field — the invite token from the email link." },
        step: { type: "string", description: "Optional ?step= query for onboarding deep-links." },
        reportCard: {
          type: "string",
          enum: ["salesTaxByState", "accountingExport"],
          description: "When screen is reports, scroll to this report card with a period preset.",
        },
        reportPreset: {
          type: "string",
          enum: ["this_month", "last_month", "this_quarter", "last_quarter", "this_year", "last_year", "ytd"],
          description: "Period for report deep links. Defaults to ytd.",
        },
        highlightState: {
          type: "string",
          description: "Optional two-letter state to highlight on salesTaxByState (e.g. TX).",
        },
      },
      required: ["screen"],
      additionalProperties: false,
    },
  },
];
