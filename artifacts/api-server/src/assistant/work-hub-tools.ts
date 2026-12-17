import { TRAINING_TOOL_ENTRIES } from "./training-tools";
import { EQUIPMENT_TOOL_ENTRIES } from "./equipment-tools";
import { NATIVE_OPERATIONS_TOOL_ENTRIES, GATE_READ_TOOL_NAMES } from "./native-operations-tools";
import { assistantPayloadSchemas } from "../work-hub/assistant-payload-schemas";
import { WORK_HUB_AVAILABILITY_TOOLS } from "./work-hub-availability-tools";
import { AWAY_RESPONDER_TOOLS } from "./away-responder-tools";
import type { Anthropic } from "@workspace/integrations-anthropic-ai/sdk";
import { WORK_HUB_CONTEXT_KINDS } from "@workspace/api-zod";
import { TICKET_INVOICE_PREPARATION_TOOL } from "./ticket-invoice-preparation-tools";
import { CALENDAR_RESCHEDULE_TOOLS } from "./calendar-reschedule-tools";
import { CALENDAR_RESPONSE_TOOLS } from "./calendar-response-tools";
import { TICKET_INVOICE_CANDIDATES_TOOL } from "./ticket-invoice-candidates-tools";

export const WORK_HUB_TOOL_FAMILIES = [
  "command",
  "collaboration",
  "tasks",
  "scheduling",
  "calls",
  "meetings",
  "files",
  "finance",
  "administration",
] as const;

export type WorkHubToolFamily = (typeof WORK_HUB_TOOL_FAMILIES)[number];

type JsonSchema = Anthropic.Tool["input_schema"];
type Entry = Readonly<{
  tool: Anthropic.Tool;
  family: WorkHubToolFamily;
  mutating: boolean;
  companyAdminOnly?: boolean;
}>;

const text = (description?: string) => ({
  type: "string",
  ...(description ? { description } : {}),
});
const identifier = (description?: string) => text(description);
const nullableVersion = { anyOf: [{ type: "number" }, { type: "null" }] };
const owner = {
  type: "object",
  properties: {
    type: { type: "string", enum: ["vendor", "partner"] },
    id: { type: "number" },
  },
  required: ["type", "id"],
  additionalProperties: false,
};
const context = {
  type: "object",
  properties: {
    kind: {
      type: "string",
      enum: [...WORK_HUB_CONTEXT_KINDS],
    },
    id: { anyOf: [{ type: "number" }, { type: "string" }] },
  },
  required: ["kind", "id"],
  additionalProperties: false,
};
const gateLocation = { type: "object", properties: {
  id: identifier(), version: { type: "integer" }, siteId: { type: "integer" }, name: text(), latitude: { type: "number" }, longitude: { type: "number" }, geofenceRadiusM: { type: "integer" }, active: { type: "boolean" },
}, required: ["siteId", "name", "latitude", "longitude", "geofenceRadiusM", "active"], additionalProperties: false };
const fileReservationProperties = { documentId: identifier(), scope: { type: "string", enum: ["personal", "company", "channel"] }, channelId: identifier(), fileName: text(), contentType: text(), byteSize: { type: "integer" }, checksumSha256: text() };

function schema(
  properties: Record<string, unknown> = {},
  required: string[] = [],
): JsonSchema {
  return {
    type: "object",
    properties,
    ...(required.length ? { required } : {}),
    additionalProperties: false,
  };
}

function writeSchema(
  properties: Record<string, unknown> = {},
  required: string[] = [],
): JsonSchema {
  return schema(
    {
      operationId: { type: "string", format: "uuid" },
      owner,
      context,
      expectedVersion: nullableVersion,
      ...properties,
    },
    ["operationId", "owner", "context", ...required],
  );
}

function read(
  name: string,
  family: WorkHubToolFamily,
  description: string,
  inputSchema: JsonSchema = schema(),
  companyAdminOnly = false,
): Entry {
  if (assistantPayloadSchemas[name]) inputSchema = { ...inputSchema, properties: { ...(inputSchema.properties as Record<string, unknown>), payload: assistantPayloadSchemas[name] } };
  return {
    tool: { name, description, input_schema: inputSchema },
    family,
    mutating: false,
    companyAdminOnly,
  };
}

function write(
  name: string,
  family: WorkHubToolFamily,
  description: string,
  inputSchema: JsonSchema,
  companyAdminOnly = false,
): Entry {
  if (assistantPayloadSchemas[name]) inputSchema = { ...inputSchema, properties: { ...(inputSchema.properties as Record<string, unknown>), payload: assistantPayloadSchemas[name] } };
  return {
    tool: { name, description, input_schema: inputSchema },
    family,
    mutating: true,
    companyAdminOnly,
  };
}

const entries: Entry[] = [
 ...EQUIPMENT_TOOL_ENTRIES,
 ...TRAINING_TOOL_ENTRIES,
 read("query_my_work_history","command","Read your historical recorded hours grouped by local Monday-start week and return chart data. Use for my hours, previous shifts, weekly comparison, graph my hours, or last two months. Defaults to the last two calendar months; optional start/end are ISO timestamps. This is history, unlike query_my_workday which returns only the current shift. Explain incomplete/open shifts and use returned chart data; never claim history is unavailable without executing this read.",schema({start:{type:"string",format:"date-time"},end:{type:"string",format:"date-time"}})),
 read("query_my_workday","command","Read your current organization-scoped shift across Fleet, Field, Gate and office. No other-worker target. Start Shift includes yard time and time between Runs. End of Day is explicit and independent of sign out; On Call remains separate."),
 write("manage_my_workday","command","Prepare your explicit Start Shift, unpaid break, return from break or End of Day. Read query_my_workday first and use its exact current shift ID (null for a new day) and IANA timezone. The server binds current worker/company and actual execution time. Requires authenticated confirmation; never start or end another worker's day, fabricate hours, driver acknowledgement, inspection, run start or GPS. Verify the operation receipt and current day afterward. Logging out never ends a shift.",schema({action:{type:"string",enum:["start_shift","start_unpaid_break","end_unpaid_break","end_shift"]},expectedShiftId:{type:["string","null"],format:"uuid"},timezone:{type:"string"}},["action","expectedShiftId","timezone"])),

 ...NATIVE_OPERATIONS_TOOL_ENTRIES.filter(entry => !GATE_READ_TOOL_NAMES.has(entry.tool.name)),
 read(WORK_HUB_AVAILABILITY_TOOLS[0].name,"scheduling",WORK_HUB_AVAILABILITY_TOOLS[0].description,WORK_HUB_AVAILABILITY_TOOLS[0].inputSchema),
 write(WORK_HUB_AVAILABILITY_TOOLS[1].name,"scheduling",WORK_HUB_AVAILABILITY_TOOLS[1].description,WORK_HUB_AVAILABILITY_TOOLS[1].inputSchema),
  read(AWAY_RESPONDER_TOOLS[0].name,"collaboration",AWAY_RESPONDER_TOOLS[0].description,{...AWAY_RESPONDER_TOOLS[0].inputSchema,type:"object"}),
  read(AWAY_RESPONDER_TOOLS[1].name,"collaboration",AWAY_RESPONDER_TOOLS[1].description,{...AWAY_RESPONDER_TOOLS[1].inputSchema,type:"object"}),
  write(AWAY_RESPONDER_TOOLS[2].name,"collaboration",AWAY_RESPONDER_TOOLS[2].description,{...AWAY_RESPONDER_TOOLS[2].inputSchema,type:"object"}),
  read(CALENDAR_RESPONSE_TOOLS[0].name,"meetings",CALENDAR_RESPONSE_TOOLS[0].description,{...CALENDAR_RESPONSE_TOOLS[0].inputSchema,type:"object"}),
  write(CALENDAR_RESPONSE_TOOLS[1].name,"meetings",CALENDAR_RESPONSE_TOOLS[1].description,{...CALENDAR_RESPONSE_TOOLS[1].inputSchema,type:"object"}),
  read(CALENDAR_RESCHEDULE_TOOLS[0].name,"meetings",CALENDAR_RESCHEDULE_TOOLS[0].description,{...CALENDAR_RESCHEDULE_TOOLS[0].inputSchema,type:"object"}),
  write(CALENDAR_RESCHEDULE_TOOLS[1].name,"meetings",CALENDAR_RESCHEDULE_TOOLS[1].description,{...CALENDAR_RESCHEDULE_TOOLS[1].inputSchema,type:"object"}),
  read(TICKET_INVOICE_CANDIDATES_TOOL.name,"finance",TICKET_INVOICE_CANDIDATES_TOOL.description,TICKET_INVOICE_CANDIDATES_TOOL.inputSchema),
  write(TICKET_INVOICE_PREPARATION_TOOL.name, "finance", TICKET_INVOICE_PREPARATION_TOOL.description, TICKET_INVOICE_PREPARATION_TOOL.inputSchema),
  read("get_work_hub_settings", "administration", "Read the caller's current account settings. Passwords, session tokens and device permissions are not editable through conversation."),
  read("get_work_hub_connections", "administration", "Read the current Microsoft connection status. Authentication and consent must be completed in Settings & Connections; never collect credentials."),
  write("set_work_hub_language", "administration", "Set the caller's preferred language after confirming the exact language.", writeSchema({ language: { type: "string", enum: ["en", "es", "pt"] } }, ["language"])),
  read("preview_work_hub_role_export", "administration", "Preview an export allowed by the caller's current dataset grants. This does not download a file; open Exports to download and share.", schema({ dataset: { type: "string", enum: ["payroll", "quickbooks-time", "assets", "staffing", "safety"] } }, ["dataset"])),
  read("get_work_hub_gate_locations", "administration", "List serviced sites or physical gates. Only current vendor organization administrators may manage these locations.", schema({ siteId: { type: "number" } })),
  read("prepare_work_hub_gate_location", "administration", "Preview exact physical gate values and obtain a server confirmation token. Show name, site, coordinates, radius, active state and current version before confirmation.", schema({ payload: gateLocation }, ["payload"])),
  write("confirm_work_hub_gate_location", "administration", "Save only the exact reviewed gate values with the preview confirmation token. Edits require payload.id and payload.version. Does not move the site wellhead.", writeSchema({ payload: gateLocation, confirmation: text() }, ["payload", "confirmation"]), true),
  read("prepare_work_hub_profile", "administration", "Read the caller's own profile and compliance status before proposing exact safe edits. Never request credentials or claim external compliance verification."),
  write("confirm_work_hub_profile", "administration", "Update only the caller's firstName, lastName, jobTitle, phone or pecExpirationDate after exact-value confirmation. A supplied PEC date is a self-reported edit, not verified compliance. Credentials and external compliance portal submission stay in the app.", writeSchema({ payload: { type: "object", properties: { firstName: text(), lastName: text(), jobTitle: text(), phone: text(), pecExpirationDate: text() }, additionalProperties: false } }, ["payload"])),
  read("get_work_hub_briefing", "command", "Get the caller''s permission-scoped Work Hub home briefing, required actions, summaries, and suggested next actions."),
  read("search_work_hub", "command", "Search authorized Work Hub messages, tasks, meetings, files, people, and activity.", schema({
    query: text("Natural-language search query."),
    start: text("Optional ISO start time."),
    end: text("Optional ISO end time."),
    types: { type: "array", items: { type: "string", enum: ["message", "note", "meeting", "transcript", "file", "task", "form", "announcement", "asset"] } },
    cursor: text("Continuation cursor returned by search."),
  }, ["query"])),
  read("get_work_hub_activity", "command", "List recent authorized Work Hub activity.", schema({
    query: text("Optional activity text filter."),
  })),

  read("find_work_hub_people", "collaboration", "Find people available to the active company by name or email.", schema({ query: text() })),
  read("list_work_hub_crews", "collaboration", "List crews visible to the caller."),
  read("get_work_hub_crew_members", "collaboration", "List the authorized members of one visible crew.", schema({ crewId: identifier() }, ["crewId"])),
  write("manage_work_hub_crew", "collaboration", "Create or update a crew after confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "update"] },
    crewId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("manage_work_hub_crew_member", "collaboration", "Add or remove a crew member after confirmation.", writeSchema({
    action: { type: "string", enum: ["add", "remove"] },
    crewId: identifier(),
    userId: { type: "number" },
    payload: { type: "object" },
  }, ["action", "crewId", "userId"])),
  read("list_work_hub_channels", "collaboration", "List channels visible to the caller.", schema({ crewId: identifier() })),
  read("list_work_hub_channel_members", "collaboration", "Read the current authorized participants of a visible channel before choosing a message destination.", schema({ channelId: identifier() }, ["channelId"])),
  write("manage_work_hub_channel", "collaboration", "Create or delete a channel after confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "delete"] },
    channelId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"]), true),
  write("manage_work_hub_channel_member", "collaboration", "Add or invite a channel member after confirmation.", writeSchema({
    action: { type: "string", enum: ["add", "invite"] },
    channelId: identifier(),
    email: text("Existing VNDRLY user's email when adding a company member."),
    userId: { type: "number" },
  }, ["action", "channelId"])),
  read("list_work_hub_messages", "collaboration", "Read authorized messages in a channel.", schema({
    channelId: identifier(),
    before: text(),
  }, ["channelId"])),
  write("send_work_hub_message", "collaboration", "Send a message to an authorized channel after showing its destination and content.", writeSchema({
    channelId: identifier(),
    body: text(),
    replyToId: identifier(),
  }, ["channelId", "body"])),
  write("manage_work_hub_message", "collaboration", "Edit or delete the caller''s authorized message after confirmation.", writeSchema({
    action: { type: "string", enum: ["edit", "delete"] },
    channelId: identifier(),
    messageId: identifier(),
    body: text(),
  }, ["action", "channelId", "messageId"])),
  write("react_work_hub_message", "collaboration", "Set the caller's reaction on an authorized message after confirmation. Use action add or remove for the exact desired state; omitted action retains legacy toggle. Read the current message version first.", writeSchema({
    channelId: identifier(),
    messageId: identifier(),
    reaction: text(),
    action: { type: "string", enum: ["add", "remove"] },
  }, ["channelId", "messageId", "reaction"])),
  write("mark_work_hub_channel_read", "collaboration", "Advance the caller''s read cursor in an authorized channel.", writeSchema({
    channelId: identifier(),
    messageId: identifier(),
  }, ["channelId"])),
  read("list_work_hub_notes", "collaboration", "List authorized channel notes.", schema({ channelId: identifier() }, ["channelId"])),
  write("manage_work_hub_note", "collaboration", "Create or update an authorized channel note after exact-content confirmation. Read channel and current note version first; author edit windows and supervisor/admin permissions remain server enforced.", writeSchema({
    action: { type: "string", enum: ["create", "update"] },
    channelId: identifier(),
    noteId: identifier(),
    payload: { type: "object", properties: { title: text(), body: text() }, required: ["title", "body"], additionalProperties: false },
  }, ["action", "channelId", "payload"])),
  write("manage_work_hub_chat", "collaboration", "Create a private chat with selected authorized participants after confirmation.", writeSchema({
    recipientUserId: { type: "number" },
    name: text(),
  }, ["recipientUserId"])),
  write("respond_work_hub_invitation", "collaboration", "Accept or decline a Work Hub invitation.", writeSchema({
    invitationId: identifier(),
    response: { type: "string", enum: ["accept", "decline"] },
  }, ["invitationId", "response"])),
  write("set_work_hub_preferences", "collaboration", "Update the caller''s Work Hub navigation, favorites, mute, or notification preferences.", writeSchema({
    payload: { type: "object" },
  }, ["payload"])),

  read("get_task_ticket_options", "tasks", "Find an existing open ticket by number and read its actual partner, site, status and vendor-offered partner service catalog. Search the returned codes and descriptions; never invent services. This does not start a ticket.", schema({ number: text(), ownerType: {type:"string",enum:["vendor","partner"]}, ownerId: {type:"integer",minimum:1} }, ["number","ownerType","ownerId"])),
  read("get_ticket_task_work", "tasks", "Read the accumulated tasks, selected services, dated worker contributions and current task versions for an existing authorized ticket. Use before adding work. This does not read or change billing lines.", schema({ ticketId: {type:"integer",minimum:1} }, ["ticketId"])),
  write("manage_task_ticket_work", "tasks", "After exact-value user confirmation, attach an existing task to an existing open ticket and selected catalog services, or record the caller's dated work contribution. Never create a ticket, fabricate hours or quantities, add charges, or complete/submit a ticket. Read ticket options and task work first for service IDs and current versions. attach payload: ticketId,serviceIds,minutesWorked:0. record payload: serviceId,workedOn YYYY-MM-DD,minutesWorked,optional quantity,notes. Attribution always records the authenticated caller.", writeSchema({ action:{type:"string",enum:["attach","record"]},taskId:{type:"string",format:"uuid"},payload:{type:"object"} }, ["action","taskId","payload","expectedVersion"])),
  read("list_work_hub_tasks", "tasks", "List permission-scoped Work Hub tasks. Returns rows, hasMore and nextCursor. Continue with nextCursor as cursor and preserve ownerOrgType, ownerOrgId, status, assigneeUserId and limit. Supply ownerOrgType and ownerOrgId together for one explicit company; this only narrows current authorized access. Use taskId to read one exact task, including its current version, before editing or completing. Never treat one page as all tasks.", schema({ ownerOrgType: { type:"string",enum:["vendor","partner"] }, ownerOrgId: { type:"integer",minimum:1 }, status: text(), assigneeUserId: { type: "integer",minimum:1 }, taskId:{type:"string",format:"uuid"}, cursor:{type:"string",format:"uuid"}, limit:{type:"integer",minimum:1,maximum:100} })),
  write("manage_work_hub_task", "tasks", "Prepare a Work Hub task action, then execute after the server-bound user confirmation. Read existing tasks first for their exact ID and current version before updates. Complete requires the user's resolution; do not invent it. Unassigned tasks have null assigneeUserId; omit or use null dueAt for no due date. No notification suppression field exists; an unassigned task has no assignment notification recipient.", writeSchema({
    action: { type: "string", enum: ["create", "update", "complete", "cancel"] },
    taskId: identifier(),
    payload: schema({
      ticket: {type:"object",properties:{ticketId:{type:"integer",minimum:1},serviceIds:{type:"array",items:{type:"integer",minimum:1},minItems:1}},required:["ticketId","serviceIds"],additionalProperties:false},
      title: {type:"string",minLength:1,maxLength:200},
      description: {anyOf:[{type:"string",maxLength:20000},{type:"null"}]},
      assigneeUserId: {anyOf:[{type:"integer",minimum:1},{type:"null"}]},
      dueAt: {anyOf:[{type:"string",format:"date-time"},{type:"null"}]},
      priority: {type:"string",enum:["low","normal","high","urgent"]},
      status: {type:"string",enum:["open","in_progress","completed","cancelled"]},
      channelId: {anyOf:[{type:"string",format:"uuid"},{type:"null"}]},
      recurrence: {description:"Canonical recurrence rule, when explicitly requested."},
      resolution: {type:"string",minLength:1,maxLength:2000},
    }),
  }, ["action", "payload"])),
  write("manage_work_hub_form_template", "tasks", "Create or assign a form template after confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "assign"] },
    templateId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("manage_work_hub_checklist_template", "tasks", "Create or assign a checklist template after confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "assign"] },
    templateId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("respond_work_hub_form", "tasks", "Submit the caller''s authorized form response after confirmation.", writeSchema({
    formId: identifier(),
    payload: { type: "object" },
  }, ["formId", "payload"])),
  write("respond_work_hub_checklist", "tasks", "Submit the caller''s authorized checklist response after confirmation.", writeSchema({
    checklistId: identifier(),
    payload: { type: "object" },
  }, ["checklistId", "payload"])),
  read("get_ticket_approval_route", "tasks", "Read a ticket's current company-scoped sign-off roles, assigned reviewers, ordered or parallel steps, proof revision/digest and saved stamps. Read before requesting or deciding an approval. Earlier revisions do not approve new proof. Never act as another reviewer or invent a signature.", schema({ ticketId: { type: "integer", minimum: 1 }, owner }, ["ticketId", "owner"])),
  read("get_ticket_preparation", "tasks", "Read the authorized ticket preparation document, exact partner catalog matches, source/service binding, coding, AFE allocations, delivery rules, required sign-off profile and validation problems. Start here before preparing a ticket. Supplier product codes, buyer service codes and GL codes are distinct; never invent or substitute them.", schema({ ticketId: { type: "integer", minimum: 1 } }, ["ticketId"])),
  write("save_ticket_preparation", "tasks", "Save reviewed ticket coding and routing after confirmation. Read get_ticket_preparation first; preserve the complete current document. payload contains fields, profile, allocations and optional serviceBinding exactly as read. Copy expectedVersion from document.version. Profile approvalRoutes can be edited only by that company's administrator; never replace the other company's roles. To save reusable vendor/partner defaults, explicitly confirm payload.saveAsPartnerDefault:true and supply expectedPartnerProfileVersion from the read (including null). Exact service binding must come from catalog matches. This saves metadata, never sends an invoice or signs for anyone. Reuse operationId on uncertain retries and read back.", writeSchema({ ticketId: { type: "integer", minimum: 1 }, payload: { type: "object" } }, ["ticketId", "payload", "expectedVersion"])),
  write("record_ticket_routing_event", "tasks", "Record an evidenced ticket routing milestone after confirmation. Read get_ticket_preparation and get_ticket_approval_route first. payload: stage, actual reference, note and amountCents (positive integer or null). expectedVersion is document.version. Do not claim delivery, receipt, customer approval or payment without actual evidence. Recording does not send anything, move money or bypass sign-offs or the canonical final ticket approval.", writeSchema({ ticketId: { type: "integer", minimum: 1 }, payload: { type: "object" } }, ["ticketId", "payload", "expectedVersion"])),
  write("manage_work_hub_approval", "tasks", "Request, approve, or reject a Work Hub approval after confirmation. Read get_ticket_approval_route first. Request payload supports subjectType:'ticket', subjectId, current subjectVersion, mode ordered/parallel and stages [{key,label,approverUserId,stampText?}]. Decide uses the exact assigned stepId; reject requires a correction comment. Only the signed-in assigned reviewer may decide, never impersonate other roles. Reuse operationId on uncertain retries and verify saved stamps afterward. Completing one role does not approve the whole ticket or invoice.", writeSchema({
    action: { type: "string", enum: ["request", "approve", "reject"] },
    approvalId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("manage_work_hub_announcement", "tasks", "Publish or acknowledge an authorized announcement after confirmation.", writeSchema({
    action: { type: "string", enum: ["publish", "acknowledge"] },
    announcementId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("manage_work_hub_shift", "tasks", "Create, claim, update, reschedule, or cancel an authorized shift after confirmation. To open or close claims on an existing future unassigned shift, use update with payload {open:boolean}, its exact current expectedVersion and owner. Cancelled or completed shifts cannot reopen. This changes planning availability, not attendance. For Gate shift creation resolve the station via query_gate_stations, use context kind gate with the site ID, and supply title, startsAt and endsAt (UTC ISO), timezone (IANA), siteLocationId, gateStationId, requiredStaffCount, workStartPolicy (on_site or paid_travel), and assigneeUserIds (empty for unassigned). Default to one required worker, on_site, and open:false as on the Calendar form unless the user requests otherwise.", writeSchema({
    action: { type: "string", enum: ["create", "claim", "update", "reschedule", "cancel"] },
    shiftId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),

  read("get_work_hub_calendar", "scheduling", "Read the authorized Work Hub calendar.", schema({
    start: text("ISO start time."),
    end: text("ISO end time."),
  }, ["start", "end"])),
  read("get_work_hub_agenda", "scheduling", "Read every authorized Calendar item for one local day.", schema({
    date: text("Local date in YYYY-MM-DD format."),
    timezone: text("IANA timezone."),
  }, ["date"])),
  read("get_work_hub_calendar_item", "scheduling", "Read one authorized shift, meeting, event, or task in full. For meeting/event, itemId is the occurrence ID returned by the calendar or meeting creation, never the parent meeting ID.", schema({
    kind: { type: "string", enum: ["shift", "event", "meeting", "task"] },
    itemId: identifier("Shift/task ID, or meeting/event occurrence ID; not the parent meeting ID."),
  }, ["kind", "itemId"])),  read("find_work_hub_meeting_times", "scheduling", "Check the authorized participants' real meetings and assigned shifts, then return privacy-safe conflicts and the earliest common openings. Use the creator's device timezone without asking unless they explicitly override it.", schema({
    participantUserIds: { type: "array", items: { type: "number" }, minItems: 1, maxItems: 100 },
    requestedStart: text("Optional requested ISO start time."),
    searchStart: text("ISO start of the search window."),
    searchEnd: text("ISO end of the search window."),
    durationMinutes: { type: "number", minimum: 5, maximum: 480, default: 30 },
    timezone: text("Creator's IANA timezone."),
    limit: { type: "number", minimum: 1, maximum: 10, default: 3 },
  }, ["participantUserIds", "searchStart", "searchEnd", "timezone"])),
  write("manage_work_hub_calendar_item", "scheduling", "Create, update, reschedule, or cancel one authorized Calendar shift, event, meeting, or task with one confirmation. Updating/rescheduling/cancelling a meeting or event requires its occurrence ID in itemId, never the parent meeting ID.", writeSchema({
    action: { type: "string", enum: ["create", "update", "reschedule", "cancel"] },
    kind: { type: "string", enum: ["shift", "event", "meeting", "task"] },
    itemId: identifier(),
    payload: { type: "object" },
  }, ["action", "kind", "payload"])),
  read("get_work_hub_subcontractor_hours", "scheduling", "Read permission-scoped subcontractor hours for a Calendar period.", schema({
    start: text("ISO start time."),
    end: text("ISO end time."),
    companyId: identifier(),
  }, ["start", "end"])),
  write("manage_work_hub_subcontractor_hours", "scheduling", "Approve, email, or prepare the PDF for authorized subcontractor hours after confirmation.", writeSchema({
    action: { type: "string", enum: ["approve", "email", "prepare_pdf"] },
    companyId: identifier(),
    start: text("ISO start time."),
    end: text("ISO end time."),
    payload: { type: "object" },
  }, ["action", "companyId", "start", "end"])),
  read("get_work_hub_scheduling_availability", "scheduling", "Read one authorized scheduling page's current saved availability windows, server-returned booking slots and current version. Windows are returned only when the current caller may manage that scheduling page; slots respect the canonical calendar conflicts. Read this before replacing availability or selecting an exact booking slot. No Outlook calendar access or booking is performed.", schema({ meetingTypeId: identifier() }, ["meetingTypeId"])),
  read("list_work_hub_meeting_types", "scheduling", "List meeting types and scheduling pages visible to the caller."),
  write("manage_work_hub_meeting_type", "scheduling", "Create or update a meeting type after confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "update"] },
    meetingTypeId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("manage_work_hub_scheduling", "scheduling", "Update availability or book a scheduled meeting after confirmation.", writeSchema({
    action: { type: "string", enum: ["set_availability", "book"] },
    meetingTypeId: identifier(),
    bookingId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),

  read("get_work_hub_calls", "calls", "List authorized internal call history.", schema({ direction: { type: "string", enum: ["all", "incoming", "outgoing", "missed"] } })),
  write("set_work_hub_call_availability", "calls", "Set whether the caller is available for internal calls.", writeSchema({
    available: { type: "boolean" },
  }, ["available"])),
  write("start_work_hub_call", "calls", "Start an internal call to an authorized person after confirmation.", writeSchema({
    calleeUserId: { type: "number" },
  }, ["calleeUserId"])),
  write("respond_work_hub_call", "calls", "Accept, decline, or end an internal call.", writeSchema({
    callId: identifier(),
    response: { type: "string", enum: ["accept", "decline", "end"] },
  }, ["callId", "response"])),
  read("list_work_hub_voicemail", "calls", "List voicemail visible to the caller."),
  write("manage_work_hub_voicemail", "calls", "Transcribe, create a callback task from, or delete a voicemail after confirmation.", writeSchema({
    action: { type: "string", enum: ["transcribe", "create_callback_task", "delete"] },
    voicemailId: identifier(),
    payload: { type: "object" },
  }, ["action", "voicemailId"])),

  write("send_work_hub_meeting_message", "meetings", "Prepare a typed message to an exact authorized active meeting occurrence, either everyone in the room or an explicit current attendee. Requires existing work participation authorization; does not accept consent, start capture, or prove delivery/read.", writeSchema({ occurrenceId: identifier(), body: text(), recipientUserId: { type: "number", description: "Optional exact current attendee ID for a private room message; omit for everyone." } }, ["occurrenceId", "body"])),
  write("manage_work_hub_meeting", "meetings", "Create, join, leave, end, update, reschedule, cancel, or explicitly set V invitation for an authorized meeting. set_assistant is host-only: exact occurrenceId and payload {expectedVersion: current assistantInvitationVersion, invited: boolean}. Invitation never accepts attendee consent or starts device capture. Creation requires payload.title, payload.startsAt (UTC ISO timestamp ending in Z), payload.timezone, and optionally payload.endsAt and participantUserIds. Use startsAt/endsAt, never startAt/endAt. Saving a meeting does not start audio/video capture.", writeSchema({
    action: { type: "string", enum: ["create", "join", "leave", "end", "update", "reschedule", "cancel", "set_assistant"] },
    occurrenceId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),
  write("moderate_work_hub_meeting", "meetings", "Host or co-host meeting moderation, including muting, removing, or checking in an invited attendee on a shared terminal. A shared-terminal email or name match confirms the invitation, not identity. A host mute never remotely unmutes the attendee; releasing it only restores their own unmute control. Attendees may request to speak while host-muted through an exact saved operation; retry checks the original receipt and never opens their microphone or accepts consent.", writeSchema({
    action: { type: "string", enum: ["host_mute", "release_host_mute", "remove", "request_to_speak", "check_in", "check_out"] },
    occurrenceId: identifier(),
    targetUserId: { type: "number", description: "Required for host_mute, release_host_mute, remove, check_in, and check_out." },
  }, ["action", "occurrenceId"])),
  read("get_work_hub_meeting_catchup", "meetings", "Get the authorized meeting catch-up, transcript projection, decisions, and action items.", schema({ occurrenceId: identifier() }, ["occurrenceId"])),
  read("list_work_hub_library","tasks","List current-company Forms, Policies, Polls and Training. Employee reads omit drafts and quiz keys.",schema({archived:{type:"boolean"}})),
  read("get_work_hub_library","tasks","Read exact authorized library content and version history. Author answer keys are administrator-only.",schema({itemId:identifier()},["itemId"])),
  read("get_library_options","tasks","Read current company people, groups, crews and approved attachment choices.",schema(),true),
  read("list_library_bundles","tasks","List authorized versioned onboarding bundles."),
  read("get_library_bundle","tasks","Read an exact authorized bundle with pinned content versions.",schema({itemId:identifier()},["itemId"])),
  read("get_library_checklist","tasks","Read only the authenticated caller's assignments, deadlines and training progress. Reading never records completion."),
  read("get_library_assignment","tasks","Read only your own exact assignment, lessons, quiz questions without answer keys, and saved receipts.",schema({instanceId:identifier()},["instanceId"])),
  read("get_library_assignments","tasks","Administrator progress view; anonymous polls expose only aggregate counts.",schema(),true),
  read("get_library_assignment_progress","tasks","Administrator reads an exact named assignment and retained attempts/responses. Anonymous poll detail is unavailable.",schema({instanceId:identifier()},["instanceId"]),true),
  read("get_library_poll_results","tasks","Administrator aggregate poll results subject to configured visibility timing.",schema({itemId:identifier()},["itemId"]),true),
  read("preview_library_assignment","tasks","Review the exact eligible audience, pinned versions, deadlines, reused assignments and omitted closed polls. payload: itemId, audience {mode:selected or all_active,userIds,groupIds}, renew, requiredBeforeWork, presentation. Save the returned previewFingerprint for confirmed assignment.",schema({payload:{type:"object"}},["payload"]),true),
  write("manage_library_item","tasks","After exact-value confirmation create/update an unpublished content draft, revise to a new version, publish for reuse, or archive. action:create/update/revise/publish/archive; payload follows library content schema. Publishing does not assign. Never invent company policy or employee results.",writeSchema({action:{type:"string",enum:["create","update","revise","publish","archive"]},itemId:identifier(),payload:{type:"object"}},["action","payload"]),true),
  write("manage_library_bundle","tasks","After confirmation create/update a draft bundle, revise/publish/archive it, or set onboarding. Bundle payload: title,bundle {description,entries:[{templateId,contentVersion,dueHours,presentation,requiredBeforeWork}]}. onboarding payload: enabled,roles,groupIds. New-hire enrollment begins at activation; never manufactures employee responses.",writeSchema({action:{type:"string",enum:["create","update","revise","publish","archive","onboarding"]},itemId:identifier(),payload:{type:"object"}},["action","payload"]),true),
  write("assign_library_item","tasks","Assign a published item or bundle after confirming the exact current audience preview. payload must include itemId,audience,previewFingerprint and matching settings; expectedVersion is preview.version. Deduplicates existing obligations unless explicitly renewed; closed polls stay closed.",writeSchema({payload:{type:"object"}},["payload","expectedVersion"]),true),
  write("respond_library_assignment","tasks","Save only the authenticated caller's explicitly supplied progress or response after confirmation. mode:progress/attempt/complete; payload: lessonIds,answers,acknowledged,values or choices. Do not choose quiz answers for employees, acknowledge for others, infer completion from reading, or bypass server work requirements.",writeSchema({instanceId:identifier(),mode:{type:"string",enum:["progress","attempt","complete"]},payload:{type:"object"}},["instanceId","mode","payload","expectedVersion"])),
  write("manage_library_assignment","tasks","Administrator cancels, exempts or resets attempts for one named assignment after exact confirmation and an explicit reason. Does not create employee acknowledgement or a passing result. action:cancel/exempt/attempt-reset.",writeSchema({instanceId:identifier(),action:{type:"string",enum:["cancel","exempt","attempt-reset"]},payload:{type:"object"}},["instanceId","action","payload","expectedVersion"]),true),
  read("list_form_campaigns","tasks","List authorized company policy acknowledgement and poll campaigns; drafts are owner/admin only."),
  read("get_form_campaign","tasks","Read owner/admin progress, daily briefing snapshots and permitted results. Anonymous answers are aggregate only.",schema({campaignId:identifier()},["campaignId"])),
  read("get_assigned_form","tasks","Read only your exact assigned campaign instance, policy snapshot, deadline and own saved receipt.",schema({instanceId:identifier()},["instanceId"])),
  read("get_form_campaign_options","tasks","Read current company campaign audience choices."),
  write("create_form_campaign","tasks","Save an unpublished policy acknowledgement, poll or existing form draft after confirmation. Supply payload kind/title/content, audience, durationHours (default 720 for acknowledgements, 24 for polls), timezone and optional reminders/briefing/escalation. Does not notify employees or invent policy text.",writeSchema({payload:{type:"object"}},["payload"]),true),
  write("update_form_campaign","tasks","Update an owned unpublished campaign draft after exact-value confirmation. Published content is immutable; create a new campaign version for revisions.",writeSchema({campaignId:identifier(),payload:{type:"object"}},["campaignId","payload","expectedVersion"])),
  write("publish_form_campaign","tasks","Publish the exact reviewed campaign and assign its current eligible company audience after confirmation. Requires actual policy content and current campaign version. Notifications are queued, not verified delivered.",writeSchema({campaignId:identifier()},["campaignId","expectedVersion"])),
  write("pause_form_campaign","tasks","Pause the exact owned campaign and future reminders after confirmation.",writeSchema({campaignId:identifier()},["campaignId","expectedVersion"])),
  write("submit_form_campaign_response","tasks","Submit only the authenticated caller's assigned policy acknowledgement or poll vote after their explicit exact response confirmation. Never acknowledge for other employees or infer acknowledgement from reading. Payload acknowledged:true, choices:[IDs], or values:{field:value} for a reusable form; expectedVersion is current response version, initially 0. Server enforces closing and vote-edit rules.",writeSchema({instanceId:identifier(),payload:{type:"object"}},["instanceId","payload","expectedVersion"])),
  read("list_live_meetings","meetings","List current company live meetings with admission state; no room audio, chat or transcript."),
  read("get_live_meeting","meetings","Read the exact authorized company meeting lobby. Pending requests and invite candidates are host/admin only.",schema({occurrenceId:identifier()},["occurrenceId"])),
  write("start_live_meeting","meetings","Start a company meeting now after confirmation. payload: title, optional agenda, admissionMode company_open or host_approval, participantUserIds. Does not activate a microphone or video.",writeSchema({payload:{type:"object"}},["payload"]),true),
  write("request_meeting_admission","meetings","Request your own admission, or enter an open company room, after confirmation. Never admits other users or enables capture.",writeSchema({occurrenceId:identifier()},["occurrenceId"])),
  write("decide_meeting_admission","meetings","Host/current company admin admits or declines one pending request after confirmation. Supply current expectedVersion and payload.decision admit or decline.",writeSchema({occurrenceId:identifier(),targetUserId:{type:"number"},payload:{type:"object"}},["occurrenceId","targetUserId","payload","expectedVersion"])),
  write("invite_live_meeting_members","meetings","Host/current company admin sends live meeting invitations to exact company member IDs after confirmation. payload.participantUserIds; current expectedVersion. Queued notification is not verified push delivery.",writeSchema({occurrenceId:identifier(),payload:{type:"object"}},["occurrenceId","payload","expectedVersion"])),
  write("change_meeting_admission","meetings","Host/current company admin changes admission after confirmation. payload.admissionMode company_open or host_approval; current expectedVersion. Removed people remain blocked.",writeSchema({occurrenceId:identifier(),payload:{type:"object"}},["occurrenceId","payload","expectedVersion"])),
  write("ask_work_hub_meeting", "meetings", "Answer an Ask V question from the caller's authorized saved meeting message or transcript segment.", writeSchema({
    occurrenceId: identifier(),
    sourceId: identifier("Saved chat-message or transcript-segment id."),
    sourceType: { type: "string", enum: ["chat", "transcript"] },
  }, ["occurrenceId", "sourceId", "sourceType"])),
  read("search_work_hub_meeting", "meetings", "Search the caller's authorized saved meeting transcript and chat for a nonempty literal query, ignoring case. Returns matching source IDs, actual transcript time ranges or chat timestamps and match evidence only. No recording, provider search, transcript generation or playback is started.", schema({
    occurrenceId: identifier(),
    query: text(),
  }, ["occurrenceId", "query"])),
  write("manage_work_hub_replay", "meetings", "Start a replay watch session or save authorized replay progress.", writeSchema({
    action: { type: "string", enum: ["start_watch", "save_progress"] },
    occurrenceId: identifier(),
    viewerSessionId: text("Server-issued watch session returned by start_watch."),
    payload: { type: "object" },
  }, ["action", "occurrenceId", "payload"])),
  write("manage_work_hub_meeting_file", "meetings", "Delete an authorized meeting file after confirmation.", writeSchema({
    action: { type: "string", enum: ["delete"] },
    occurrenceId: identifier(),
    fileId: identifier(),
    payload: { type: "object" },
  }, ["action", "occurrenceId", "fileId"])),
  write("manage_work_hub_replay_assignment", "meetings", "Assign or update replay review work after confirmation.", writeSchema({
    occurrenceId: identifier(),
    payload: { type: "object" },
  }, ["occurrenceId", "payload"])),

  read("list_work_hub_files", "files", "Search and list authorized Work Hub managed documents in the active organization. Each returned id is a document ID: open it with subjectType document, not legacy file.", schema({ query: text(), audience: text() })),
  read("get_work_hub_file_versions", "files", "List versions of an authorized Work Hub file.", schema({ fileId: identifier() }, ["fileId"])),
  write("prepare_work_hub_file_upload", "files", "Reserve an authorized Work Hub file upload with an exact audience and destination. A reservation is not an upload: the device must upload the bytes to uploadURL, then finalize the documentId and reserved fileId. Never claim uploaded or saved from reservation alone.", writeSchema({
    payload: { type: "object", properties: fileReservationProperties, required: ["scope", "fileName", "contentType", "byteSize", "checksumSha256"], additionalProperties: false },
  }, ["payload"])),
  write("manage_work_hub_file", "files", "Favorite, recycle, restore, finalize, or add a version to an authorized file.", writeSchema({
    action: { type: "string", enum: ["favorite", "unfavorite", "recycle", "restore", "finalize", "new_version"] },
    fileId: identifier(),
    payload: { type: "object", properties: { ...fileReservationProperties, fileId: identifier("Reserved upload fileId required for finalize; top-level fileId is the documentId.") }, additionalProperties: false },
  }, ["action", "fileId", "payload"])),
  write("share_work_hub_file", "files", "Create or revoke an authorized file share after exact-value confirmation. For share, review the public-link audience and require expiresInDays (1 to 30). For revoke, require the exact shareId; this does not revoke other links. Revoke-all remains an explicit file UI action.", writeSchema({
    action: { type: "string", enum: ["share", "revoke"] },
    fileId: identifier(),
    payload: { type: "object", properties: { shareId: { type: "string", format: "uuid" }, expiresInDays: { type: "integer", minimum: 1, maximum: 30 } }, additionalProperties: false },
  }, ["action", "fileId", "payload"])),

  read("get_work_hub_finance", "finance", "Read permission-scoped Work Hub billing, payroll, invoice, and approval information.", schema({ query: text(), status: text() })),
  write("manage_work_hub_finance", "finance", "Create/update an invoice draft, issue its billing record, create or revoke its public view link, record an already-made outside payment, or request an invoice email after confirmation. Current company Billing Manager/admin authority is rechecked. For share, explicitly review that anyone holding the bearer link can view the invoice for 30 days; payload must contain audience:'anyone_with_link' and expiresInDays:30. This creates a link, does not send it, and does not prove anyone viewed it. revoke_share revokes only the invoice's current link. record_outside_payment requires the actual positive integer amountCents, method cash/check/bank and unique reference of a payment already made elsewhere; it never transfers money or accesses a bank. Refunds, payroll approval and external payment execution remain unavailable. No invoice revision/CAS guarantee is claimed.", writeSchema({
    action: { type: "string", enum: ["create_draft", "update_draft", "send_email", "issue", "share", "revoke_share", "record_outside_payment"] },
    recordId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"])),

  read("get_work_hub_audit", "administration", "Read the active company''s authorized Work Hub audit history.", schema({ query: text(), start: text(), end: text() })),
  write("manage_work_hub_export", "administration", "Create a company-scoped Work Hub export after confirming dataset and scope.", writeSchema({
    action: { type: "string", enum: ["create"] },
    exportId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"]), true),
  write("manage_work_hub_import", "administration", "Preview or apply a company-scoped import; apply always requires exact confirmation.", writeSchema({
    action: { type: "string", enum: ["preview", "apply"] },
    transferId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"]), true),
  read("get_work_hub_metrics", "administration", "Read aggregate operational metrics for the active company.", schema({ start: text(), end: text() })),
  write("manage_work_hub_retention", "administration", "Create a new versioned company retention policy or generate a non-destructive retention plan.", writeSchema({
    action: { type: "string", enum: ["create_policy", "create_plan"] },
    policyId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"]), true),
  write("manage_work_hub_legal_hold", "administration", "Create or release a company legal hold after strong confirmation.", writeSchema({
    action: { type: "string", enum: ["create", "release"] },
    holdId: identifier(),
    payload: { type: "object" },
  }, ["action", "payload"]), true),
];

export const WORK_HUB_TOOL_ENTRIES = Object.freeze(entries);
export const WORK_HUB_TOOLS: Anthropic.Tool[] = entries.map((entry) => entry.tool);
export const WORK_HUB_TOOL_NAMES = Object.freeze(entries.map((entry) => entry.tool.name));
const toolNamesByFamily = WORK_HUB_TOOL_FAMILIES.reduce(
  (result, family) => {
    result[family] = new Set(
      entries
        .filter((entry) => entry.family === family)
        .map((entry) => entry.tool.name),
    );
    return result;
  },
  {} as Record<WorkHubToolFamily, ReadonlySet<string>>,
);
export const WORK_HUB_TOOL_NAMES_BY_FAMILY: Readonly<
  Record<WorkHubToolFamily, ReadonlySet<string>>
> = Object.freeze(toolNamesByFamily);

export const WORK_HUB_TOOL_METADATA = Object.freeze(Object.fromEntries(
  entries.map((entry) => [
    entry.tool.name,
    {
      family: entry.family,
      mutating: entry.mutating,
      companyAdminOnly: entry.companyAdminOnly ?? false,
    },
  ]),
) as Record<string, { family: WorkHubToolFamily; mutating: boolean; companyAdminOnly: boolean }>);
