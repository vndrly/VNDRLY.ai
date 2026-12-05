import {FLEET_AUXILIARY_TOOLS,FLEET_COMMERCIAL_TOOLS,FLEET_COMMERCIAL_READ_TOOLS} from "./fleet-commercial-tools";
import { FLEET_INVENTORY_TOOLS } from "./fleet-inventory-tools";
import { FLEET_CARGO_TOOLS } from "./fleet-cargo-tools";
import { FLEET_REPLACEMENT_TOOLS } from "./fleet-replacement-tools";
import { z } from "zod/v4";
import {
  FleetYardOrderSchema,
  FleetDestinationInputSchema,
  CreateFleetRunSchema,
  FleetDraftEditSchema,
  FleetScheduleSchema,
  FleetOperationalProfileSchema,
  FleetInspectionResponsesSchema,
  FleetManifestValuesSchema,
  FleetAvailabilityInputSchema,
} from "@workspace/api-zod";
import type { AskVToolDefinition } from "./tool-registry";
const id = { type: "string", format: "uuid" };
const page = {
  limit: { type: "integer", minimum: 1, maximum: 50 },
  cursor: {
    type: "string",
    pattern: "^[0-9]{1,10}:[0-9]{1,10}$",
    description: "Exact nextCursor returned by the preceding authorized page.",
  },
};
const reportFilters = {
  fleetId: id,
  siteId: { type: "integer", minimum: 1 },
  startsAt: { type: "string", format: "date-time" },
  endsAt: { type: "string", format: "date-time" },
};
const roles = ["vendor", "field_employee"] as AskVToolDefinition["roles"];
const read = (
  name: string,
  description: string,
  properties: Record<string, unknown> = {},
  required: string[] = [],
): AskVToolDefinition => ({
  name,
  description,
  inputSchema: {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  },
  roles,
  mutating: false,
  confirmation: "none",
  risk: "read",
  execution: "server",
  pack: "role",
  auditTarget: "work_hub",
});
// These canonical legacy handlers consume a model-provided operation UUID.
// Commercial/Inventory commands instead derive their identity on the server.
const directOperationTools = new Set(["edit_fleet_draft", "reconcile_fleet_gate_visit", "manage_fleet_saved_view", "report_fleet_defect", "manage_fleet_maintenance", "manage_fleet_run", "acknowledge_fleet_assignment", "transition_fleet_run", "review_fleet_closeout"]);
const action = (
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
): AskVToolDefinition => ({
  ...read(name, description, directOperationTools.has(name) ? { ...properties, operationId: { ...id, description: "Fresh operation UUID for this exact command; preserve it across retries." } } : properties,
    directOperationTools.has(name) && name !== "manage_fleet_run" ? [...new Set([...required, "operationId"])] : required),
  ...(name === "manage_fleet_run" ? { inputSchema: { type: "object", properties: { ...properties, operationId: { ...id, description:"Required for dispatch, reassign, cancel and link_ticket: fresh operation UUID, preserved across retries. The create action derives its operation identity on the server." } }, required, additionalProperties: false } } : {}),
  mutating: true,
  confirmation: "required",
  risk: "high",
});
const common = {
  capturedAt: { type: "string", format: "date-time" },
  source: { type: "string", const: "user_report" },
  reading: { type: "number", minimum: 0 },
  billingQuantity: {type:"number",exclusiveMinimum:0,description:"Office-entered actual billable hours or days when accepting a per_hour or per_day run. Never infer from GPS or elapsed run time."},
  ticketId: { type: "integer", minimum: 1 },
  reason: { type: "string", minLength: 1, maxLength: 500 },
  runId: id,
  expectedVersion: { type: "integer", minimum: 1 },
};
export const FLEET_TOOLS: AskVToolDefinition[] = [
  ...FLEET_INVENTORY_TOOLS,
  ...FLEET_AUXILIARY_TOOLS,...FLEET_COMMERCIAL_TOOLS, ...FLEET_COMMERCIAL_READ_TOOLS,
  read("query_fleet_billing_options", "Read real vendor catalog work types/rates and eligible open tickets for the exact authorized origin site, AFE and work date. Every new run requires new_ticket or existing_ticket billing. Never invent a rate or silently reuse another company/site/AFE/day ticket.", {siteId:{type:"integer",minimum:1},afeNumber:{type:"string",maxLength:200},workDate:{type:"string",format:"date"}}, ["siteId","afeNumber","workDate"]),
  action("finalize_fleet_ticket", "Prepare explicit office finalization and submission of an exact Fleet billing ticket. First read query_fleet_ticket_plan and review every noncancelled run. Requires canFinalize, current plan version, separate fleet:billing consent and authenticated confirmation. Acceptance of one run never finalizes the shared ticket. Server binds operation ID; preserve it after uncertain outcomes and verify status, version and finalizationOperationId independently. Does not approve or pay the ticket.", {ticketId:{type:"integer",minimum:1},expectedVersion:{type:"integer",minimum:1}}, ["ticketId","expectedVersion"]),

  action("save_fleet_ticket_plan", "Save an explicitly reviewed ticket Batch/Singles plan after confirmation. First read the exact ticket plan and destination directory. Origin cannot change. Use approved destination IDs, explicit per-run rate, closure choice and current version; retain operationId across retries. Server enforces dispatch authority and partner policy.", {ticketId:{type:"integer",minimum:1},operationId:id,expectedVersion:{type:"integer",minimum:0},mode:{type:"string",enum:["batch","singles"]},rateCents:{type:"integer",minimum:0,maximum:100000000},closure:{type:"string",enum:["shift","day","manual"]},closesAt:{type:["string","null"],format:"date-time"},destinationIds:{type:"array",minItems:1,maxItems:30,items:id}}, ["ticketId","operationId","expectedVersion","rateCents","closure","closesAt","destinationIds"]),
  action("save_fleet_destination", "Save or edit a reusable disposal/delivery destination after explicit review and confirmation. Read current directory version; never invent address, coordinates, accepted materials or availability. This does not approve that destination for any ticket. Exact canonical readback required.", {operationId:id,expectedVersion:{type:"integer",minimum:1},destination:z.toJSONSchema(FleetDestinationInputSchema,{io:"input",unrepresentable:"any"})}, ["operationId","expectedVersion","destination"]),
  read("query_fleet_ticket_plan", "Read the exact authorized ticket origin, Batch/Singles mode, closure policy, approved destinations and accepted run charges. Finance fields depend on current grants; recommendations do not authorize destinations.", {ticketId:{type:"integer",minimum:1}}, ["ticketId"]),
  read("query_fleet_location_history", "Read recorded GPS for an exact authorized run for History & Replay. Preserve timestamps, accuracy and gaps. Never infer live positions, actual road speed or travel through missing samples.", {runId:id}, ["runId"]),
  read("query_fleet_commercial_settings", "Read authorized Batch/Singles billing policy, site restrictions and configured per-run rates. One ticket belongs to one originating site. Partner requirements may override vendor defaults; never invent a rate.", {siteId:{type:"integer",minimum:1}}),
  read("recommend_fleet_destinations", "Read permitted reusable disposal/delivery destination recommendations for a ticket's originating site and material. Proximity is not approval or acceptance; only approved ticket destinations can be used to start a run.", {siteId:{type:"integer",minimum:1},material:{type:"string",maxLength:80}}, ["siteId"]),
  ...FLEET_CARGO_TOOLS,
  ...FLEET_REPLACEMENT_TOOLS,
  read("query_fleet_review_packet", "Read the exact authorized Fleet run operational review packet: configured saved-evidence completeness, reported inspection exceptions and undelivered loads. Missing attachments remain explicit; saved bytes and user-reported signatures do not prove physical delivery or identity. This is a read and never approves a run.", {runId:id}, ["runId"]),
  read(
    "query_fleet_evidence",
    "Read exact authorized Fleet run device-upload evidence metadata and authenticated file links. Upload association requires actual device bytes and your own current assignment. Signature images are user-reported, not identity verified; attachments never prove actual delivery or regulatory clearance.",
    { runId: id },
    ["runId"],
  ),
  action(
    "edit_fleet_draft",
    "Prepare explicit title, UTC planned schedule or ordered stop changes on an exact draft only. Current Manager/Dispatcher authority, sites, readiness, version and replay are checked. Planned hours are informational and never end active duty. Existing dispatched work cannot be edited.",
    {
      runId: id,
      ...Object.fromEntries(
        Object.entries(
          z.toJSONSchema(
            z.object({
              expectedVersion: FleetDraftEditSchema.shape.expectedVersion,
              title: FleetDraftEditSchema.shape.title,
              schedule: FleetDraftEditSchema.shape.schedule,
              stops: FleetDraftEditSchema.shape.stops,
            }),
          ).properties ?? {},
        ),
      ),
    },
    ["runId", "expectedVersion"],
  ),
  read(
    "query_fleet_run_eta",
    "Estimate an exact authorized active run to its actual next site using a current reliable consented driver-phone observation and Mapbox. May return no estimate; not truck-safe routing or verified physical proof. Never accepts model coordinates.",
    { runId: id },
    ["runId"],
  ),
  {
    ...read(
      "query_fleet_support",
      "Read only companies/fleets/sites explicitly granted by their current company administrator for time-bound platform support. Without companyId lists actual unexpired support choices. No global surveillance, live coordinates or business mutations; fuel requires explicit financeRead.",
      { companyId: { type: "integer", minimum: 1 }, cursor: page.cursor },
    ),
    roles: ["admin"],
  },
  {
    ...read(
      "query_fleet_site_activity",
      "Read only the active Partner's own-site recorded Fleet stops/loads. Without siteId returns authorized site choices. No other route, driver identity, coordinates, fuel, costs or vendor roster. Dates select run creation cohort, not daily activity totals.",
      {
        siteId: { type: "integer", minimum: 1 },
        startsAt: { type: "string", format: "date-time" },
        endsAt: { type: "string", format: "date-time" },
      },
    ),
    roles: ["partner"],
  },
  read(
    "query_fleet_gate_observations",
    "Read minimal same-equipment/site/time-window Gate observation candidates for the exact authorized run. Multiple matches remain ambiguous; no person matching, automatic admission or run arrival is claimed.",
    { runId: id },
    ["runId"],
  ),
  action(
    "reconcile_fleet_gate_visit",
    "Prepare an explicit correlation of an existing Gate visit to an exact run stop. Does not create or change admission, GPS arrival, ticket status or the visit. Requires exact candidate and reason; one visit can be linked once.",
    {
      runId: id,
      stopId: id,
      visitId: { type: "integer", minimum: 1 },
      expectedVersion: { type: "integer", minimum: 1 },
      reason: { type: "string", minLength: 1, maxLength: 1000 },
    },
    ["runId", "stopId", "visitId", "expectedVersion", "reason"],
  ),
  read(
    "query_fleet_report",
    "Read authorized recorded run/load/meter totals, preserving commodity and units. Fuel requires explicit financeRead. Never infer physical telemetry, ETA, dwell, spend or regulatory performance.",
    reportFilters,
  ),
  read(
    "query_fleet_saved_views",
    "Read this account's current authorized saved Fleet filters; no coworker personal views.",
  ),
  action(
    "manage_fleet_saved_view",
    "Prepare saving or archiving your own authorized Fleet filters. Archive retains history; no company setting or business record changes.",
    {
      action: { type: "string", enum: ["save", "archive"] },
      operationId: { ...id, description: "Fresh operation UUID for this exact saved-view save or archive command." },
      viewId: id,
      expectedVersion: { type: "integer", minimum: 1 },
      name: { type: "string", minLength: 1, maxLength: 100 },
      filters: {
        type: "object",
        properties: reportFilters,
        additionalProperties: false,
      },
    },
    ["action", "operationId"],
  ),
  read(
    "query_fleet_maintenance",
    "Read explicitly authorized maintenance and reported defects; repair notes are user reports, not physical or regulatory certification.",
    {
      maintenanceId: id,
      limit: { type: "integer", minimum: 1, maximum: 50 },
      cursor: { type: "string", pattern: "^[0-9]{1,10}$" },
    },
  ),
  action(
    "report_fleet_defect",
    "Prepare a user-reported defect for the exact assigned run equipment. Creates an inventory hold after authorization; never invent damage or repair evidence.",
    {
      fleetId: id,
      assetId: id,
      runId: id,
      title: { type: "string", minLength: 1, maxLength: 200 },
      notes: { type: "string", minLength: 1, maxLength: 2000 },
    },
    ["fleetId", "assetId", "title", "notes"],
  ),
  action(
    "manage_fleet_maintenance",
    "Prepare Fleet Manager scheduled service, triage or user-reported repair notes. Release additionally requires explicit current safetyRelease and prior repair record; releases only this work order hold. Never certify physical repairs or compliance.",
    {
      action: {
        type: "string",
        enum: ["create", "triage", "record_repair", "release", "cancel"],
      },
      maintenanceId: id,
      expectedVersion: { type: "integer", minimum: 1 },
      fleetId: id,
      assetId: id,
      runId: id,
      title: { type: "string", minLength: 1, maxLength: 200 },
      notes: { type: "string", minLength: 1, maxLength: 2000 },
      dueAt: { type: "string", format: "date-time" },
    },
    ["action", "notes"],
  ),
  {
    ...read(
      "query_fleet_settings",
      "Read active-company Fleet definitions, explicit role/site grants, current configuration version and authorized setup choices. Current company administrator only; operational grants remain separate.",
    ),
    roles: ["vendor"],
    companyAdminOnly: true,
  },
  {
    ...action(
      "manage_fleet_settings",
      "Prepare active-company Fleet enablement, definitions and explicit member role/site grants against exact expectedVersion. Current company administrator only. Optional operationalProfile evidenceRequirements configure required saved photo/scale/receipt/signature associations for the run or each load; new runs snapshot these requirements, existing runs retain their saved profile. Preserve requirements and grants that are not being changed; no implied Fleet authority from company title or physical proof from attachments.",
      {
        expectedVersion: { type: "integer", minimum: 1 },
        enabled: { type: "boolean" },
        supportGrants: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              userId: { type: "integer", minimum: 1 },
              fleetIds: { type: "array", items: id, minItems: 1, maxItems: 50 },
              siteIds: {
                type: "array",
                items: { type: "integer", minimum: 1 },
                minItems: 1,
                maxItems: 200,
              },
              expiresAt: {
                type: "string",
                format: "date-time",
                description:
                  "At most seven days from approval; expired grants authorize no read.",
              },
              reason: { type: "string", minLength: 1, maxLength: 2000 },
              financeRead: { type: "boolean" },
            },
            required: ["userId", "fleetIds", "siteIds", "expiresAt", "reason"],
            additionalProperties: false,
          },
        },
        fleets: {
          type: "array",
          maxItems: 50,
          items: {
            type: "object",
            properties: {
              id,
              name: { type: "string", minLength: 1, maxLength: 100 },
              siteIds: {
                type: "array",
                items: { type: "integer", minimum: 1 },
                maxItems: 200,
              },
              operationalProfile: z.toJSONSchema(FleetOperationalProfileSchema),
              equipmentAssetIds: { type: "array", items: id, maxItems: 500 },
              requiredCertifications: {
                type: "array",
                items: { type: "string", minLength: 1, maxLength: 100 },
                maxItems: 50,
              },
            },
            required: ["id", "name", "siteIds"],
            additionalProperties: false,
          },
        },
        grants: {
          type: "array",
          maxItems: 500,
          items: {
            type: "object",
            properties: {
              userId: { type: "integer", minimum: 1 },
              fleetIds: { type: "array", items: id, maxItems: 50 },
              siteIds: {
                type: "array",
                items: { type: "integer", minimum: 1 },
                maxItems: 200,
              },
              roles: {
                type: "array",
                items: {
                  type: "string",
                  enum: ["fleet_manager", "dispatcher", "driver"],
                },
                maxItems: 3,
              },
              safetyRelease: { type: "boolean" },
              financeRead: { type: "boolean" },
            },
            required: [
              "userId",
              "fleetIds",
              "siteIds",
              "roles",
              "safetyRelease",
              "financeRead",
            ],
            additionalProperties: false,
          },
        },
      },
      ["expectedVersion", "enabled", "fleets", "grants"],
    ),
    roles: ["vendor"],
    companyAdminOnly: true,
  },
  read(
    "query_fleet_capabilities",
    "Read current explicit Fleet grants and permitted overview in the active vendor company; company title or foreman/Gate role does not grant Fleet authority.",
  ),
  read(
    "query_fleet_briefing",
    "Read one authorized Fleet run page and exceptions; use returned nextCursor for more. Loaded counts are not complete totals. No telemetry or device capture is inferred.",
    page,
  ),
  read(
    "query_fleet_runs",
    "Read one run page permitted by current company/fleet/site grants and own-driver assignment; use returned nextCursor for more. Loaded counts are not complete totals.",
    page,
  ),
  read(
    "query_fleet_run_detail",
    "Read exact authorized run, ordered stops, recorded loads, user-reported inspection, events, current version and allowed actions.",
    { runId: id },
    ["runId"],
  ),
  read(
    "query_fleet_home",
    "Read the active member's role-scoped Fleet home projection. Returns only canonical next actions, priorities, warnings and isolated module states permitted to the current company membership.",
    { module: { type: "string", enum: ["summary", "dispatch", "yard", "driver", "office", "assets", "map", "history", "compliance"] } },
  ),
  read(
    "query_fleet_yard_orders",
    "Read current-company Yard Orders permitted to the authenticated Fleet capabilities. Yard and Driver users receive only assigned or otherwise authorized work; this does not change readiness or ticket state.",
    { limit: page.limit },
  ),
  read(
    "query_fleet_custody",
    "Read current-company canonical Fleet asset custody observations within the authenticated Fleet and site grants. No third-party telematics or physical condition is inferred.",
    { assetId: id, limit: page.limit },
  ),
  read(
    "query_fleet_yard_operation",
    "Read the exact canonical receipt for one previously prepared Yard operation by its original operation identity. This is recovery/readback only and never retries or changes the order.",
    { operationId: id },
    ["operationId"],
  ),
  read(
    "query_fleet_custody_operation",
    "Read the exact canonical receipt for one previously prepared custody observation by its original operation identity. This is recovery/readback only and never records a new observation.",
    { operationId: id },
    ["operationId"],
  ),
  read(
    "query_fleet_compliance_score",
    "Read the current canonical VNDRLY Fleet compliance score, coded deductions, remediation guidance and privacy-safe Partner preview. Deficiencies are advisory and never block ticket flow.",
  ),
  action(
    "manage_fleet_yard_order",
    "Prepare one exact authorized Yard Order assignment, start or report action after explicit confirmation. Driver self-dispatch is limited to the driver's own authorized run. Keeps the same operation identity for recovery and returns canonical readback.",
    {
      orderId: id,
      expectedVersion: { type: "integer", minimum: 0 },
      kind: { type: "string", enum: ["assign", "start", "report"] },
      assignedToUserId: { type: "integer", minimum: 1 },
      outcome: { type: "string", enum: ["ready", "needs_attention", "unable_to_complete"] },
      actualAssetIds: { type: "array", maxItems: 100, items: id },
      findings: z.toJSONSchema(FleetYardOrderSchema.shape.findings,{io:"input",unrepresentable:"any"}),
      notes: { type: "string", maxLength: 2000 },
    },
    ["orderId", "expectedVersion", "kind"],
  ),
  action(
    "record_fleet_custody",
    "Prepare one exact VNDRLY Fleet custody observation after explicit confirmation. Actor, company, membership, session and operation identity are server-bound; this never certifies physical condition or third-party telemetry.",
    {
      expectedVersion: { type: "integer", minimum: 0 },
      assetId: id,
      state: { type: "string", enum: ["intake", "at_yard", "reserved", "attached", "in_transit", "returned", "transferred"] },
      method: { type: "string", enum: ["gate_scan", "gps_geofence", "manual", "driver_app"] },
      observedAt: { type: "string", format: "date-time" },
      yardId: { ...id, type: ["string", "null"] },
      runId: { ...id, type: ["string", "null"] },
      detailId: { ...id, type: ["string", "null"] },
      latitude: { type: ["number", "null"], minimum: -90, maximum: 90 },
      longitude: { type: ["number", "null"], minimum: -180, maximum: 180 },
      notes: { type: "string", maxLength: 2000 },
    },
    ["expectedVersion", "assetId", "state", "method", "observedAt"],
  ),
  read(
    "query_fleet_resources",
    "Read eligible company Fleet driver and inventory vehicle/trailer selection context. Fleet Manager or Dispatcher only; dispatch rechecks holds, custody, site grants and concurrent assignments.",
  ),
  read("query_fleet_driver_availability", "Read bounded saved availability records and exact fingerprint for a driver in your current authorized Fleet. Managers/dispatchers can read shared-fleet drivers; drivers can read only themselves. Records are not physical readiness. Read query_fleet_run_detail for exact run-window blockers.", { driverUserId: { type: "integer", minimum: 1 } }, ["driverUserId"]),
  {
    ...action("record_fleet_driver_availability", "Prepare recording or replacing one current-company driver's availability interval. Fleet Manager or Dispatcher in the driver's shared Fleet only. Read records/fingerprint first; select recordId or null for a new nonoverlapping record, exact window/timezone and available boolean. Human approval required. This records planning evidence, never starts duty or verifies physical readiness. Current commitments, permissions and snapshot are rechecked.", {}, []),
    inputSchema: { type: "object", properties: z.toJSONSchema(FleetAvailabilityInputSchema).properties ?? {}, required: ["operationId", "driverUserId", "recordId", "expectedFingerprint", "window", "available"], additionalProperties: false },
  },
  action(
    "manage_fleet_run",
    "Prepare exact Fleet run creation, dispatch, reassignment or cancellation. Requires explicit Fleet Manager or Dispatcher grants. Scheduled dispatch/reassignment requires covering recorded availability without confirmed conflicts; unplanned runs retain existing policy and have no verified availability window. Separate dispatch, driver acknowledgement and physical departure; never claim prepared means saved. For create first read query_fleet_billing_options and supply required billing {mode:new_ticket,workTypeId,afeNumber,workDate} or {mode:existing_ticket,ticketId,afeNumber,workDate}, fleetId,title,driverUserId,vehicleAssetId and the complete ordered stops with UUID id/siteId/kind pickup|delivery|return/zero-based sequence. link_ticket links only an existing authorized ticketId without changing the ticket. Equipment references existing inventory explicitly assigned to this fleet; no location collector starts.",
    {
      ...common,
      action: {
        type: "string",
        enum: ["create", "dispatch", "reassign", "cancel", "link_ticket"],
      },
      fleetId: id,
      billing: z.toJSONSchema(CreateFleetRunSchema.shape.billing),
      schedule: z.toJSONSchema(FleetScheduleSchema.nullable()),
      title: { type: "string", minLength: 1, maxLength: 200 },
      driverUserId: { type: "integer", minimum: 1 },
      vehicleAssetId: id,
      trailerAssetId: { anyOf: [id, { type: "null" }] },
      stops: {
        type: "array",
        minItems: 1,
        maxItems: 50,
        items: {
          type: "object",
          properties: {
            id,
            siteId: { type: "integer", minimum: 1 },
            kind: { type: "string", enum: ["pickup", "delivery", "return"] },
            sequence: { type: "integer", minimum: 0 },
          },
          required: ["id", "siteId", "kind", "sequence"],
          additionalProperties: false,
        },
      },
      reason: { type: "string", minLength: 1, maxLength: 500 },
    },
    ["action"],
  ),
  action(
    "acknowledge_fleet_assignment",
    "Prepare acknowledging only your exact dispatched run. Requires your current Driver grant and assignment; cannot respond for a coworker.",
    common,
    ["runId", "expectedVersion"],
  ),
  action(
    "transition_fleet_run",
    "Prepare your own run user-reported inspection, start, ordered stop arrival/departure, load/delivery record or closeout. Supply actual observations and exact IDs; no invented GPS, media, regulatory clearance or manifests. Inspection requires outcome+notes plus the exact snapshotted configured inspectionResponses (id/outcome/actual notes) when present. Required fields and manifestValues must come from actual user observations; ask for missing values, never invent answers. Before start record an actual initial meter (reading, unit miles|kilometers, notes); closeout requires a second ending meter. Fuel records require actual positive quantity, unit gallons|liters and notes. Pause requires reason; resume rechecks readiness. Load requires new loadId,commodity,positive quantity,unit,manifestReference; delivery requires exact loadId+deliveryReference. Read allowedActions and version first. Closeout submits for review; it does not approve a ticket or financial record.",
    {
      ...common,
      action: {
        type: "string",
        enum: [
          "inspect",
          "start",
          "arrive_stop",
          "depart_stop",
          "record_load",
          "record_delivery",
          "submit_closeout",
          "pause",
          "resume",
          "record_fuel",
          "record_meter",
        ],
      },
      stopId: id,
      inspectionResponses: z.toJSONSchema(FleetInspectionResponsesSchema),
      manifestValues: z.toJSONSchema(FleetManifestValuesSchema),
      inspectionOutcome: {
        type: "string",
        enum: ["passed", "defect_reported"],
      },
      notes: { type: "string", minLength: 1, maxLength: 2000 },
      loadId: id,
      commodity: { type: "string", minLength: 1, maxLength: 100 },
      quantity: { type: "number", exclusiveMinimum: 0 },
      unit: { type: "string", minLength: 1, maxLength: 40 },
      manifestReference: { type: "string", minLength: 1, maxLength: 200 },
      deliveryReference: { type: "string", minLength: 1, maxLength: 200 },
    },
    ["runId", "expectedVersion", "action"],
  ),
  action(
    "review_fleet_closeout",
    "Accepting per_hour or per_day billing requires explicit office-entered positive billingQuantity in actual hours or days; never infer from GPS or elapsed duration. Prepare acceptance or return of exact submitted Fleet closeout, with reason and current version. Explicit Fleet Manager only; Dispatchers and Drivers cannot review. This reviews user-reported Fleet records, not validated media, regulated inspection or ticket/payment approval.",
    {
      ...common,
      decision: { type: "string", enum: ["accept", "return"] },
      reason: { type: "string", minLength: 1, maxLength: 500 },
    },
    ["runId", "expectedVersion", "decision", "reason"],
  ),
  action(
    "set_fleet_preferences",
    "Prepare your explicit default VNDRLY workspace and selected accessible fleet. This never grants authority or switches company. Read current preference version first.",
    {
      expectedVersion: { type: "integer", minimum: 1 },
      defaultWorkspace: {
        type: "string",
        enum: ["standard", "fleet_desk", "fleet_my_day"],
      },
      selectedFleetId: { anyOf: [id, { type: "null" }] },
    },
    ["expectedVersion", "defaultWorkspace", "selectedFleetId"],
  ),
];
