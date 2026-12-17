import { TRAINING_TOOL_NAMES, trainingToolRequest } from "./training-tools";
import { EQUIPMENT_TOOL_NAMES, equipmentToolRequest } from "./equipment-tools";
import { STAFF_PROFILE_TOOL_NAMES, staffProfileRequest } from "./staff-profile-tools";
import {GATE_DAILY_BILLING_NAMES,gateDailyBillingToolRequest} from "./gate-daily-billing-tools";
import { GATE_MOVEMENT_TOOL_NAMES, gateMovementRequest, projectGateMovements } from "./gate-movement-tools";
import {fleetAuxiliaryToolRequest,fleetCommercialToolRequest,FLEET_COMMERCIAL_TOOLS,FLEET_COMMERCIAL_READ_TOOLS} from "./fleet-commercial-tools";
import {WorkdayAssistantInputSchema,FleetPolicyChangeSchema,FleetYardOrderActionSchema,FleetCustodyObservationInputSchema} from "@workspace/api-zod";
import {randomUUID} from "node:crypto";
import { FLEET_INVENTORY_TOOLS, fleetInventoryRequest, fleetInventoryOperationId } from "./fleet-inventory-tools";
import { nativeOperationsToolRequest, NATIVE_OPERATIONS_TOOL_ENTRIES, GATE_READ_TOOL_NAMES } from "./native-operations-tools";
import { WorkHubAvailabilityInputSchema } from "@workspace/api-zod";
import { MeetingSpeakRequestInputSchema } from "@workspace/api-zod";
import { InventoryPolicyCommandSchema, InventoryMergeCommandSchema } from "@workspace/api-zod";
import { MeetingMessageArgumentsSchema } from "../work-hub/meeting-message";
import { MeetingAssistantInvitationInputSchema } from "@workspace/api-zod";
import { FleetAvailabilityInputSchema } from "@workspace/api-zod";
import { GateShiftClaimInputSchema } from "@workspace/api-zod";
import { TicketLaborFinalizationInputSchema } from "@workspace/api-zod";
import { awayResponderRequest,AWAY_RESPONDER_READ_INPUT } from "./away-responder-tools";
import { meetingSearchInputSchema, searchSavedMeetingProjection } from "./work-hub-meeting-search";
import { displayActionRequest } from "./operations-display-action-adapter";
import { ticketInvoicePreparationCommand } from "./ticket-invoice-preparation-tools";
import { ticketInvoiceCandidatesPath } from "./ticket-invoice-candidates-tools";
import { financeRecordAction } from "./work-hub-finance-actions";
import { z } from "zod/v4";
import { FleetDestinationInputSchema } from "@workspace/api-zod";
import { FLEET_REPLACEMENT_ACTIONS } from "./fleet-replacement-tools";
import { FleetReplacementInputSchema, FleetReplacementActionSchema } from "@workspace/api-zod";
import { FLEET_CARGO_ACTIONS } from "./fleet-cargo-tools";
import { FleetCargoTransferInputSchema, FleetCargoTransferActionSchema, FleetDraftEditSchema, CreateFleetRunSchema, FleetRunSchema, FleetActionInputSchema, FleetSetupInputSchema, FleetWorkspacePreferenceInputSchema,FleetMaintenanceCreateSchema,FleetMaintenanceActionSchema,FleetReportFilterSchema,FleetSavedViewInputSchema,FleetGateLinkInputSchema,FleetSiteActivityFilterSchema } from "@workspace/api-zod";
import { FLEET_TOOLS } from "./fleet-tools";
import { ticketRecordActionsForRole } from "./ticket-workflow-tools";
export type WorkHubHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type WorkHubToolRequest =
  | {
      method: WorkHubHttpMethod;
      path: string;
      body: Record<string, unknown>;
      headers?: Record<string, string>;
    }
  | { error: string; requiresConfirmation?: boolean };

type Input = Record<string, unknown>;

const record = (value: unknown): Input =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Input)
    : {};
const withoutNulls = (value: Input): Input => Object.fromEntries(Object.entries(value).filter(([, item]) => item != null));

export function inferWorkHubAuditTargetId(rawInput: unknown, rawOutput?: unknown, toolName?: string): string | number | null {
  const input = record(rawInput);
  let output = rawOutput;
  if (typeof output === "string") { try { output = JSON.parse(output); } catch { output = null; } }
  const result = record(output);
  if (toolName?.includes("gate_location")) {
    for (const value of [input.stationId, record(input.payload).id, result.id, record(result.station).id, record(result.resource).id, record(result.values).id]) {
      if (typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return value;
    }
    return null;
  }
  for (const source of [input, record(input.payload), record(result.resource), record(result.asset), result]) {
    for (const key of ["documentId", "fileId", "assetId", "stationId", "channelId", "taskId", "itemId", "assignmentId", "campaignId", "instanceId", "occurrenceId", "exportId", "resourceId", "messageId", "noteId", "ticketId", "visitId", "notificationId", "siteId", "siteLocationId", "crewEmployeeId", "vendorId", "partnerId", "id"]) {
      const value = source[key];
      if (typeof value === "string" && value.trim() || typeof value === "number" && Number.isFinite(value)) return value as string | number;
    }
  }
  return null;
}

export function describeWorkHubToolResult(name: string, rawInput: unknown, result: Record<string, unknown> | unknown[]) {
  if (name === "find_work_hub_people" && Array.isArray(result)) {
    const knownCompanies = result.every(person => typeof record(person).sameCompany === "boolean");
    return { rows: result, returnedCount: result.length,
      sameCompanyReturnedCount: knownCompanies ? result.filter(person => record(person).sameCompany === true).length : null,
      excludesCaller: true, limit: 50, mayBeCapped: result.length >= 50, rosterTotalKnown: false,
      scope: "Existing active-company directory permissions, including eligible relationship/channel peers. Count sameCompany=true separately; this excludes the caller and is not a complete employee roster total." };
  }
  if (name === "query_gate_visit_movements") return projectGateMovements(rawInput, result);
  if (name === "query_gate_setup_progress") {
    if (Array.isArray(result) || result.ok === false || result.error) return result;
    const saved = record(result.firstWatch);
    const context = record(saved.context);
    const complete = saved.complete === true && Boolean(context.watchId && context.ticketId);
    const waitingForTicket = Boolean(context.watchId) && !context.ticketId;
    return {
      kind: "gate_setup_progress", workflowKey: "first-watch", checkedAt: new Date().toISOString(),
      state: result.firstWatch == null ? "unavailable" : complete ? "complete" : waitingForTicket || !saved.action ? "waiting" : "actionable",
      complete,
      action: complete || waitingForTicket ? null : saved.action ?? null,
      message: waitingForTicket ? "Watch saved. Its automatic ticket is not yet confirmed. Do not assume this watch again." : saved.message ?? null,
      context: saved.context ?? null,
    };
  }
  if (name === "search_work_hub_meeting") {
    if (!Array.isArray(result) && (result.ok === false || result.error)) return result;
    return searchSavedMeetingProjection(rawInput,result);
  }
  if (Array.isArray(result) || result.ok === false || result.error) return result;
  if (name === "confirm_asset_custody_action" && ["conflict", "blocked"].includes(String(result.status)))
    return { ...result, ok: false, error: result.code ?? "The asset changed or this action is blocked. Read it again before preparing a new action." };
  if(FLEET_COMMERCIAL_TOOLS.some(row=>row.name===name)&&result.receipt&&typeof result.receipt==="object"){
    const receipt=result.receipt as Record<string,unknown>;const {status,operationId,canonicalReferences,caseId,reason,recordedAt}=receipt;
    return {operationId,status,canonicalReferences,caseId,reason,recordedAt,checkedAt:result.checkedAt,physicalWorkStarted:result.physicalWorkStarted,canonicalApplied:status==="applied"||status==="duplicate",nextStep:status==="applied"||status==="duplicate"?"Read the exact canonical references before describing the saved result.":"Keep this original operation; read its reconciliation case. Do not create a replacement action."};
  }
  const input = record(rawInput);
  if ((name === "prepare_work_hub_file_upload" || name === "manage_work_hub_file" && input.action === "new_version") && record(result.resource).fileId)
    return { ...result, state: "reserved", uploaded: false, finalized: false, nextStep: "Upload the selected bytes on the device, then finalize the returned documentId and fileId." };
  return result;
}
const id = (value: unknown): string | null => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0)
    return String(value);
  return null;
};
const encoded = (value: unknown): string | null => {
  const valueId = id(value);
  return valueId ? encodeURIComponent(valueId) : null;
};
const request = (
  method: WorkHubHttpMethod,
  path: string,
  body: Input = {},
  headers?: Record<string, string>,
): WorkHubToolRequest => ({ method, path, body, ...(headers ? { headers } : {}) });
const unsupported = (domain: string): WorkHubToolRequest => ({
  error: `That Work Hub ${domain} action is not supported.`,
});
const required = (value: unknown, label: string): string | WorkHubToolRequest =>
  encoded(value) ?? { error: `A valid ${label} is required.` };
const queryPath = (
  path: string,
  values: Record<string, unknown>,
): string => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== null && String(value).trim())
      params.set(key, String(value));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
};
const zonedDayBoundary = (date: unknown, timezone: unknown, dayOffset: number): string | null => {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const desired = Date.UTC(year, month - 1, day + dayOffset);
  const zone = typeof timezone === "string" && timezone.trim() ? timezone.trim() : "UTC";
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    let guess = desired;
    for (let pass = 0; pass < 2; pass += 1) {
      const values = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((part) => [part.type, part.value]));
      const represented = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
      guess += desired - represented;
    }
    return new Date(guess).toISOString();
  } catch {
    return null;
  }
};
const envelope = (input: Input, payload = record(input.payload)): Input => ({
  operationId: input.operationId,
  owner: input.owner,
  context: input.context,
  expectedVersion: input.expectedVersion ?? null,
  payloadVersion: 1,
  payload,
});
const normalizedMeetingCreatePayload = (input: Input): Input => {
  const payload = record(input.payload);
  const startsAt = typeof payload.startsAt === "string" ? new Date(payload.startsAt) : null;
  const validStart = startsAt && Number.isFinite(startsAt.getTime()) ? startsAt : null;
  const title = typeof payload.title === "string" && payload.title.trim()
    ? payload.title.trim()
    : typeof payload.meetingType === "string" && payload.meetingType.trim()
      ? payload.meetingType.trim()
      : "Meeting";
  return {
    ...payload,
    title,
    ...(payload.endsAt || !validStart
      ? {}
      : { endsAt: new Date(validStart.getTime() + 30 * 60_000).toISOString() }),
  };
};
const direct = (input: Input, extra: Input = {}): Input => ({
  ...record(input.payload),
  operationId: input.operationId,
  ...extra,
});

function resolveImplementationACapabilityRequest(name: string, input: Input): WorkHubToolRequest | null {
  if ((GATE_MOVEMENT_TOOL_NAMES as readonly string[]).includes(name)) {
    try { return gateMovementRequest(name, input); }
    catch { return { error: "Read the exact authorized visit and Gate first, then supply one valid movement and destination." }; }
  }
  if((GATE_DAILY_BILLING_NAMES as readonly string[]).includes(name)){try{return gateDailyBillingToolRequest(name,input);}catch{return {error:"Read the exact Gate billing post and current quote before confirming this change."};}}
  if (name === "manage_gate_shift") {
    const uuid = (value: unknown) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
    if (!uuid(input.stationId)) return { error: "Read the exact authorized Gate station first." };
    const base = `/gate-change-over/${input.stationId}`;
    if(input.action==="add_shift_note") {
      if(!uuid(input.expectedWatchId)||!uuid(input.operationId)||typeof input.text!=="string"||!input.text.trim()||input.text.trim().length>2000)return {error:"Read the current watch and supply its exact ID, a fresh operationId UUID and the worker's shift note."};
      return request("POST",`${base}/notes/add`,{expectedWatchId:input.expectedWatchId,operationId:input.operationId,text:input.text.trim()});
    }
    const itemKind = ({ open_item: "open", resolve_item: "resolve", reopen_item: "reopen" } as Record<string, string>)[String(input.action)];
    if (itemKind) {
      if (!uuid(input.itemId) || typeof input.text !== "string" || !input.text.trim() || input.text.trim().length > 2000) return { error: "Supply an exact Gate item ID and a note of 1 to 2000 characters." };
      return request("POST", `${base}/items`, { itemId: input.itemId, kind: itemKind, text: input.text.trim() });
    }
    if (input.action === "prepare_handoff") return request("POST", `${base}/prepare`, { notes: input.notes ?? "" });
    if (input.action === "cancel_handoff" && typeof input.reason === "string" && input.reason.trim()) return request("POST", `${base}/cancel`, { reason: input.reason });
    if (input.action === "end_duty" && uuid(input.dutySessionId) && typeof input.reason === "string" && input.reason.trim() && typeof input.handoffCompleted === "boolean") return request("POST", `${base}/duty/${input.dutySessionId}/end`, { reason: input.reason, handoffCompleted: input.handoffCompleted });
    if (input.action === "end_work" && uuid(input.workSessionId)) return request("POST", `${base}/work-sessions/${input.workSessionId}/end`, withoutNulls({ reason: input.reason }));
    return { error: "Supply the exact session and required handoff facts for this Gate action." };
  }
  if (name === "acknowledge_ticket_assignment") {
    if (!Number.isSafeInteger(input.ticketId) || Number(input.ticketId) <= 0) return { error: "Select an exact authorized ticket." };
    if (!["confirmed", "declined"].includes(String(input.status))) return { error: "Confirm or decline your own ticket assignment." };
    if (input.note !== undefined && (typeof input.note !== "string" || input.note.length > 500)) return { error: "Assignment notes must be text of at most 500 characters." };
    return request("POST", `/tickets/${input.ticketId}/crew/ack`, { status: input.status, ...(input.note !== undefined ? { note: input.note } : {}) });
  }
  if (name === "record_ticket_payment") {
    if (!Number.isSafeInteger(input.ticketId) || Number(input.ticketId) <= 0) return { error: "Select an exact authorized ticket." };
    return request("POST", `/tickets/${input.ticketId}/disperse-funds`, { paymentMethod: input.paymentMethod, paymentReference: input.paymentReference, note: input.note, paymentReceiptUrl: input.paymentReceiptUrl });
  }
  if (name === "reverse_ticket_payment_record") {
    if (!Number.isSafeInteger(input.ticketId) || Number(input.ticketId) <= 0) return { error: "Select an exact authorized ticket." };
    if (typeof input.reason !== "string" || !input.reason.trim() || input.reason.trim().length > 500) return { error: "Supply a payment reversal reason of 1 to 500 characters." };
    return request("POST", `/tickets/${input.ticketId}/reverse-dispersal`, { reason: input.reason.trim() });
  }
  const action = typeof input.action === "string" ? input.action : "";
  const payload = record(input.payload);
  if (name === "manage_ticket_record") {
    if (action === "create") return request("POST", "/tickets", payload);
    if (!Number.isSafeInteger(input.ticketId) || Number(input.ticketId) <= 0) return { error: "Select an exact authorized ticket." };
    const base = `/tickets/${input.ticketId}`;
    if (action === "unlock") {
      if (typeof payload.reason !== "string" || !payload.reason.trim() || payload.reason.trim().length > 500) return { error: "Supply a ticket correction reason of 1 to 500 characters." };
      return request("POST", `${base}/unlock`, { reason: payload.reason.trim() });
    }
    if (action === "finalize_labor") {
      const fields = TicketLaborFinalizationInputSchema.omit({ operationId: true }).safeParse(payload);
      const command = fields.success ? TicketLaborFinalizationInputSchema.safeParse({ ...fields.data, operationId: input.operationId }) : null;
      return command?.success ? request("POST", `${base}/close`, command.data) : { error: "Supply the exact current ticket timestamp for labor finalization." };
    }
    if (action === "update") return request("PATCH", base, payload);
    if (action === "add_line_item") return request("POST", `${base}/line-items`, payload);
    if (action === "remove_line_item") return Number.isSafeInteger(input.lineItemId) && Number(input.lineItemId) > 0 ? request("DELETE", `${base}/line-items/${input.lineItemId}`) : { error: "Select an exact line item." };
    const transitions: Record<string, string> = { accept: "accept", deny: "deny", reinvite: "reinvite", submit: "submit", approve: "approve", kickback: "kickback", awaiting_payment: "awaiting-payment", cancel: "cancel", reactivate: "reactivate" };
    return transitions[action] ? request("POST", `${base}/${transitions[action]}`, payload) : unsupported("ticket action");
  }
  if(name==="query_my_workday")return z.object({}).strict().safeParse(input).success?request("GET","/work-hub/workday"):{error:"Workday reads accept no other-worker target"};
  if(name==="query_my_work_history") {
    const parsed=z.object({start:z.iso.datetime({offset:true}).optional(),end:z.iso.datetime({offset:true}).optional()}).strict().safeParse(input);
    return parsed.success?request("GET",queryPath("/work-hub/workday/history",parsed.data)):{error:"History uses your signed-in identity; supply only optional start/end timestamps."};
  }
  if(name==="manage_my_workday"){const {confirmed:_confirmed,...business}=input;const parsed=WorkdayAssistantInputSchema.safeParse(business);return parsed.success?request("POST","/work-hub/workday/assistant-events",parsed.data):{error:"Supply only your confirmed action, exact current shift and timezone; worker identity and capture time are server-owned"};}
  if(name==='query_work_hub_availability') return z.object({}).strict().safeParse(input).success ? request('GET','/work-hub/availability') : {error:'Personal availability accepts no other-user target.'};
  if(name==='manage_work_hub_availability') { const {confirmed:_confirmed,...business}=input;const parsed=WorkHubAvailabilityInputSchema.safeParse(business);return parsed.success?request('POST','/work-hub/availability',parsed.data):{error:'Supply the exact personal availability fingerprint and reviewed interval.'}; }
  if (FLEET_INVENTORY_TOOLS.some(tool => tool.name === name)) {
    try { return fleetInventoryRequest(name, input); } catch { return { error: "Supply exact reviewed Fleet Inventory fields, current version and authorized asset ID." }; }
  }
  if (FLEET_TOOLS.some(tool => tool.name === name)) {
    const auxiliary=fleetAuxiliaryToolRequest(name,input);if(auxiliary)return auxiliary;
    if(name==="query_fleet_compliance_policy"){const value=z.object({vendorId:z.number().int().positive()}).strict().safeParse(input);return value.success?request("GET",`/fleet/compliance-policies/${value.data.vendorId}`):{error:"Select an actual vendor relationship; no actor override is accepted."};}
    if(name==="query_fleet_policy_impact"){const value=FleetPolicyChangeSchema.omit({operationId:true}).extend({vendorId:z.number().int().positive()}).strict().safeParse(input);if(!value.success)return {error:"Supply the exact proposed future policy and configuration version."};const {vendorId,...body}=value.data;return request("POST",`/fleet/compliance-policies/${vendorId}/preview`,{...body,operationId:randomUUID()});}
    if(name==="query_fleet_worker_day"){const parsed=z.object({workerUserId:z.number().int().positive(),start:z.iso.datetime({offset:true}),end:z.iso.datetime({offset:true}),after:z.number().int().positive().optional()}).strict().safeParse(input);if(!parsed.success)return {error:"Select an exact worker and day range."};const {workerUserId,...range}=parsed.data;return request("GET",`/work-hub/workday/workers/${workerUserId}?${new URLSearchParams(Object.entries(range).map(([k,v])=>[k,String(v)]))}`);}
    const commercial=fleetCommercialToolRequest(name,input);if(commercial)return commercial;
    if(name==="query_fleet_service_templates")return z.object({}).strict().safeParse(input).success?request("GET","/fleet/service-templates"):{error:"This read accepts no scope override."};
    if(name==="query_fleet_monitoring_rules")return z.object({}).strict().safeParse(input).success?request("GET","/fleet/monitoring"):{error:"This read accepts no scope override."};
    if(name==="query_fleet_assignment_delivery"){const body=z.object({runId:z.uuid()}).strict().safeParse(input);return body.success?request("GET",`/fleet/runs/${body.data.runId}/assignment-delivery`):{error:"Select an exact authorized run."};}
    if(["query_fleet_details","query_fleet_rig_packages","query_fleet_run_orders"].includes(name)){const value=z.object({after:name==="query_fleet_run_orders"?z.number().int().positive().optional():z.uuid().optional()}).strict().safeParse(input);if(!value.success)return {error:"Use the exact returned next cursor."};const path=name==="query_fleet_details"?"details":name==="query_fleet_rig_packages"?"rig-packages":"run-orders";return request("GET",`/fleet/${path}${value.data.after?`?after=${value.data.after}`:""}`);}
    if(name==="query_fleet_activity_commercial_review"){const value=z.object({runId:z.uuid(),after:z.string().optional()}).strict().safeParse(input);return value.success?request("POST","/fleet/work/assistant/review",value.data):{error:"Supply exact activity and returned cursor."};}
    if(name==="query_fleet_retained_sources"){const value=z.object({caseId:z.uuid(),view:z.enum(["reports","plan","choices"]),cursor:z.string().optional()}).strict().safeParse(input);return value.success?request("POST","/fleet/work/assistant/sources",value.data):{error:"Select an exact authorized case, source view and returned cursor; no actor or scope override."};}
    if(name==="query_fleet_retained_work")return request("POST","/fleet/work/assistant/recovery",input);
    if(name==="query_fleet_compliance_subjects"){const value=z.object({after:z.string().optional(),limit:z.number().int().min(1).max(50).optional()}).strict().safeParse(input);return value.success?request("GET","/fleet/compliance/subjects?"+new URLSearchParams(Object.entries(value.data).map(([key,value])=>[key,String(value)]))):{error:"Use exact compliance cursor."};}

    if (name === "query_fleet_driver_availability") {
      if (!z.object({ driverUserId: z.number().int().positive() }).strict().safeParse(input).success) return { error: "Select an exact authorized Fleet driver." };
      return request("GET", `/fleet/drivers/${input.driverUserId}/availability`);
    }
    if (name === "record_fleet_driver_availability") {
      const { confirmed: _confirmed, ...business } = input;
      const command = FleetAvailabilityInputSchema.safeParse(business);
      return command.success ? request("POST", `/fleet/drivers/${command.data.driverUserId}/availability`, command.data) : { error: "Supply the exact driver, current availability fingerprint, selected record and reviewed interval." };
    }
    if(name==="query_fleet_support"){
      if(input.companyId===undefined)return request("GET","/fleet/support");
      if(!Number.isInteger(input.companyId)||Number(input.companyId)<1)return {error:"Select an explicitly authorized support company."};
      if(input.cursor!==undefined&&(typeof input.cursor!=="string"||!/^\d{1,10}:\d{1,10}$/.test(input.cursor)))return {error:"Use exact returned support page cursor."};
      return request("GET",`/fleet/support/${input.companyId}${input.cursor===undefined?"":`?cursor=${encodeURIComponent(String(input.cursor))}`}`);
    }
    if(name==="query_fleet_site_activity"){
      if(input.siteId===undefined)return request("GET","/fleet/site-activity");
      if(!Number.isInteger(input.siteId)||Number(input.siteId)<1)return {error:"Select exact authorized site."};
      const filter=FleetSiteActivityFilterSchema.safeParse({startsAt:input.startsAt,endsAt:input.endsAt});if(!filter.success)return {error:"Use an ordered UTC site activity window."};const query=new URLSearchParams(Object.entries(filter.data).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]));return request("GET",`/fleet/site-activity/${input.siteId}${query.size?`?${query}`:""}`);
    }
    if(["query_fleet_gate_observations","reconcile_fleet_gate_visit"].includes(name)){
      if(!FleetRunSchema.shape.id.safeParse(input.runId).success)return {error:"Select exact authorized Fleet run UUID."};
      if(name==="query_fleet_gate_observations")return request("GET",`/fleet/runs/${input.runId}/gate-observations`);
      const body=FleetGateLinkInputSchema.safeParse({operationId:input.operationId,expectedVersion:input.expectedVersion,stopId:input.stopId,visitId:input.visitId,reason:input.reason});return body.success?request("POST",`/fleet/runs/${input.runId}/gate-links`,body.data):{error:"Select exact Gate observation and stop, current version and supplied reason."};
    }
    if(name==="query_fleet_saved_views")return request("GET","/fleet/views");
    if(name==="query_fleet_report"){const filters=FleetReportFilterSchema.safeParse({fleetId:input.fleetId,siteId:input.siteId,startsAt:input.startsAt,endsAt:input.endsAt});if(!filters.success)return {error:"Supply authorized exact Fleet report filters and UTC dates."};const query=new URLSearchParams(Object.entries(filters.data).filter(([,value])=>value!==undefined).map(([key,value])=>[key,String(value)]));return request("GET",`/fleet/reports${query.size?`?${query}`:""}`);}
    if (name === "prepare_fleet_equipment_replacement") {
      const run = FleetRunSchema.shape.id.safeParse(input.runId), body = FleetReplacementInputSchema.safeParse({ operationId: input.operationId, expectedVersion: input.expectedVersion, vehicleAssetId: input.vehicleAssetId, trailerAssetId: input.trailerAssetId, reason: input.reason });
      return run.success && body.success ? request("POST", "/fleet/runs/" + run.data + "/replacements", body.data) : { error: "Supply exact current run, replacement equipment, revision and actual reason." };
    }
    if (FLEET_REPLACEMENT_ACTIONS[name]) {
      if (input.action !== undefined && input.action !== FLEET_REPLACEMENT_ACTIONS[name]) return { error: "Named replacement operation conflicts with supplied action." };
      const run = FleetRunSchema.shape.id.safeParse(input.runId), id = FleetRunSchema.shape.id.safeParse(input.replacementId), body = FleetReplacementActionSchema.safeParse({ operationId: input.operationId, expectedVersion: input.expectedVersion, runExpectedVersion: input.runExpectedVersion, notes: input.notes, action: FLEET_REPLACEMENT_ACTIONS[name] });
      return run.success && id.success && body.success ? request("POST", "/fleet/runs/" + run.data + "/replacements/" + id.data + "/actions", body.data) : { error: "Supply exact replacement/run IDs and current revisions with actual notes." };
    }
    if(name==="prepare_fleet_cargo_transfer"){const keys=["operationId","sourceRunId","targetRunId","sourceExpectedVersion","targetExpectedVersion","sourceLoadId","targetLoadId","siteId","targetDeliveryStopId","quantity","reason"];const body=FleetCargoTransferInputSchema.safeParse(Object.fromEntries(keys.filter(key=>input[key]!==undefined).map(key=>[key,input[key]])));return body.success?request("POST","/fleet/cargo-transfers",body.data):{error:"Supply exact current source/recipient run, cargo, site and revision fields."};}
    if(FLEET_CARGO_ACTIONS[name]){if(input.action!==undefined&&input.action!==FLEET_CARGO_ACTIONS[name])return {error:"Named cargo operation conflicts with supplied action."};const id=FleetRunSchema.shape.id.safeParse(input.transferId),body=FleetCargoTransferActionSchema.safeParse({operationId:input.operationId,expectedVersion:input.expectedVersion,sourceExpectedVersion:input.sourceExpectedVersion,targetExpectedVersion:input.targetExpectedVersion,notes:input.notes,action:FLEET_CARGO_ACTIONS[name]});return id.success&&body.success?request("POST",`/fleet/cargo-transfers/${id.data}/actions`,body.data):{error:"Supply exact handoff ID, current record/run revisions and actual user notes."};}
    if(name==="edit_fleet_draft"){const runId=FleetRunSchema.shape.id.safeParse(input.runId),body=FleetDraftEditSchema.safeParse({operationId:input.operationId,expectedVersion:input.expectedVersion,title:input.title,schedule:input.schedule,stops:input.stops});return runId.success&&body.success?request("PATCH",`/fleet/runs/${runId.data}/draft`,body.data):{error:"Supply an exact draft run, explicit changed fields, current version and operation ID."};}
    if(name==="manage_fleet_saved_view"){if(!["save","archive"].includes(String(input.action)))return {error:"Select save or archive for the personal Fleet view."};const body=FleetSavedViewInputSchema.safeParse({operationId:input.operationId,viewId:input.viewId,expectedVersion:input.expectedVersion,action:input.action,name:input.name,filters:input.filters});return body.success?request("POST","/fleet/views",body.data):{error:"Supply exact personal saved view fields and current version."};}
    if(name==="query_fleet_maintenance"){
      if(input.maintenanceId!==undefined)return FleetRunSchema.shape.id.safeParse(input.maintenanceId).success?request("GET",`/fleet/maintenance/${input.maintenanceId}`):{error:"Select an exact maintenance UUID."};
      if(input.limit!==undefined&&(!Number.isInteger(input.limit)||Number(input.limit)<1||Number(input.limit)>50))return {error:"Maintenance page limit must be 1 to 50."};
      if(input.cursor!==undefined&&(typeof input.cursor!=="string"||!/^\d{1,10}$/.test(input.cursor)))return {error:"Use exact returned maintenance cursor."};
      const query=new URLSearchParams();if(input.limit!==undefined)query.set("limit",String(input.limit));if(input.cursor!==undefined)query.set("cursor",String(input.cursor));return request("GET",`/fleet/maintenance${query.size?`?${query}`:""}`);
    }
    if(["report_fleet_defect","manage_fleet_maintenance"].includes(name)){
      if(name==="manage_fleet_maintenance"&&!["create","triage","record_repair","release","cancel"].includes(String(input.action)))return {error:"Select a supported canonical Fleet maintenance action."};
      if(name==="report_fleet_defect"||input.action==="create"){
        const body=FleetMaintenanceCreateSchema.safeParse({operationId:input.operationId,fleetId:input.fleetId,assetId:input.assetId,runId:input.runId,kind:name==="report_fleet_defect"?"defect":"scheduled_service",title:input.title,notes:input.notes,dueAt:input.dueAt});return body.success?request("POST","/fleet/maintenance",body.data):{error:"Supply exact maintenance equipment and user-reported notes."};
      }
      if(!FleetRunSchema.shape.id.safeParse(input.maintenanceId).success)return {error:"Select exact maintenance UUID."};
      const body=FleetMaintenanceActionSchema.safeParse({operationId:input.operationId,expectedVersion:input.expectedVersion,action:input.action,notes:input.notes});return body.success?request("POST",`/fleet/maintenance/${input.maintenanceId}/actions`,body.data):{error:"Supply exact current maintenance version and authorized action."};
    }
    if(name==="set_fleet_preferences"){const parsed=FleetWorkspacePreferenceInputSchema.safeParse({expectedVersion:input.expectedVersion,defaultWorkspace:input.defaultWorkspace,selectedFleetId:input.selectedFleetId});return parsed.success?request("POST","/fleet/preferences",parsed.data):{error:"Supply exact current preference version and accessible fleet choice."};}
    if(name==="query_fleet_settings")return request("GET","/fleet/setup");
    if(name==="manage_fleet_settings"){const body=FleetSetupInputSchema.safeParse({expectedVersion:input.expectedVersion,enabled:input.enabled,fleets:input.fleets,grants:input.grants,supportGrants:input.supportGrants});return body.success?request("POST","/fleet/setup",body.data):{error:"Supply the exact current Fleet settings and version."};}
    if(name === "save_fleet_destination") {const {confirmed:_c,voiceSessionId:_v,idempotencyKey:_i,...business}=input;const value=z.object({operationId:z.uuid(),expectedVersion:z.number().int().positive(),destination:FleetDestinationInputSchema}).strict().safeParse(business);return value.success?request("POST","/fleet/destinations",value.data):{error:"Supply the current directory revision and reviewed destination fields."};}
    if(name === "save_fleet_ticket_plan") {const {ticketId,confirmed:_c,voiceSessionId:_v,idempotencyKey:_i,...fields}=input;const id=z.number().int().positive().safeParse(ticketId);const value=z.object({operationId:z.uuid(),expectedVersion:z.number().int().nonnegative(),mode:z.enum(["batch","singles"]).optional(),rateCents:z.number().int().min(0).max(100000000),closure:z.enum(["shift","day","manual"]),closesAt:z.string().datetime().nullable(),destinationIds:z.array(z.uuid()).min(1).max(30)}).strict().safeParse(fields);return id.success&&value.success?request("POST","/fleet/tickets/"+id.data+"/plan",value.data):{error:"Supply the exact ticket, current plan revision, explicit rate, closure and approved destinations."};}
    if(name === "query_fleet_billing_options") {const value=z.object({siteId:z.number().int().positive(),afeNumber:z.string().max(200),workDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict().safeParse(input);if(!value.success)return {error:"Supply exact origin site, AFE and work date."};return request("GET","/fleet/billing-options?"+new URLSearchParams({siteId:String(value.data.siteId),afeNumber:value.data.afeNumber,workDate:value.data.workDate}));}
    if(name === "finalize_fleet_ticket") {const {confirmed:_c,voiceSessionId:_v,idempotencyKey:_i,...fields}=input;const business={...fields,operationId:fleetInventoryOperationId(input)};const value=z.object({ticketId:z.number().int().positive(),operationId:z.uuid(),expectedVersion:z.number().int().positive()}).strict().safeParse(business);return value.success?request("POST",`/fleet/tickets/${value.data.ticketId}/finalize`,{operationId:value.data.operationId,expectedVersion:value.data.expectedVersion}):{error:"Supply exact ticket, current plan version and server-authorized operation ID."};}
    if(name === "query_fleet_ticket_plan") {const id=z.number().int().positive().safeParse(input.ticketId);return id.success?request("GET","/fleet/tickets/"+id.data+"/plan"):{error:"Select an exact ticket."};}
    if (name === "query_fleet_location_history") {
      const id=z.uuid().safeParse(input.runId);return id.success?request("GET","/fleet/runs/"+id.data+"/location-history"):{error:"Select an exact run UUID."};
    }
    if (name === "query_fleet_commercial_settings" || name === "recommend_fleet_destinations") {
      const values=z.object({siteId:z.number().int().positive().optional(),material:z.string().max(80).optional()}).strict().safeParse(input);
      if(!values.success || name === "recommend_fleet_destinations" && !values.data.siteId)return {error:"Select an authorized origin site."};
      const q=new URLSearchParams();if(values.data.siteId)q.set("siteId",String(values.data.siteId));if(values.data.material)q.set("material",values.data.material);
      return request("GET",(name === "recommend_fleet_destinations"?"/fleet/destinations/recommend":"/fleet/commercial")+(q.size?"?"+q:""));
    }
    if (name === "query_fleet_capabilities") return request("GET", "/fleet/overview");
    if (["query_fleet_briefing", "query_fleet_runs"].includes(name)) {
      if (input.limit !== undefined && (!Number.isInteger(input.limit) || Number(input.limit) < 1 || Number(input.limit) > 50)) return {error:"Fleet page limit must be an integer from 1 to 50."};
      if (input.cursor !== undefined && (typeof input.cursor !== "string" || !/^\d{1,10}:\d{1,10}$/.test(input.cursor))) return {error:"Use the exact returned Fleet nextCursor."};
      const query = new URLSearchParams();
      if (input.limit !== undefined) query.set("limit", String(input.limit));
      if (input.cursor !== undefined) query.set("cursor", String(input.cursor));
      return request("GET", `/fleet/overview${query.size ? `?${query}` : ""}`);
    }
    if (name === "query_fleet_resources") return request("GET", "/fleet/resources");
    const runId = required(input.runId, "run id");
    if(typeof runId==="string"&&!FleetRunSchema.shape.id.safeParse(runId).success)return {error:"Select an exact Fleet run UUID."};
    if (name === "query_fleet_equipment_replacements") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}/replacements`) : runId;
    if (name === "query_fleet_cargo_transfers") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}/cargo-transfers`) : runId;
    if (name === "query_fleet_evidence") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}/evidence`) : runId;
    if (name === "query_fleet_review_packet") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}/review-packet`) : runId;
    if (name === "query_fleet_run_eta") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}/eta`) : runId;
    if (name === "query_fleet_run_detail") return typeof runId === "string" ? request("GET", `/fleet/runs/${runId}`) : runId;
    const keys=["operationId","expectedVersion","action","fleetId","title","driverUserId","vehicleAssetId","trailerAssetId","stops","schedule","billing","inspectionResponses","manifestValues","reason","stopId","inspectionOutcome","notes","loadId","commodity","quantity","unit","manifestReference","deliveryReference","billingQuantity","decision","capturedAt","source","reading","ticketId"];
    const fields=Object.fromEntries(keys.filter(key=>input[key]!==undefined).map(key=>[key,input[key]]));
    const validActions: Record<string,string[]> = {manage_fleet_run:["create","dispatch","reassign","cancel","link_ticket"],transition_fleet_run:["inspect","start","arrive_stop","depart_stop","record_load","record_delivery","submit_closeout","pause","resume","record_fuel","record_meter"]};
    if(validActions[name]&&!validActions[name].includes(String(input.action)))return {error:"This Fleet action is unavailable through this tool."};
    if (name === "manage_fleet_run" && input.action === "create") {
      const { action: _action, expectedVersion: _version, ...create }=fields;
      const parsed=CreateFleetRunSchema.safeParse({...create,operationId:fleetInventoryOperationId(input)});return parsed.success?request("POST","/fleet/runs",parsed.data):{error:"Supply the exact Fleet creation fields and server-authorized operation ID."};
    }
    if (typeof runId !== "string") return runId;
    const parsed=FleetActionInputSchema.safeParse({...fields,action:name==="acknowledge_fleet_assignment"?"acknowledge":name==="review_fleet_closeout"?"review":input.action});
    return parsed.success?request("POST", "/fleet/runs/"+runId+"/actions",parsed.data):{error:"Supply the exact Fleet action fields, current version and server-authorized operation ID."};
  }
  const resourceId = encoded(input.resourceId ?? input.id ?? input.assetId ?? input.tripId ?? input.eventId ?? input.invitationId);
  if (name === "query_field_trip_eta") {
    const tripId = required(input.resourceId, "trip resourceId");
    return typeof tripId === "string" ? request("GET", `/implementation-a/trips/${tripId}/eta`) : tripId;
  }
  if (name === "query_operations_displays" || name === "prepare_operations_displays_action")
    return request("GET", "/implementation-a/operations-displays");
  if(name === "query_ticket_invoice_candidates"){
    try{return request("GET",ticketInvoiceCandidatesPath(input));}catch{return {error:"Supply a bounded current invoice candidate page."};}
  }
  if (name === "confirm_operations_displays_action") {
    try { return displayActionRequest(input); }
    catch { return { error: "Supply exact saved display ID, updatedAt, supported monitor/action/site or meeting and reason. Pairing and registration remain device-only." }; }
  }
  if(name === "prepare_ticket_invoices") {
    try {
      const {operationId,confirmed:_confirmed,idempotencyKey:_idempotencyKey,voiceSessionId:_voiceSessionId,...fields}=input;
      return request("POST","/invoices/ticket-preparation/execute",ticketInvoicePreparationCommand(fields,z.uuid().parse(operationId)));
    } catch { return {error:"Supply exact approved ticket versions and recorded invoice chronology basis."}; }
  }
  if(name === "query_calendar_reschedule_snapshot") {
    try { const args=z.object({occurrenceId:z.uuid()}).strict().parse(input);return request("GET",`/work-hub/calendar-reschedule/${args.occurrenceId}/snapshot`); }
    catch {return {error:"Supply the exact saved meeting occurrence."};}
  }
  if(name === "reschedule_work_hub_meeting") {
    try {const {operationId,confirmed:_confirmed,idempotencyKey:_idempotencyKey,voiceSessionId:_voiceSessionId,...fields}=input;return calendarRescheduleRequest(fields,z.uuid().parse(operationId));}
    catch {return {error:"Supply the exact saved snapshot, UTC interval and unchanged meeting timezone."};}
  }
  if(name === "query_work_hub_meeting_responses") {
    try{const args=CALENDAR_RESPONSE_READ_INPUT.parse(input);return request("GET",`/work-hub/calendar-response/${args.occurrenceId}/snapshot`);}catch{return{error:"Supply the exact saved meeting occurrence."};}
  }
  if(name === "query_work_hub_away_responder" || name === "query_work_hub_away_channels") {
    try{AWAY_RESPONDER_READ_INPUT.parse(input);return request("GET",name === "query_work_hub_away_channels"?"/work-hub/away-responder/channels":"/work-hub/away-responder");}catch{return{error:"Read only your current account away settings or joined writable channels."};}
  }
  if(name === "manage_work_hub_away_responder") {
    try{const {operationId,confirmed:_confirmed,idempotencyKey:_idempotencyKey,voiceSessionId:_voiceSessionId,...fields}=input;return awayResponderRequest(fields,z.uuid().parse(operationId));}catch{return{error:"Supply the exact reviewed away action and current revision."};}
  }
  if(name === "respond_work_hub_meeting_invitation") {
    try{const {operationId,confirmed:_confirmed,idempotencyKey:_idempotencyKey,voiceSessionId:_voiceSessionId,...fields}=input;return calendarResponseRequest(fields,z.uuid().parse(operationId));}catch{return{error:"Supply your exact current invitation snapshot and accepted or declined response."};}
  }
  if (name.includes("asset_custody")) {
    const assetPayload = { ...withoutNulls(payload), ...(Array.isArray(payload.aliases) ? { aliases: payload.aliases.map(value => withoutNulls(record(value))) } : {}), ...(payload.alias ? { alias: withoutNulls(record(payload.alias)) } : {}) };
    const actions = ["create", "provisional", "aliases", "checkout", "return", "transfer", "condition", "hold", "release_hold", "merge", "policy", "verify-issued", "loss_report", "identifier_claim", "respond_identifier_claim", "withdraw_identifier_claim", "resolve_identifier_claim"];
    if (action === "policy") {
      const category=z.string().trim().min(1).max(80).safeParse(payload.category);
      if(!category.success)return {error:"Supply the exact Inventory category policy."};
      const path=`/implementation-a/assets/policies/${encoded(category.data)}`;
      if(name !== "confirm_asset_custody_action")return request("GET",path);
      const parsed=InventoryPolicyCommandSchema.safeParse({operationId:input.operationId,expectedVersion:input.expectedVersion,confirmed:true,policy:payload.policy});
      return parsed.success?request("PUT",path,parsed.data):{error:"Review the exact current category policy and version before saving."};
    }
    if (name === "query_asset_custody") {
      if (resourceId) return request("GET", `/implementation-a/assets/${resourceId}`);
      if (input.alias !== undefined) {
        const alias = record(input.alias);
        if (!["vin", "plate", "serial", "asset_tag", "model", "other"].includes(String(alias.kind)) || typeof alias.value !== "string" || !alias.value.trim()) return { error: "Supply an exact valid asset identifier." };
        return request("GET", queryPath("/implementation-a/assets/find", { kind: alias.kind, value: alias.value, jurisdiction: alias.jurisdiction }));
      }
      if (input.checkedOutLongerThanDays !== undefined) {
        if (!Number.isSafeInteger(input.checkedOutLongerThanDays) || Number(input.checkedOutLongerThanDays) < 1 || Number(input.checkedOutLongerThanDays) > 36500) return { error: "Supply a custody age of 1 to 36500 days." };
        return request("GET", queryPath("/implementation-a/assets", { checkedOutLongerThanDays: input.checkedOutLongerThanDays }));
      }
      return request("GET", "/implementation-a/assets");
    }
    if (!actions.includes(action)) return unsupported("asset custody");
    if (action === "provisional") {
      const alias = record(payload.alias);
      const value = typeof alias.value === "string" ? alias.value.trim() : "";
      const jurisdiction = typeof alias.jurisdiction === "string" ? alias.jurisdiction.trim() : undefined;
      if (!["vin", "plate", "serial", "asset_tag", "model", "other"].includes(String(alias.kind)) || !value || value.length > 200 || alias.jurisdiction != null && (!jurisdiction || jurisdiction.length < 2 || jurisdiction.length > 32)) return { error: "Supply an exact valid asset identifier." };
      const identifier = { kind: alias.kind, value, ...(jurisdiction ? { jurisdiction } : {}) };
      return name === "prepare_asset_custody_action"
        ? request("GET", queryPath("/implementation-a/assets/find", identifier))
        : request("POST", "/implementation-a/assets/provisional", { identifier });
    }
    if (action === "create") return name === "prepare_asset_custody_action" ? request("GET", "/implementation-a/assets") : request("POST", "/implementation-a/assets", { ...assetPayload, responsibleOwner: input.owner });
    if (!resourceId) return { error: "A valid asset id is required." };
    if (name === "prepare_asset_custody_action") return request("GET", `/implementation-a/assets/${resourceId}${["respond_identifier_claim", "withdraw_identifier_claim"].includes(action) ? "/identifier-claims" : ""}`);
    if (!Number.isSafeInteger(input.expectedVersion) || Number(input.expectedVersion) < 1)
      return { error: "Read the current asset version before confirming custody." };
    if(action === "merge") {
      const parsed=InventoryMergeCommandSchema.safeParse({...assetPayload,operationId:input.operationId,expectedVersion:input.expectedVersion,confirmed:true});
      return parsed.success?request("POST",`/implementation-a/assets/${resourceId}/merge`,parsed.data):{error:"Supply both exact current asset revisions and the reviewed merge reason."};
    }
    if (action === "release_hold") {
      const holdId = encoded(payload.holdId);
      if (!holdId || !z.uuid().safeParse(payload.holdId).success || !z.uuid().safeParse(input.operationId).success || typeof payload.reason !== "string" || !payload.reason.trim() || payload.reason.trim().length > 2000) return { error: "Supply an exact Inventory hold ID and release reason." };
      return request("POST", `/implementation-a/assets/${resourceId}/holds/${holdId}/release`, { operationId: input.operationId, expectedVersion: input.expectedVersion, reason: payload.reason.trim() });
    }
    if (action === "loss_report") return request("POST", `/implementation-a/assets/${resourceId}/loss-report`, { operationId: input.operationId, expectedVersion: input.expectedVersion, condition: payload.condition, reason: payload.reason, confirmed: true });
    if (action === "identifier_claim") return request("POST", `/implementation-a/assets/${resourceId}/identifier-claims`, { operationId: input.operationId, claimId: input.operationId, expectedVersion: input.expectedVersion, alias: payload.alias, reason: payload.reason, confirmed: true });
    if (["respond_identifier_claim", "withdraw_identifier_claim"].includes(action)) {
      const parsed = z.object({ claimId: z.uuid(), reason: z.string().trim().min(1).max(2000) }).strict().safeParse(payload);
      if (!parsed.success || !z.number().int().positive().safeParse(input.expectedVersion).success) return { error: "An exact own claim, version and actual explanation are required; attachments are not supported." };
      return request("POST", `/implementation-a/assets/${resourceId}/identifier-claims/${encoded(parsed.data.claimId)}/${action === "respond_identifier_claim" ? "respond" : "withdraw"}`, { operationId: input.operationId, expectedVersion: input.expectedVersion, reason: parsed.data.reason, confirmed: true });
    }
    if (action === "resolve_identifier_claim") { const claimId = encoded(payload.claimId); if (!z.uuid().safeParse(payload.claimId).success) return { error: "An exact claim ID is required." }; return request("POST", `/implementation-a/assets/${resourceId}/identifier-claims/${claimId}/resolve`, { operationId: input.operationId, expectedVersion: input.expectedVersion, decision: payload.decision, reason: payload.reason, ...(payload.correctedAlias ? { correctedAlias: payload.correctedAlias } : {}), confirmed: true }); }
    return request("POST", `/implementation-a/assets/${resourceId}/${action}`, { ...assetPayload, operationId: input.operationId, expectedVersion: input.expectedVersion, confirmed: true });
  }
  const readPaths: Record<string, string> = {
    query_asset_transfer_recipients: z.uuid().safeParse(input.assetId).success ? `/implementation-a/assets/${encoded(input.assetId)}/transfer-recipients` : "",
    query_asset_identifier_review_queue: "/implementation-a/asset-identifier-claims",
    query_asset_identifier_claims: resourceId ? `/implementation-a/assets/${resourceId}/identifier-claims` : "",
    query_ticket_assignment_candidates: queryPath("/implementation-a/workforce/ticket-assignment-candidates", { vendorId: input.vendorId, name: input.name, limit: input.limit }),
    query_account_invitations: "/implementation-a/account-invitations",
    query_workforce_coverage: queryPath("/implementation-a/workforce/coverage", { startsAt: input.startsAt, endsAt: input.endsAt, limit: input.limit, cursor: input.cursor }),
    query_asset_custody: "/implementation-a/assets",
    query_field_trips: resourceId ? `/implementation-a/trips/${resourceId}` : "/implementation-a/trips",
    query_incident_response: resourceId ? `/implementation-a/safety/incidents/${resourceId}` : "/implementation-a/safety/incidents",
    query_worker_subscriptions: "/implementation-a/subscriptions",
  };
  if (name === "query_asset_transfer_recipients" && !z.uuid().safeParse(input.assetId).success) return { error: "An exact asset ID is required." };
  if (name === "query_asset_identifier_claims" && !resourceId) return { error: "An exact asset ID is required." };
  if (readPaths[name]) return request("GET", readPaths[name]);
  if (name.startsWith("prepare_") && name.endsWith("_action")) {
    const queryName = name.replace(/^prepare_/, "query_").replace(/_action$/, "");
    const path = readPaths[queryName];
    return path
      ? request("GET", queryPath(path, { prepareAction: action, resourceId }))
      : unsupported("prepared capability");
  }
  if (!name.startsWith("confirm_") || !name.endsWith("_action")) return null;
  if (name === "confirm_account_invitations_action") {
    if (action === "create") return request("POST", "/implementation-a/account-invitations", payload);
    if (!resourceId) return { error: "A valid invitation id is required." };
    if (action === "resend") return request("POST", `/implementation-a/account-invitations/${resourceId}/resend`, payload);
    if (action === "revoke") return request("DELETE", `/implementation-a/account-invitations/${resourceId}`, payload);
  }
  if (name === "confirm_workforce_coverage_action") {
    if (action === "assign") return request("POST", "/implementation-a/workforce/assignments", direct(input));
    if (!resourceId) return { error: "A valid assignment or coverage id is required." };
    if (action === "acknowledge") return request("PATCH", `/implementation-a/workforce/assignments/${resourceId}/acknowledge`, direct(input));
    if (["evaluate", "escalate"].includes(action)) return request("POST", `/implementation-a/workforce/coverage/${resourceId}/${action}`, payload);
  }
  if (name === "confirm_asset_custody_action") {
    if (!resourceId) return { error: "A valid asset id is required." };
    if (["checkout", "return", "transfer", "condition", "hold", "merge"].includes(action)) return request("POST", `/implementation-a/assets/${resourceId}/${action}`, payload);
  }
  if (name === "confirm_field_trips_action") {
    if (action === "start") return request("POST", "/implementation-a/trips", direct(input, { owner: input.owner }));
    if (!resourceId) return { error: "A valid trip id is required." };
    if (["location", "pause", "resume"].includes(action)) return request("POST", `/implementation-a/trips/${resourceId}/${action}`, payload);
    if (action === "complete") return request("POST", `/implementation-a/trips/${resourceId}/complete`, direct(input));
  }
  if (name === "confirm_incident_response_action") {
    if (action === "report") return request("POST", "/safety/events", payload);
    if (action === "create") return request("POST", "/implementation-a/safety/incidents", payload);
    if (!resourceId) return { error: "A valid safety event id is required." };
    if (["escalate", "acknowledge", "evidence", "hold", "close"].includes(action)) return request("POST", `/implementation-a/safety/incidents/${resourceId}/${action}`, payload);
  }
  if (name === "confirm_worker_subscriptions_action") {
    if (action === "create") return request("POST", "/implementation-a/subscriptions", direct(input));
    if (action === "update" && resourceId) return request("PUT", `/implementation-a/subscriptions/${resourceId}`, { ...payload, expectedVersion: payload.expectedVersion ?? input.expectedVersion });
  }
  return unsupported("capability");
}
export function resolveWorkHubToolRequest(
  name: string,
  rawInput: unknown,
): WorkHubToolRequest | null {
  const input = record(rawInput);
  const equipment = equipmentToolRequest(name,input);
  if(equipment)return equipment;
  const training=trainingToolRequest(name,input);
  if(training)return training;
  if (name === "query_gate_setup_progress") return Object.keys(input).length === 0
    ? request("GET", "/account-next-steps") : { error: "Gate setup progress uses only your signed-in company; no user, company or record override is accepted." };
  const payload = record(input.payload);
  const native = nativeOperationsToolRequest(name, input);
  if (native) return native;
  let target: string | WorkHubToolRequest;

  switch (name) {
    case "list_work_hub_library": return request("GET",`/work-hub/library${input.archived===true?"?archived=true":""}`);
    case "get_library_options": return request("GET","/work-hub/library/options");
    case "list_library_bundles": return request("GET","/work-hub/bundles");
    case "get_library_checklist": return request("GET","/work-hub/library/to-complete");
    case "get_library_assignments": return request("GET","/work-hub/library/assignments");
    case "preview_library_assignment": return request("POST","/work-hub/library/assignment-preview",payload);
    case "assign_library_item": return request("POST","/work-hub/library/assign",envelope(input));
    case "get_work_hub_library":
    case "get_library_bundle":
    case "get_library_poll_results":
    case "manage_library_item":
    case "manage_library_bundle": {
      const bundle=name.includes("bundle"),action=String(input.action??"");
      if(name.startsWith("manage")&&action==="create") return request("POST",bundle?"/work-hub/bundles":"/work-hub/library",envelope(input));
      const id=z.uuid().safeParse(input.itemId);if(!id.success)return {error:"Supply an exact library item UUID."};
      const base=`/work-hub/${bundle?"bundles":"library"}/${id.data}`;
      if(name==="get_library_poll_results")return request("GET",`${base}/results`);
      if(name.startsWith("get"))return request("GET",base);
      if(!Number.isInteger(input.expectedVersion)||Number(input.expectedVersion)<0)return {error:"Read the current library version first."};
      if(action==="update")return request("PATCH",base,envelope(input));
      if(action==="onboarding"&&bundle)return request("POST",`${base}/onboarding-rule`,envelope(input));
      if(["revise","publish","archive"].includes(action))return request("POST",`/work-hub/library/${id.data}/${action}`,envelope(input));
      return {error:"Unsupported library action."};
    }
    case "get_library_assignment":
    case "get_library_assignment_progress":
    case "respond_library_assignment":
    case "manage_library_assignment": {
      const id=z.uuid().safeParse(input.instanceId);if(!id.success)return {error:"Supply an exact assignment UUID."};
      if(name==="get_library_assignment_progress")return request("GET",`/work-hub/library/assignments/${id.data}`);
      const base=`/work-hub/library/instances/${id.data}`;
      if(name==="get_library_assignment")return request("GET",base);
      if(!Number.isInteger(input.expectedVersion)||Number(input.expectedVersion)<0)return {error:"Read the current assignment version first."};
      const action=String(name==="respond_library_assignment"?input.mode:input.action),allowed=name==="respond_library_assignment"?["progress","attempt","complete"]:["cancel","exempt","attempt-reset"];
      return allowed.includes(action)?request("POST",`${base}/${action}`,envelope(input)):{error:"Unsupported assignment action."};
    }
    case "list_form_campaigns": return request("GET","/work-hub/form-campaigns");
    case "get_form_campaign_options": return request("GET","/work-hub/form-campaigns/options");
    case "create_form_campaign": return request("POST","/work-hub/form-campaigns",envelope(input));
    case "get_form_campaign":
    case "update_form_campaign":
    case "publish_form_campaign":
    case "pause_form_campaign": {
      const id=z.uuid().safeParse(input.campaignId);if(!id.success)return {error:"Supply an exact campaign UUID."};const base=`/work-hub/form-campaigns/${id.data}`;
      if(name==="get_form_campaign")return request("GET",base);
      if(name==="update_form_campaign")return request("PATCH",base,envelope(input));
      return request("POST",`${base}/${name==="publish_form_campaign"?"publish":"pause"}`,envelope(input,{}));
    }
    case "get_assigned_form":
    case "submit_form_campaign_response": {
      const id=z.uuid().safeParse(input.instanceId);if(!id.success)return {error:"Supply your exact assigned form instance UUID."};const base=`/work-hub/form-campaigns/instances/${id.data}`;
      return name==="get_assigned_form"?request("GET",base):request("POST",`${base}/respond`,envelope(input));
    }
    case "list_live_meetings": return request("GET","/work-hub/live-meetings");
    case "get_live_meeting":
    case "request_meeting_admission":
    case "decide_meeting_admission":
    case "invite_live_meeting_members":
    case "change_meeting_admission": {
      const parsed=z.uuid().safeParse(input.occurrenceId);if(!parsed.success)return {error:"Supply an exact meeting occurrence UUID."};
      const base=`/work-hub/live-meetings/${parsed.data}`;
      if(name==="get_live_meeting")return request("GET",base);
      if(name==="request_meeting_admission")return request("POST",`${base}/request-admission`,envelope(input,{}));
      if(name==="decide_meeting_admission") {const target=z.number().int().positive().safeParse(input.targetUserId);if(!target.success || !["admit","decline"].includes(String(payload.decision)))return {error:"Supply an exact requester ID and admit/decline decision."};return request("POST",`${base}/admission/${target.data}`,envelope(input));}
      if(name==="invite_live_meeting_members")return request("POST",`${base}/invitations`,envelope(input));
      return request("PATCH",`${base}/admission-mode`,envelope(input));
    }
    case "start_live_meeting": return request("POST","/work-hub/live-meetings",envelope(input));
    case "get_work_hub_settings": return request("GET", "/auth/me");
    case "get_work_hub_connections": return request("GET", "/work-hub/connectors/microsoft-365");
    case "set_work_hub_language":
      return ["en", "es", "pt"].includes(String(input.language)) ? request("PATCH", "/auth/me/language", { language: input.language }) : unsupported("language");
    case "preview_work_hub_role_export":
      if (!["payroll", "quickbooks-time", "assets", "staffing", "safety"].includes(String(input.dataset))) return unsupported("export dataset");
      return request("POST", "/work-hub/exports/implementation-a/preview", { dataset: input.dataset, scope: { ownerOrgType: record(input.owner).type, ownerOrgId: record(input.owner).id } });
    case "get_work_hub_gate_locations":
      return request("GET", input.siteId ? queryPath("/gate-locations", { siteId: input.siteId }) : "/gate-locations/sites");
    case "prepare_work_hub_gate_location":
      return request("POST", "/gate-locations/preview", withoutNulls(payload));
    case "confirm_work_hub_gate_location":
      if (!id(input.confirmation)) return { error: "Preview the exact gate values first." };
      return request("POST", "/gate-locations", { ...withoutNulls(payload), confirmation: input.confirmation, idempotencyKey: input.operationId });
    case "prepare_work_hub_profile":
      return request("GET", "/field/me");
    case "confirm_work_hub_profile":
      if (!Object.keys(withoutNulls(payload)).length || Object.keys(payload).some(key => !["firstName", "lastName", "jobTitle", "phone", "pecExpirationDate"].includes(key))) return unsupported("profile field");
      return request("PATCH", "/field/me", withoutNulls(payload));
    case "get_work_hub_briefing":
      return request("GET", "/work-hub/home");
    case "search_work_hub":
      return request("GET", queryPath("/work-hub/search", {
        q: input.query,
        start: input.start,
        end: input.end,
        type: Array.isArray(input.types) ? input.types.join(",") : input.type,
        cursor: input.cursor,
      }));
    case "get_work_hub_activity":
      return request("GET", queryPath("/work-hub/activity", { q: input.query }));
    case "find_work_hub_people":
      return request("GET", queryPath("/work-hub/people", { search: input.query }));
    case "list_work_hub_crews":
      return request("GET", "/work-hub/crews");
    case "get_work_hub_crew_members":
      target = required(input.crewId, "crew id");
      return typeof target === "string"
        ? request("GET", `/work-hub/crews/${target}/members`)
        : target;
    case "manage_work_hub_crew":
      if (input.action === "create")
        return request("POST", "/work-hub/crews", direct(input, { owner: input.owner }));
      target = required(input.crewId, "crew id");
      if (typeof target !== "string") return target;
      if (input.action === "update")
        return request("PATCH", `/work-hub/crews/${target}`, payload);
      return unsupported("crew");
    case "manage_work_hub_crew_member":
      target = required(input.crewId, "crew id");
      if (typeof target !== "string") return target;
      if (input.action === "add")
        return request("POST", `/work-hub/crews/${target}/members`, {
          userId: input.userId,
          ...payload,
        });
      if (input.action === "remove") {
        const userId = required(input.userId, "user id");
        return typeof userId === "string"
          ? request("DELETE", `/work-hub/crews/${target}/members/${userId}`)
          : userId;
      }
      return unsupported("crew member");
    case "list_work_hub_channels":
      return request("GET", input.crewId
        ? queryPath("/work-hub/channels", { crewId: input.crewId })
        : "/work-hub/channels");
    case "list_work_hub_channel_members":
      target = required(input.channelId, "channel id");
      return typeof target === "string"
        ? request("GET", `/work-hub/channels/${target}/members`)
        : target;
    case "manage_work_hub_channel":
      if (input.action === "create")
        return request("POST", "/work-hub/channels", envelope(input));
      target = required(input.channelId, "channel id");
      if (typeof target !== "string") return target;
      if (input.action === "delete")
        return request("DELETE", `/work-hub/channels/${target}`, envelope(input));
      return unsupported("channel");
    case "manage_work_hub_channel_member":
      target = required(input.channelId, "channel id");
      if (typeof target !== "string") return target;
      if (input.action === "add")
        return typeof input.email === "string" && input.email.trim()
          ? request("POST", `/work-hub/channels/${target}/members`, {
              email: input.email.trim(),
            })
          : { error: "A valid member email is required." };
      if (input.action === "invite")
        return typeof input.userId === "number" &&
          Number.isSafeInteger(input.userId) &&
          input.userId > 0
          ? request("POST", `/work-hub/channels/${target}/invitations`, {
              recipientUserId: input.userId,
            })
          : { error: "A valid recipient user id is required." };
      return unsupported("channel member");
    case "list_work_hub_messages":
      target = required(input.channelId, "channel id");
      return typeof target === "string"
        ? request("GET", queryPath(`/work-hub/channels/${target}/messages`, { before: input.before }))
        : target;
    case "send_work_hub_message":
      target = required(input.channelId, "channel id");
      return typeof target === "string"
        ? request("POST", `/work-hub/channels/${target}/messages`, envelope(input, {
            body: input.body,
            parentMessageId: input.replyToId,
            mentionUserIds: payload.mentionUserIds ?? [],
            kind: payload.kind ?? "text",
          }))
        : target;
    case "manage_work_hub_message": {
      const channel = required(input.channelId, "channel id");
      const message = required(input.messageId, "message id");
      if (typeof channel !== "string") return channel;
      if (typeof message !== "string") return message;
      const path = `/work-hub/channels/${channel}/messages/${message}`;
      if (input.action === "edit")
        return request("PATCH", path, envelope(input, { body: input.body }));
      if (input.action === "delete") return request("DELETE", path, envelope(input));
      return unsupported("message");
    }
    case "react_work_hub_message": {
      const channel = required(input.channelId, "channel id");
      const message = required(input.messageId, "message id");
      if (typeof channel !== "string") return channel;
      if (typeof message !== "string") return message;
      const reaction = z.object({ emoji: z.string().trim().min(1).max(16), action: z.enum(["add", "remove"]).optional() }).safeParse({ emoji: input.reaction, ...(input.action === undefined ? {} : { action: input.action }) });
      if (!reaction.success) return unsupported("reaction");
      return request("POST", `/work-hub/channels/${channel}/messages/${message}/reactions`, envelope(input, reaction.data));
    }
    case "mark_work_hub_channel_read":
      target = required(input.channelId, "channel id");
      return typeof target === "string"
        ? request("PUT", `/work-hub/channels/${target}/read-cursor`, {
            lastMessageId: input.messageId ?? null,
          })
        : target;
    case "list_work_hub_notes":
      target = required(input.channelId, "channel id");
      return typeof target === "string"
        ? request("GET", `/work-hub/channels/${target}/notes`)
        : target;
    case "manage_work_hub_note": {
      const channel = required(input.channelId, "channel id");
      if (typeof channel !== "string") return channel;
      if (input.action === "create")
        return request("POST", `/work-hub/channels/${channel}/notes`, envelope(input));
      const note = required(input.noteId, "note id");
      if (typeof note !== "string") return note;
      return input.action === "update"
        ? request("PATCH", `/work-hub/channels/${channel}/notes/${note}`, envelope(input))
        : unsupported("note");
    }
    case "manage_work_hub_chat":
      return typeof input.recipientUserId === "number" &&
        Number.isSafeInteger(input.recipientUserId) &&
        input.recipientUserId > 0
        ? request("POST", "/work-hub/chats", {
            recipientUserId: input.recipientUserId,
            ...(typeof input.name === "string" && input.name.trim()
              ? { name: input.name.trim() }
              : {}),
          })
        : { error: "A valid recipient user id is required." };
    case "respond_work_hub_invitation":
      target = required(input.invitationId, "invitation id");
      return typeof target === "string"
        ? request("POST", `/work-hub/invitations/${target}/respond`, {
            accept: input.response === "accept",
          })
        : target;
    case "set_work_hub_preferences":
      return request("PUT", "/work-hub/preferences", payload);

    case "get_task_ticket_options":
      return request("GET", queryPath("/work-hub/task-ticket-options", { number: input.number, ownerType: input.ownerType, ownerId: input.ownerId }));
    case "get_ticket_task_work":
      return request("GET", `/tickets/${Number(input.ticketId)}/linked-tasks`);
    case "manage_task_ticket_work":
      target = required(input.taskId, "task id");
      if (typeof target !== "string") return target;
      if (input.action === "attach") return request("POST", `/work-hub/tasks/${target}/ticket-link`, envelope(input));
      if (input.action === "record") return request("POST", `/work-hub/tasks/${target}/work-contributions`, envelope(input));
      return unsupported("task ticket work");
    case "list_work_hub_tasks":
      return request("GET", queryPath("/work-hub/tasks", {
        paginated: "1",
        ownerOrgType: input.ownerOrgType,
        ownerOrgId: input.ownerOrgId,
        cursor: input.cursor,
        limit: input.limit,
        task: input.taskId,
        status: input.status,
        assigneeUserId: input.assigneeUserId,
      }));
    case "manage_work_hub_task":
      if (input.action === "create")
        return request("POST", "/work-hub/tasks", envelope(input));
      target = required(input.taskId, "task id");
      if (typeof target !== "string") return target;
      if (!["update", "complete", "cancel"].includes(String(input.action)))
        return unsupported("task");
      {
        if (input.action === "complete" || input.action === "update" && payload.status === "completed") {
          if (typeof payload.resolution !== "string" || !payload.resolution.trim()) return {error:"A resolution is required before completing this task."};
          return request("PATCH", `/work-hub/tasks/${target}`, envelope(input, {action:"complete",resolution:payload.resolution}));
        }
        if (input.action === "cancel") return request("PATCH", `/work-hub/tasks/${target}`, envelope(input, {action:"cancel"}));
        const status =
          input.action === "complete"
            ? "completed"
            : input.action === "cancel"
              ? "cancelled"
              : payload.status;
        if (status !== undefined && !["open", "in_progress", "completed", "cancelled"].includes(String(status)))
          return { error: "A valid task status is required." };
        return request("PATCH", `/work-hub/tasks/${target}`, envelope(input, {
          ...(input.action === "update" ? payload : {}),
          ...(status !== undefined ? { status } : {}),
        }));
      }
    case "manage_work_hub_form_template":
    case "manage_work_hub_checklist_template": {
      const kind = name.includes("form") ? "forms" : "checklists";
      if (input.action === "create")
        return request("POST", `/work-hub/admin/${kind}`, envelope(input));
      target = required(input.templateId, "template id");
      return typeof target === "string" && input.action === "assign"
        ? request("POST", `/work-hub/admin/${kind}/${target}/assign`, envelope(input))
        : unsupported(`${kind.slice(0, -1)} template`);
    }
    case "respond_work_hub_form":
    case "respond_work_hub_checklist": {
      const kind = name.includes("_form") ? "forms" : "checklists";
      target = required(kind === "forms" ? input.formId : input.checklistId, `${kind.slice(0, -1)} id`);
      return typeof target === "string"
        ? request("POST", `/work-hub/${kind}/${target}/${kind === "forms" ? "submit" : "respond"}`, envelope(input))
        : target;
    }
    case "get_ticket_preparation":
    case "save_ticket_preparation":
    case "record_ticket_routing_event": {
      const parsed = z.coerce.number().int().positive().safeParse(input.ticketId);
      if (!parsed.success) return { error: "Supply an exact authorized ticket ID." };
      const path = `/tickets/${parsed.data}/routing`;
      if (name === "get_ticket_preparation") return request("GET", path);
      if (!z.uuid().safeParse(input.operationId).success || !z.number().int().nonnegative().safeParse(input.expectedVersion).success)
        return { error: "Read the current preparation document and supply its exact version and a UUID operation ID." };
      return request(name === "save_ticket_preparation" ? "PUT" : "POST", path + (name === "record_ticket_routing_event" ? "/events" : ""), { ...payload, operationId: input.operationId, expectedVersion: input.expectedVersion });
    }
    case "get_ticket_approval_route": {
      const parsed = z.object({ ticketId: z.coerce.number().int().positive(), owner: z.object({ type: z.enum(["vendor", "partner"]), id: z.number().int().positive() }) }).safeParse(input);
      return parsed.success ? request("GET", queryPath(`/work-hub/tickets/${parsed.data.ticketId}/approval-route`, { ownerType: parsed.data.owner.type, ownerId: parsed.data.owner.id })) : { error: "Supply a current ticket ID and its authorized company owner." };
    }
    case "manage_work_hub_approval":
      if (input.action === "request")
        return request("POST", "/work-hub/admin/approvals", envelope(input));
      target = required(input.approvalId, "approval id");
      return typeof target === "string" && ["approve", "reject"].includes(String(input.action))
        ? request("POST", `/work-hub/admin/approvals/${target}/decide`, envelope(input, {
            ...payload,
            decision: input.action === "approve" ? "approved" : "rejected",
          }))
        : typeof target === "string" ? unsupported("approval") : target;
    case "manage_work_hub_announcement":
      if (input.action === "publish")
        return request("POST", "/work-hub/announcements", envelope(input));
      target = required(input.announcementId, "announcement id");
      return typeof target === "string" && input.action === "acknowledge"
        ? request("POST", `/work-hub/announcements/${target}/acknowledge`)
        : typeof target === "string" ? unsupported("announcement") : target;
    case "manage_work_hub_shift":
      if (input.action === "create")
        return request("POST", "/work-hub/shifts", envelope(input));
      target = required(input.shiftId, "shift id");
      if (typeof target !== "string") return target;
      if (input.action === "claim") {
        // Legacy non-Gate shifts retain their canonical behavior. Gate rejects
        // unversioned claims itself; a reviewed Gate version must remain exact.
        if (input.expectedVersion === null || input.expectedVersion === undefined)
          return request("POST", `/work-hub/shifts/${target}/claim`);
        const command = GateShiftClaimInputSchema.safeParse({ operationId: input.operationId, expectedVersion: input.expectedVersion });
        return command.success
          ? request("POST", `/work-hub/shifts/${target}/claim`, command.data)
          : { error: "Supply the exact current shift version and trusted operation." };
      }
      if (Object.prototype.hasOwnProperty.call(payload, "open")) {
        if (input.action !== "update" || Object.keys(payload).some(key => key !== "open") || typeof payload.open !== "boolean" || !Number.isInteger(input.expectedVersion) || Number(input.expectedVersion) < 1)
          return { error: "Review only the desired claim window and exact current shift version." };
        return request("PATCH", `/work-hub/shifts/${target}`, envelope(input, { action: "update", open: payload.open }));
      }
      if (["update", "reschedule", "cancel"].includes(String(input.action)))
        return request("PATCH", `/work-hub/shifts/${target}`, envelope(input, {
          ...payload,
          ...(input.action === "cancel" ? { status: "cancelled" } : {}),
        }));
      return unsupported("shift");

    case "get_work_hub_calendar":
      return request("GET", queryPath("/work-hub/calendar", { start: input.start, end: input.end }));
    case "get_work_hub_agenda":
      {
        const start = zonedDayBoundary(input.date, input.timezone, 0);
        const end = zonedDayBoundary(input.date, input.timezone, 1);
        return start && end
          ? request("GET", queryPath("/work-hub/calendar", { start, end }))
          : { error: "A valid local date and timezone are required." };
      }
    case "get_work_hub_calendar_item":
      target = required(input.itemId, "calendar item id");
      return typeof target === "string"
        ? request("GET", `/work-hub/calendar/items/${encodeURIComponent(String(input.kind))}/${target}`)
        : target;
    case "find_work_hub_meeting_times":
      return request("POST", "/work-hub/scheduling/availability-check", {
        participantUserIds: input.participantUserIds,
        requestedStart: input.requestedStart,
        searchStart: input.searchStart,
        searchEnd: input.searchEnd,
        durationMinutes: input.durationMinutes ?? 30,
        timezone: input.timezone,
        limit: input.limit ?? 3,
      });
    case "manage_work_hub_calendar_item":
      {
        const kind = typeof input.kind === "string" ? input.kind : "";
        const action = typeof input.action === "string" ? input.action : "";
        if (action === "create") {
          if (kind === "shift") return request("POST", "/work-hub/shifts", envelope(input));
          if (kind === "event" || kind === "meeting") return request("POST", "/work-hub/meetings", envelope(input, normalizedMeetingCreatePayload(input)));
          if (kind === "task") return request("POST", "/work-hub/tasks", envelope(input));
        }
        target = required(input.itemId, "calendar item id");
        if (typeof target !== "string") return target;
        if (kind === "shift") return request("PATCH", `/work-hub/shifts/${target}`, envelope(input, { action, ...payload }));
        if (kind === "event" || kind === "meeting") return request("PATCH", `/work-hub/meetings/${target}`, envelope(input, { action, ...payload }));
        if (kind === "task") return request("PATCH", `/work-hub/tasks/${target}`, envelope(input, { action, ...payload }));
        return unsupported("calendar item");
      }
    case "get_work_hub_subcontractor_hours":
      {
        const owner = record(input.owner);
        const vendorId = encoded(owner.id);
        const companyId = encoded(input.companyId);
        return vendorId && companyId ? request("GET", queryPath(`/vendors/${vendorId}/managed-subcontractors/${companyId}/hours`, {
        start: input.start,
        end: input.end,
        })) : { error: "A vendor owner and subcontractor company are required." };
      }
    case "manage_work_hub_subcontractor_hours":
      {
        const owner = record(input.owner);
        const vendorId = encoded(owner.id);
        const companyId = encoded(input.companyId);
        if (!vendorId || !companyId) return { error: "A vendor owner and subcontractor company are required." };
        const base = `/vendors/${vendorId}/managed-subcontractors/${companyId}/hours`;
        const path = input.action === "approve" ? `${base}/approve` : input.action === "email" ? `${base}/email` : input.action === "prepare_pdf" ? `${base}/pdf` : null;
        if (!path) return unsupported("subcontractor hours");
        return request(input.action === "prepare_pdf" ? "GET" : "POST", queryPath(path, {
        start: input.start,
        end: input.end,
        }), payload);
      }
    case "get_work_hub_scheduling_availability":
      if (!z.uuid().safeParse(input.meetingTypeId).success) return { error: "An exact saved meeting type ID is required." };
      return request("GET", `/work-hub/scheduling/types/${input.meetingTypeId}/availability`);
    case "list_work_hub_meeting_types":
      return request("GET", "/work-hub/scheduling/types");
    case "manage_work_hub_meeting_type":
      if (input.action === "create")
        return request("POST", "/work-hub/scheduling/types", direct(input));
      target = required(input.meetingTypeId, "meeting type id");
      return typeof target === "string" && input.action === "update"
        ? request("PATCH", `/work-hub/scheduling/types/${target}`, direct(input, {
            expectedVersion: input.expectedVersion,
          }))
        : typeof target === "string" ? unsupported("meeting type") : target;
    case "manage_work_hub_scheduling":
      target = required(input.meetingTypeId, "meeting type id");
      if (typeof target !== "string") return target;
      if (input.action === "set_availability")
        return request("PUT", `/work-hub/scheduling/types/${target}/availability`,
          direct(input, { expectedVersion: input.expectedVersion }));
      if (input.action === "book")
        return request("POST", `/work-hub/scheduling/types/${target}/book`, direct(input));
      return unsupported("scheduling");

    case "get_work_hub_calls":
      return request("GET", queryPath("/work-hub/calls", { filter: input.direction ?? "all" }));
    case "set_work_hub_call_availability":
      return request("PUT", "/work-hub/calls/settings", { available: input.available });
    case "start_work_hub_call":
      return request("POST", "/work-hub/calls", {
        recipientUserId: input.calleeUserId,
        operationId: input.operationId,
      });
    case "respond_work_hub_call":
      target = required(input.callId, "call id");
      return typeof target === "string"
        ? request("POST", `/work-hub/calls/${target}/respond`, { action: input.response })
        : target;
    case "list_work_hub_voicemail":
      return request("GET", "/work-hub/voicemail");
    case "manage_work_hub_voicemail":
      target = required(input.voicemailId, "voicemail id");
      if (typeof target !== "string") return target;
      if (input.action === "transcribe")
        return request("POST", `/work-hub/voicemail/${target}/transcribe`);
      if (input.action === "delete")
        return request("DELETE", `/work-hub/voicemail/${target}`);
      if (input.action === "create_callback_task")
        return request("POST", "/work-hub/tasks", envelope(input, payload));
      return unsupported("voicemail");

    case "send_work_hub_meeting_message": {
      const args = MeetingMessageArgumentsSchema.safeParse({ occurrenceId: input.occurrenceId, body: input.body, ...(input.recipientUserId === undefined ? {} : { recipientUserId: input.recipientUserId }) });
      const id = z.uuid().safeParse(input.operationId);
      return args.success && id.success ? request("POST", `/work-hub/meetings/${args.data.occurrenceId}/chat`, { id: id.data, body: args.data.body, recipientUserId: args.data.recipientUserId ?? null }) : { error: "Review an exact occurrence, message body and optional current attendee." };
    }
    case "manage_work_hub_meeting":
      if (input.action === "set_assistant") {
        const target = z.uuid().safeParse(input.occurrenceId), fields = MeetingAssistantInvitationInputSchema.omit({ operationId: true }).safeParse(payload);
        const command = fields.success ? MeetingAssistantInvitationInputSchema.safeParse({ ...fields.data, operationId: input.operationId }) : null;
        return target.success && command?.success ? request("POST", `/work-hub/meetings/${target.data}/askv`, command.data) : { error: "Review an exact occurrence, current invitation version and explicit invited boolean." };
      }
      if (input.action === "create")
        return request("POST", "/work-hub/meetings", envelope(input, normalizedMeetingCreatePayload(input)));
      target = required(input.occurrenceId, "meeting occurrence id");
      if (typeof target !== "string") return target;
      if (["join", "leave", "end"].includes(String(input.action)))
        return request("POST", `/work-hub/meetings/${target}/${input.action}`, payload);
      if (["update", "reschedule", "cancel"].includes(String(input.action)))
        return request("PATCH", `/work-hub/meetings/${target}`, envelope(input, {
          ...payload,
          ...(input.action === "cancel" ? { action: "cancel" } : {}),
        }));
      return unsupported("meeting");
    case "moderate_work_hub_meeting": {
      target = required(input.occurrenceId, "meeting occurrence id");
      if (typeof target !== "string") return target;
      if (input.action === "request_to_speak") {
        const command = MeetingSpeakRequestInputSchema.safeParse({ operationId: input.operationId });
        if (!z.uuid().safeParse(target).success || !command.success || input.targetUserId !== undefined || Object.keys(payload).length) return unsupported("speak request");
        return request("POST", `/work-hub/meetings/${target}/request-to-speak`, command.data);
      }
      const userId = required(input.targetUserId, "target user id");
      if (typeof userId !== "string") return userId;
      if (input.action === "host_mute")
        return request("POST", `/work-hub/meetings/${target}/participants/${userId}/host-mute`);
      if (input.action === "release_host_mute")
        return request("DELETE", `/work-hub/meetings/${target}/participants/${userId}/host-mute`);
      if (input.action === "remove")
        return request("POST", `/work-hub/meetings/${target}/participants/${userId}/remove`);
      if (input.action === "check_in")
        return request("POST", `/work-hub/meetings/${target}/participants/${userId}/check-in`);
      if (input.action === "check_out")
        return request("DELETE", `/work-hub/meetings/${target}/participants/${userId}/check-in`);
      return unsupported("meeting moderation");
    }
    case "get_work_hub_meeting_catchup":
      target = required(input.occurrenceId, "meeting occurrence id");
      return typeof target === "string"
        ? request("GET", `/work-hub/meetings/${target}/catch-up`)
        : target;
    case "ask_work_hub_meeting":
      target = required(input.occurrenceId, "meeting occurrence id");
      return typeof target === "string"
        ? request("POST", `/work-hub/meetings/${target}/askv/question`, {
            sourceId: input.sourceId,
            sourceType: input.sourceType,
          })
        : target;
    case "search_work_hub_meeting":
      if (!meetingSearchInputSchema.safeParse(input).success) return { error: "Supply an exact meeting occurrence, nonempty query (up to 500 characters), and limit from 1 to 100." };
      target = required(input.occurrenceId, "meeting occurrence id");
      return typeof target === "string"
        ? request("GET", `/work-hub/meetings/${target}/catch-up`)
        : target;
    case "manage_work_hub_replay":
      target = required(input.occurrenceId, "meeting occurrence id");
      if (typeof target !== "string") return target;
      if (input.action === "start_watch")
        return request("POST", `/work-hub/meetings/${target}/replay/watch/session`, payload);
      if (input.action === "save_progress")
        return typeof input.viewerSessionId === "string" &&
          input.viewerSessionId.trim()
          ? request(
              "POST",
              `/work-hub/meetings/${target}/replay/watch/progress`,
              payload,
              { "x-replay-view-session": input.viewerSessionId.trim() },
            )
          : { error: "A valid replay watch session is required." };
      return unsupported("replay");
    case "manage_work_hub_meeting_file":
      target = required(input.occurrenceId, "meeting occurrence id");
      if (typeof target !== "string") return target;
      if (input.action === "delete") {
        const file = required(input.fileId, "file id");
        return typeof file === "string"
          ? request("DELETE", `/work-hub/meetings/${target}/files/${file}`)
          : file;
      }
      return unsupported("meeting file");
    case "manage_work_hub_replay_assignment":
      target = required(input.occurrenceId, "meeting occurrence id");
      return typeof target === "string"
        ? request("POST", `/work-hub/meetings/${target}/replay/assignments`, payload)
        : target;

    case "list_work_hub_files":
      return request("GET", queryPath("/work-hub/file-library", { orgType: record(input.owner).type, orgId: record(input.owner).id, q: input.query, scope: input.audience }));
    case "get_work_hub_file_versions":
      target = required(input.fileId, "file id");
      return typeof target === "string"
        ? request("GET", `/work-hub/file-library/${target}/versions`)
        : target;
    case "prepare_work_hub_file_upload":
      return request("POST", "/work-hub/file-library/reserve", envelope(input, withoutNulls(payload)));
    case "manage_work_hub_file": {
      if (input.action === "finalize" && (!id(input.fileId) || !id(payload.fileId)))
        return { error: "Finalize requires the document id and reserved file id after the device uploads the bytes." };
      const actionMap: Record<string, string> = {
        favorite: "favorite", unfavorite: "favorite", recycle: "recycle",
        restore: "restore", finalize: "finalize", new_version: "reserve",
      };
      const action = actionMap[String(input.action)];
      if (!action) return unsupported("file");
      if (input.action === "new_version")
        return request("POST", "/work-hub/file-library/reserve", envelope(input, {
          ...withoutNulls(payload),
          documentId: input.fileId,
        }));
      return request("POST", `/work-hub/file-library/${action}`, envelope(input, {
        ...withoutNulls(payload),
        id: input.fileId,
        ...(input.action === "unfavorite" ? { active: false } : {}),
        ...(input.action === "favorite" ? { active: true } : {}),
      }));
    }
    case "share_work_hub_file": {
      if (input.action === "revoke" && !id(payload.shareId)) return { error: "Choose the exact share ID to revoke; use the file UI to revoke all links." };
      if (input.action === "share" && (!Number.isSafeInteger(payload.expiresInDays) || Number(payload.expiresInDays) < 1 || Number(payload.expiresInDays) > 30)) return { error: "Confirm an expiry of 1 to 30 days before creating the share." };
      const action = input.action === "share" ? "share" : input.action === "revoke" ? "revoke-share" : null;
      return action
        ? request("POST", `/work-hub/file-library/${action}`, envelope(input, { ...withoutNulls(payload), id: input.fileId }))
        : unsupported("file share");
    }

    case "get_work_hub_finance":
      return request("GET", queryPath("/work-hub/finance", { q: input.query, status: input.status }));
    case "manage_work_hub_finance":
      if (["issue", "share", "revoke_share", "record_outside_payment"].includes(String(input.action))) {
        try { const operation = financeRecordAction(input); return request("POST", `/work-hub/finance/${operation.endpoint}`, envelope(input, operation.payload)); }
        catch { return { error: "Supply the exact invoice and required recorded payment or public-link disclosure fields." }; }
      }
      if (["create_draft", "update_draft"].includes(String(input.action)))
        return request("POST", "/work-hub/finance/invoice-save", envelope(input, {
          ...payload,
          ...(input.recordId ? { id: input.recordId } : {}),
        }));
      if (input.action === "send_email")
        return request("POST", "/work-hub/finance/email", envelope(input));
      return unsupported("finance");

    case "get_work_hub_audit":
      return request("GET", queryPath("/work-hub/audit", { q: input.query, start: input.start, end: input.end }));
    case "manage_work_hub_export":
      if (input.action === "create")
        return request("POST", "/work-hub/exports", {
          operationId: input.operationId,
          owner: input.owner,
          ...payload,
        });
      target = required(input.exportId, "export id");
      return typeof target === "string" && input.action === "download"
        ? request("GET", `/work-hub/exports/${target}/download`)
        : typeof target === "string" ? unsupported("export") : target;
    case "manage_work_hub_import":
      if (input.action === "preview")
        return request("POST", "/work-hub/transfers/preview", direct(input));
      target = required(input.transferId, "transfer id");
      return typeof target === "string" && input.action === "apply"
        ? request("POST", `/work-hub/transfers/${target}/apply`, {
            operationId: input.operationId,
            confirm: true,
          })
        : typeof target === "string" ? unsupported("import") : target;
    case "get_work_hub_metrics":
      return request("GET", queryPath("/work-hub/governance/metrics", {
        ownerType: record(input.owner).type,
        ownerId: record(input.owner).id,
        start: input.start,
        end: input.end,
      }));
    case "manage_work_hub_retention":
      if (input.action === "create_policy")
        return request("POST", "/work-hub/governance/retention/policies", {
          operationId: input.operationId,
          owner: input.owner,
          rules: payload.rules ?? payload,
        });
      if (input.action === "create_plan")
        return request("POST", "/work-hub/governance/retention/plans", {
          operationId: input.operationId,
          owner: input.owner,
        });
      return unsupported("retention");
    case "manage_work_hub_legal_hold":
      if (input.action === "create")
        return request("POST", "/work-hub/governance/legal-holds", {
          operationId: input.operationId,
          owner: input.owner,
          subject: payload.subject,
          reason: payload.reason,
        });
      if (input.action === "release") {
        target = required(input.holdId, "legal hold id");
        return typeof target === "string"
          ? request("POST", `/work-hub/governance/legal-holds/${target}/release`, {
              operationId: input.operationId,
            })
          : target;
      }
      return unsupported("legal hold");
    default:
      return null;
  }
}

export function resolveExecutableWorkHubToolRequest(
  name: string,
  rawInput: unknown,
  mutationAuthorizedByServer: boolean,
  session?: { userId?: number; role?: string; membershipRole?: string | null; vendorRole?: string | null; vendorId?: number | null; partnerId?: number | null; activeMembershipId?: number | null; sv?: number; managedSubcontractor?: unknown },
): WorkHubToolRequest | null {
  const metadata = resolveWorkHubToolMetadata(name);
  if (!metadata) return null;
  if (session && (!session.userId || !metadata.roles.includes(session.role as never))) return { error: "This tool is not available to your role." };
  if (session && metadata.companyAdminOnly && session.membershipRole !== "admin") return { error: "Organization administrator access is required." };
  if (session && name.includes("gate_location") && (session.role !== "vendor" || !session.vendorId || session.membershipRole !== "admin" || session.managedSubcontractor)) return { error: "Only a current vendor organization administrator may manage gate locations." };
  const input = record(rawInput);
  if ((STAFF_PROFILE_TOOL_NAMES as readonly string[]).includes(name)) {
    if (!session?.userId || session.sv === undefined || !["vendor","admin"].includes(session.role??"")) return {error:"A current signed company office or platform admin session is required."};
    const vendorId=session.role==="admin"?input.vendorId:session.vendorId;
    if (!Number.isSafeInteger(vendorId)||Number(vendorId)<=0||(session.role!=="admin"&&(!session.activeMembershipId||input.vendorId!==undefined&&input.vendorId!==vendorId)))return {error:"Choose the exact authorized vendor company; platform admins must supply vendorId."};
    if (metadata.mutating && !mutationAuthorizedByServer) return {error:"Review and confirm the exact staff profile and access first.",requiresConfirmation:true};
    try { return staffProfileRequest(name,input,Number(vendorId)); } catch { return {error:"Read the exact current profile baseline and supply its complete reviewed profile and access."}; }
  }
  if (name === "list_work_hub_tasks" && (input.ownerOrgType !== undefined || input.ownerOrgId !== undefined)) {
    if (!["vendor", "partner"].includes(String(input.ownerOrgType)) || typeof input.ownerOrgId !== "number" || !Number.isInteger(input.ownerOrgId) || input.ownerOrgId <= 0)
      return { error: "Supply both a vendor or partner company type and a positive integer company ID. This filter cannot expand your authorized access." };
  }
  if (name === "manage_ticket_record" && session && !ticketRecordActionsForRole(session.role ?? "").includes(String(input.action) as never)) return { error: "This ticket action is unavailable to your role." };
  if (metadata.mutating && !mutationAuthorizedByServer)
    return {
      error: "Please confirm the exact Work Hub action first.",
      requiresConfirmation: true,
    };
  if (["query_fleet_home", "query_fleet_yard_orders", "query_fleet_custody", "query_fleet_yard_operation", "query_fleet_custody_operation", "query_fleet_compliance_score"].includes(name)) {
    if (name === "query_fleet_home") {
      const parsed = z.object({ module: z.enum(["summary", "dispatch", "yard", "driver", "office", "assets", "map", "history", "compliance"]).optional() }).strict().safeParse(input);
      return parsed.success ? request("GET", `/fleet/home?module=${parsed.data.module ?? "summary"}`) : { error: "Select a supported Fleet home module." };
    }
    if (name === "query_fleet_yard_orders") {
      const parsed = z.object({ limit: z.number().int().min(1).max(50).optional() }).strict().safeParse(input);
      const query = parsed.success && parsed.data.limit ? `?limit=${parsed.data.limit}` : "";
      return parsed.success ? request("GET", `/fleet/yard-orders${query}`) : { error: "Yard Order page limit must be 1 to 50." };
    }
    if (name === "query_fleet_custody") {
      const parsed = z.object({ assetId: z.uuid().optional(), limit: z.number().int().min(1).max(50).optional() }).strict().safeParse(input);
      if (!parsed.success) return { error: "Use an exact asset ID and page limit from 1 to 50." };
      const query = new URLSearchParams(); if (parsed.data.assetId) query.set("assetId", parsed.data.assetId); if (parsed.data.limit) query.set("limit", String(parsed.data.limit));
      return request("GET", `/fleet/custody${query.size ? `?${query}` : ""}`);
    }
    if (name === "query_fleet_yard_operation" || name === "query_fleet_custody_operation") {
      const parsed = z.object({ operationId: z.uuid() }).strict().safeParse(input);
      if (!parsed.success) return { error: "Use the exact original Fleet operation identity." };
      const resource = name === "query_fleet_yard_operation" ? "yard-orders" : "custody";
      return request("GET", `/fleet/${resource}/operations/${parsed.data.operationId}`);
    }
    return Object.keys(input).length === 0 ? request("GET", "/fleet/compliance-score") : { error: "Fleet compliance score accepts no model-supplied scope." };
  }
  if (["manage_fleet_yard_order", "record_fleet_custody"].includes(name)) {
    if (!session?.userId || !session.vendorId || !session.activeMembershipId || session.sv === undefined)
      return { error: "A current signed company membership is required for this Fleet action." };
    const scope = { owner: { type: "vendor" as const, id: session.vendorId }, userId: session.userId, membershipId: session.activeMembershipId, sessionVersion: session.sv };
    const operationId = fleetInventoryOperationId(input);
    if (name === "manage_fleet_yard_order") {
      const common = { operationId, expectedVersion: input.expectedVersion, scope, orderId: input.orderId };
      const command = input.kind === "assign"
        ? { ...common, kind: "assign", assignedToUserId: input.assignedToUserId }
        : input.kind === "start"
          ? { ...common, kind: "start" }
          : { ...common, kind: input.kind, outcome: input.outcome, ...(input.actualAssetIds === undefined ? {} : { actualAssetIds: input.actualAssetIds }), ...(input.findings === undefined ? {} : { findings: input.findings }), notes: input.notes };
      const parsed = FleetYardOrderActionSchema.safeParse(command);
      return parsed.success ? request("POST", `/fleet/yard-orders/${parsed.data.orderId}/actions`, parsed.data) : { error: "Supply one exact authorized Yard Order action and its current version." };
    }
    const parsed = FleetCustodyObservationInputSchema.safeParse({
      operationId, expectedVersion: input.expectedVersion, scope,
      observation: { companyId: session.vendorId, assetId: input.assetId, state: input.state, method: input.method, observedAt: input.observedAt, observedByUserId: session.userId, yardId: input.yardId ?? null, runId: input.runId ?? null, detailId: input.detailId ?? null, latitude: input.latitude ?? null, longitude: input.longitude ?? null, notes: input.notes ?? "" },
    });
    return parsed.success ? request("POST", "/fleet/custody/operations", parsed.data) : { error: "Supply one exact authorized custody observation with paired coordinates when location is used." };
  }
  if (NATIVE_OPERATIONS_TOOL_ENTRIES.some(entry => entry.tool.name === name)) return nativeOperationsToolRequest(name, input, mutationAuthorizedByServer);
  return resolveWorkHubToolRequest(name, input) ?? resolveImplementationACapabilityRequest(name, input) ?? unsupported("tool");
}
import { WORK_HUB_TOOL_METADATA } from "./work-hub-tools";
import { calendarRescheduleRequest } from "./calendar-reschedule-tools";
import { calendarResponseRequest,CALENDAR_RESPONSE_READ_INPUT } from "./calendar-response-tools";
import { IMPLEMENTATION_A_CAPABILITY_TOOLS, findAskVTool } from "./tool-registry";

export const isTypedWorkHubTool = (name: string): boolean =>
  Boolean(resolveWorkHubToolMetadata(name));

export const resolveWorkHubToolMetadata = (name: string) =>
  [...STAFF_PROFILE_TOOL_NAMES,...GATE_READ_TOOL_NAMES,...GATE_MOVEMENT_TOOL_NAMES,...GATE_DAILY_BILLING_NAMES,"query_gate_setup_progress","manage_ticket_record", "acknowledge_ticket_assignment", "record_ticket_payment", "reverse_ticket_payment_record", "manage_gate_shift"].includes(name) || WORK_HUB_TOOL_METADATA[name] || [...IMPLEMENTATION_A_CAPABILITY_TOOLS, ...FLEET_TOOLS].some((tool) => tool.name === name) ? findAskVTool(name) : null;

export function bindWorkHubToolScope(
  rawInput: unknown,
  session: { vendorId?: number | null; partnerId?: number | null },
  toolName?: string,
): Input {
  const input = record(rawInput);
  if (TRAINING_TOOL_NAMES.has(toolName ?? "") || EQUIPMENT_TOOL_NAMES.has(toolName ?? "")) return input;
  if ((STAFF_PROFILE_TOOL_NAMES as readonly string[]).includes(toolName ?? "")) return input;
  if (toolName === "query_gate_setup_progress") return input;
  if ((GATE_MOVEMENT_TOOL_NAMES as readonly string[]).includes(toolName ?? "")) return input;
  if((GATE_DAILY_BILLING_NAMES as readonly string[]).includes(toolName??""))return input;
  if (FLEET_COMMERCIAL_TOOLS.some(row=>row.name===toolName)||FLEET_COMMERCIAL_READ_TOOLS.some(row=>row.name===toolName))return input;
  if (FLEET_INVENTORY_TOOLS.some(tool => tool.name === toolName)) return input;
  if (NATIVE_OPERATIONS_TOOL_ENTRIES.some(entry => entry.tool.name === toolName) || ["save_fleet_ticket_plan", "save_fleet_destination", "finalize_fleet_ticket", "query_fleet_billing_options"].includes(toolName ?? "")) return input;
  if (["query_fleet_home", "query_fleet_yard_orders", "query_fleet_custody", "query_fleet_yard_operation", "query_fleet_custody_operation", "query_fleet_compliance_score", "manage_fleet_yard_order", "record_fleet_custody"].includes(toolName ?? "")) return input;
  if (["query_my_work_history","query_my_workday","manage_my_workday","query_work_hub_availability","manage_work_hub_availability","query_fleet_driver_availability", "record_fleet_driver_availability"].includes(toolName ?? "")) return input;
  // These exact reads and strict commands derive account authority only from the authenticated canonical
  // endpoint. Preserve their strict model arguments, including rejecting any
  // caller-supplied owner/context instead of silently discarding those fields.
  if (["query_work_hub_away_responder", "query_work_hub_away_channels", "query_work_hub_meeting_responses", "query_calendar_reschedule_snapshot", "query_ticket_invoice_candidates", "respond_work_hub_meeting_invitation", "reschedule_work_hub_meeting", "prepare_ticket_invoices", "manage_work_hub_away_responder"].includes(toolName ?? "")) return input;
  const owner = session.vendorId
    ? { type: "vendor", id: session.vendorId }
    : session.partnerId
      ? { type: "partner", id: session.partnerId }
      : null;
  if (!owner) return input;
  const currentContext = record(input.context);
  const context =
    !currentContext.kind || currentContext.kind === "organization"
      ? { kind: "organization", id: owner.id }
      : currentContext;
  return { ...input, owner, context };
}
