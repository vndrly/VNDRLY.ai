import { STAFF_PROFILE_TOOLS } from "./staff-profile-tools";
import {GATE_DAILY_BILLING_TOOLS} from "./gate-daily-billing-tools";
import { FLEET_TOOLS } from "./fleet-tools";
import type { Anthropic } from "@workspace/integrations-anthropic-ai/sdk";
import type { AuthorityCapability } from "../../../../lib/api-zod/src/implementation-a/authority";
import { DEEP_LINK_SCREENS, TOOLS } from "./tools";
import { INVITATION_CAPABILITY_TOOLS } from "./capabilities/invitations";
import { WORKFORCE_CAPABILITY_TOOLS } from "./capabilities/workforce";
import { ASSET_CAPABILITY_TOOLS } from "./capabilities/assets";
import { TRIP_CAPABILITY_TOOLS } from "./capabilities/trips";
import { SAFETY_CAPABILITY_TOOLS } from "./capabilities/safety";
import { ACCOUNT_CAPABILITY_TOOLS } from "./capabilities/accounts";
import { TICKET_WORKFLOW_TOOLS } from "./ticket-workflow-tools";
import { GATE_WORKFLOW_TOOLS } from "./gate-workflow-tools";
import { GATE_MOVEMENT_TOOLS } from "./gate-movement-tools";
import { GATE_TASK_TOOLS } from "./gate-task-state";
import { MARKETPLACE_TOOL_METADATA } from "./marketplace-tool-catalog";
import {
  WORK_HUB_TOOL_METADATA,
  type WorkHubToolFamily,
} from "./work-hub-tools";

export type AskVRole = "admin" | "partner" | "vendor" | "field_employee" | "any";
export type AskVConfirmationMode = "none" | "required";
export type AskVRiskLevel = "read" | "low" | "high";
export type AskVExecution = "server" | "client";
export type AskVToolPack = "core" | "role" | "screen";
export type AskVAuditTarget =
  | "ticket"
  | "notification"
  | "onboarding"
  | "message"
  | "site"
  | "crew"
  | "safety"
  | "hotlist"
  | "invoice"
  | "asset" | "file" | "station" | "channel" | "task" | "occurrence" | "export" | "profile"
  | "work_hub";

export interface AskVToolDefinition {
  name: string;
  description: string;
  inputSchema: Anthropic.Tool["input_schema"];
  roles: AskVRole[];
  mutating: boolean;
  confirmation: AskVConfirmationMode;
  risk?: AskVRiskLevel;
  execution?: AskVExecution;
  pack?: AskVToolPack;
  auditTarget?: AskVAuditTarget;
  workHubFamily?: WorkHubToolFamily;
  companyAdminOnly?: boolean;
  authorityCapability?: AuthorityCapability;
}

export interface OpenAIRealtimeTool {
  type: "function";
  name: string;
  description: string;
  parameters: Anthropic.Tool["input_schema"];
}

export interface OpenAIRealtimeToolMetadata {
  name: string;
  mutating: boolean;
  confirmation: AskVConfirmationMode;
  auditTarget: AskVAuditTarget | null;
}

type ToolMetadata = Omit<AskVToolDefinition, "name" | "description" | "inputSchema">;
type JsonSchema = Record<string, unknown>;

const ALL_SIGNED_IN_ROLES: AskVRole[] = ["admin", "partner", "vendor", "field_employee"];
const OFFICE_ROLES: AskVRole[] = ["admin", "partner", "vendor"];
const GATE_ROLES: AskVRole[] = ["admin", "partner", "vendor", "field_employee"];
const VENDOR_FIELD_ROLES: AskVRole[] = ["admin", "vendor", "field_employee"];
const ONBOARDING_ROLES: AskVRole[] = ["partner", "vendor", "field_employee"];

export function authorityCapabilityForWorkHubTool(metadata: {
  family: WorkHubToolFamily;
  mutating: boolean;
  companyAdminOnly?: boolean;
  authorityCapability?: AuthorityCapability;
}): AuthorityCapability {
  if (metadata.family === "scheduling" && metadata.mutating) return "schedule.manage";
  if (["collaboration", "calls", "meetings"].includes(metadata.family)) return "meeting.join";
  if (metadata.family === "administration") return "directory.read";
  if (metadata.family === "finance") return metadata.companyAdminOnly ? "pay_rates.read" : "export.read";
  return "events.subscribe";
}

const DEFAULT_METADATA: ToolMetadata = {
  roles: ALL_SIGNED_IN_ROLES,
  mutating: false,
  confirmation: "none",
  risk: "read",
  execution: "server",
  pack: "role",
};

const TOOL_METADATA: Record<string, Partial<ToolMetadata>> = {
  ...Object.fromEntries(Object.entries(MARKETPLACE_TOOL_METADATA).map(([name, metadata]) => [name, {
    roles: metadata.roles, mutating: metadata.mutating,
    confirmation: metadata.mutating ? "required" : "none",
    risk: metadata.mutating ? "high" : "read", execution: "server", pack: "screen", auditTarget: "hotlist",
  }])),
  query_sitecom_startup_options: { roles: ["vendor"], pack: "screen", auditTarget: "site" },
  create_sitecom_gate: { roles: ["vendor"], execution: "client", pack: "screen", auditTarget: "site", confirmation: "none" },
  query_gate_stations: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  query_gate_arrivals: { roles: ["vendor","field_employee"], pack: "screen", auditTarget: "site" },
  query_gate_change_over: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  query_all_gates_activity: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  query_gate_staffing_alerts: { roles: ["vendor", "field_employee"], pack: "screen", auditTarget: "site" },
  query_gate_recovery_operators: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  query_shift_notes: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  ...Object.fromEntries(
    Object.entries(WORK_HUB_TOOL_METADATA).map(([name, metadata]) => [
      name,
      {
        mutating: metadata.mutating,
        confirmation: metadata.mutating ? "required" : "none",
        risk: metadata.mutating ? "high" : "read",
        pack: "screen",
        auditTarget: name.includes("equipment") ? "asset" : name.includes("gate_location") ? "station" : name.includes("profile") ? "profile" : name.includes("file") ? "file" : name.includes("channel") ? "channel" : name.includes("task") ? "task" : name.includes("meeting") || name.includes("replay") ? "occurrence" : name.includes("export") ? "export" : "work_hub",
        workHubFamily: metadata.family,
        companyAdminOnly: metadata.companyAdminOnly,
        authorityCapability: ["query_work_hub_availability","manage_work_hub_availability"].includes(name) ? "events.subscribe" : authorityCapabilityForWorkHubTool(metadata),
        ...(["query_work_hub_availability","manage_work_hub_availability"].includes(name) ? {roles:["field_employee"]} : name === "confirm_work_hub_profile" ? { roles: ["field_employee"] } : name === "prepare_work_hub_profile" ? { roles: ["vendor", "field_employee", "partner", "admin"] } : ["query_company_operations","set_company_operations"].includes(name) ? { roles: ["vendor", "field_employee", "admin"], companyAdminOnly: name === "set_company_operations" } : name.includes("gate_location") ? { roles: ["vendor"], companyAdminOnly: true } : {}),
      },
    ]),
  ),
  query_work_hub: { auditTarget: "work_hub" },
  propose_work_hub_action: { mutating: true, confirmation: "required", risk: "high", auditTarget: "work_hub" },
  lookup_user_progress: { auditTarget: "onboarding" },
  start_onboarding: { roles: ONBOARDING_ROLES, mutating: true, pack: "screen", auditTarget: "onboarding" },
  set_onboarding_field: { roles: ONBOARDING_ROLES, mutating: true, confirmation: "required", pack: "screen", auditTarget: "onboarding" },
  complete_onboarding_step: { roles: ONBOARDING_ROLES, mutating: true, confirmation: "required", pack: "screen", auditTarget: "onboarding" },
  finalize_onboarding: { roles: ["partner", "vendor"], mutating: true, confirmation: "required", pack: "screen", auditTarget: "onboarding" },
  lookup_open_invoices: { roles: OFFICE_ROLES, auditTarget: "invoice" },
  lookup_open_tickets: { auditTarget: "ticket" },
  query_tickets: { auditTarget: "ticket" },
  query_gps_trail: { auditTarget: "ticket" },
  query_vendor_performance: { roles: OFFICE_ROLES },
  query_visits: { roles: OFFICE_ROLES },
  query_field_metrics: { roles: OFFICE_ROLES },
  query_invoice_summary: { roles: OFFICE_ROLES, auditTarget: "invoice" },
  query_sales_tax_by_state: { roles: OFFICE_ROLES },
  query_nec1099_summary: { roles: OFFICE_ROLES },
  query_ticket_detail: { auditTarget: "ticket" },
  query_ticket_proof_packet: { auditTarget: "ticket" },
  query_ticket_crew: { auditTarget: "crew" },
  query_ticket_labor: { auditTarget: "ticket" },
  query_ticket_notes: { auditTarget: "ticket" },
  query_work_type_history: { auditTarget: "ticket" },
  query_invoices: { roles: OFFICE_ROLES, auditTarget: "invoice" },
  query_invoice_lines: { roles: OFFICE_ROLES, auditTarget: "invoice" },
  query_ar_aging: { roles: OFFICE_ROLES, auditTarget: "invoice" },
  query_revenue_summary: { roles: OFFICE_ROLES },
  query_crew_cost: { roles: ["admin", "vendor"] },
  query_1099_k_summary: { roles: OFFICE_ROLES },
  query_1099_misc_summary: { roles: OFFICE_ROLES },
  query_safety_events: { auditTarget: "safety" },
  lookup_safety_metrics: { auditTarget: "safety" },
  lookup_site_operational_status: { auditTarget: "site" },
  query_site_locations: { auditTarget: "site" },
  lookup_site_detail: { auditTarget: "site" },
  query_notifications: { auditTarget: "notification" },
  query_attention_briefing: { auditTarget: "ticket" },
  query_live_crew: { roles: OFFICE_ROLES, auditTarget: "crew" },
  lookup_crew_member_status: { roles: OFFICE_ROLES, auditTarget: "crew" },
  query_crew_eta: { roles: OFFICE_ROLES, auditTarget: "crew" },
  query_crew_route_summary: { roles: OFFICE_ROLES, auditTarget: "crew" },
  lookup_map_origin: { auditTarget: "site" },
  query_ticket_route_eta: { auditTarget: "ticket" },
  query_ticket_mileage_audit: { auditTarget: "ticket" },
  estimate_driving_route: { auditTarget: "ticket" },
  query_hotlist_jobs: { roles: OFFICE_ROLES, auditTarget: "hotlist" },
  query_hotlist_bids: { roles: ["admin", "vendor"], auditTarget: "hotlist" },
  query_vendor_catalog: { roles: OFFICE_ROLES },
  query_partner_approvals: { roles: OFFICE_ROLES },
  query_certifications: { roles: ["admin", "vendor"], auditTarget: "crew" },
  lookup_org_contacts: { roles: OFFICE_ROLES },
  query_flagged_tickets: { auditTarget: "ticket" },
  lookup_ticket_payment_status: { roles: OFFICE_ROLES, auditTarget: "ticket" },
  lookup_accounting_connection: { roles: ["admin", "vendor"] },
  query_active_visitors: { roles: OFFICE_ROLES },
  query_gate_report: { roles: OFFICE_ROLES },
  search_gate_history: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  resolve_gate_check_in: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  prepare_visitor_check_in: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  confirm_visitor_check_in: {
    roles: GATE_ROLES,
    mutating: true,
    confirmation: "required",
    risk: "high",
    pack: "screen",
    auditTarget: "site",
  },
  find_active_visitors: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  prepare_visitor_check_out: { roles: GATE_ROLES, pack: "screen", auditTarget: "site" },
  confirm_visitor_check_out: {
    roles: GATE_ROLES,
    mutating: true,
    confirmation: "required",
    risk: "high",
    pack: "screen",
    auditTarget: "site",
  },
  start_paid_travel: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  assume_gate_shift: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  set_gate_coverage_status: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  admit_gate_visit: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  recover_gate_watch: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  deliver_gate_report: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  reconcile_stale_gate_visit: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  reverse_gate_reconciliation: { roles: GATE_ROLES, mutating: true, confirmation: "required", risk: "high", pack: "screen", auditTarget: "site" },
  set_ticket_lifecycle: { roles: VENDOR_FIELD_ROLES, mutating: true, pack: "screen", auditTarget: "ticket" },
  close_ticket_for_review: {
    roles: VENDOR_FIELD_ROLES,
    mutating: true,
    confirmation: "required",
    risk: "high",
    pack: "screen",
    auditTarget: "ticket",
  },
  // Builds draft fields only; it does not persist or submit a safety report.
  draft_safety_report: { mutating: false, confirmation: "none", pack: "screen", auditTarget: "safety" },
  open_screen: { execution: "client", pack: "core" },
  select_tool_pack: { pack: "core" },
  focus_control: { execution: "client", pack: "core" },
  prefill_draft: { execution: "client", pack: "core" },
  launch_camera: { execution: "client", pack: "core" },
  launch_maps: { execution: "client", pack: "core" },
  launch_scanner: { execution: "client", pack: "core" },
  start_ticket_entry: { execution: "client", pack: "screen", auditTarget: "ticket" },
  mark_notifications_read: { mutating: true, confirmation: "required", auditTarget: "notification" },
  schedule_ticket_crew: { roles: GATE_ROLES, mutating: true, confirmation: "required", auditTarget: "ticket" },
  set_ticket_flag: { mutating: true, confirmation: "required", auditTarget: "ticket" },
  post_ticket_comment: { roles: VENDOR_FIELD_ROLES, mutating: true, confirmation: "required", auditTarget: "message" },
};

export { DEEP_LINK_SCREENS };

export const IMPLEMENTATION_A_CAPABILITY_TOOLS = [
  ...INVITATION_CAPABILITY_TOOLS,
  ...WORKFORCE_CAPABILITY_TOOLS,
  ...ASSET_CAPABILITY_TOOLS,
  ...TRIP_CAPABILITY_TOOLS,
  ...SAFETY_CAPABILITY_TOOLS,
  ...ACCOUNT_CAPABILITY_TOOLS,
];

export const ASK_V_TOOL_REGISTRY: AskVToolDefinition[] = [
  ...STAFF_PROFILE_TOOLS,
  ...GATE_DAILY_BILLING_TOOLS,
  ...FLEET_TOOLS,
  ...TICKET_WORKFLOW_TOOLS,
  ...GATE_WORKFLOW_TOOLS,
  ...GATE_MOVEMENT_TOOLS,
  ...GATE_TASK_TOOLS,
  ...TOOLS.map((tool) => {
    const metadata = { ...DEFAULT_METADATA, ...(TOOL_METADATA[tool.name] ?? {}) };
    return {
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: tool.input_schema,
      roles: metadata.roles,
      mutating: metadata.mutating,
      confirmation: metadata.confirmation,
      risk: metadata.mutating ? (metadata.confirmation === "required" ? "high" : "low") : "read",
      execution: metadata.execution,
      pack: metadata.pack,
      auditTarget: metadata.auditTarget,
      workHubFamily: metadata.workHubFamily,
      companyAdminOnly: metadata.companyAdminOnly,
      authorityCapability: metadata.authorityCapability,
    } satisfies AskVToolDefinition;
  }),
  ...IMPLEMENTATION_A_CAPABILITY_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.input_schema,
    roles: tool.roles,
    mutating: tool.mutating,
    confirmation: tool.confirmation,
    risk: tool.mutating ? ("high" as const) : ("read" as const),
    execution: "server" as const,
    pack: "role" as const,
    auditTarget: tool.name.includes("asset_custody") ? ("asset" as const) : tool.name.includes("incident") ? ("safety" as const) : ("work_hub" as const),
    authorityCapability: tool.authorityCapability,
  })),
];
export function toAnthropicTools(tools: AskVToolDefinition[]): Anthropic.Tool[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.inputSchema,
  }));
}

function withNullableType(schema: JsonSchema): JsonSchema {
  const copy = { ...schema };
  const type = copy.type;
  if (Array.isArray(type)) {
    copy.type = type.includes("null") ? type : [...type, "null"];
  } else if (typeof type === "string") {
    copy.type = type === "null" ? type : [type, "null"];
  } else if (Array.isArray(copy.anyOf)) {
    const hasNull = copy.anyOf.some((item) => {
      return item && typeof item === "object" && (item as JsonSchema).type === "null";
    });
    copy.anyOf = hasNull ? copy.anyOf : [...copy.anyOf, { type: "null" }];
  } else {
    copy.anyOf = [{ ...copy }, { type: "null" }];
    delete copy.type;
    delete copy.properties;
    delete copy.required;
    delete copy.additionalProperties;
  }
  if (Array.isArray(copy.enum) && !copy.enum.includes(null)) {
    copy.enum = [...copy.enum, null];
  }
  return copy;
}

function toStrictRealtimeSchema(schema: unknown, requiredByParent = true): unknown {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return schema;
  const source = schema as JsonSchema;
  const copy: JsonSchema = { ...source };

  if (copy.type === "object") {
    const properties = copy.properties && typeof copy.properties === "object" && !Array.isArray(copy.properties)
      ? (copy.properties as Record<string, unknown>)
      : {};
    const originalRequired = new Set(Array.isArray(copy.required) ? copy.required.filter((item): item is string => typeof item === "string") : []);
    const normalizedProperties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(properties)) {
      normalizedProperties[key] = toStrictRealtimeSchema(value, originalRequired.has(key));
    }
    copy.properties = normalizedProperties;
    copy.required = Object.keys(properties);
    copy.additionalProperties = false;
  } else if (copy.items) {
    copy.items = toStrictRealtimeSchema(copy.items);
  }

  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    if (Array.isArray(copy[key])) {
      copy[key] = copy[key].map((item) => toStrictRealtimeSchema(item));
    }
  }

  return requiredByParent ? copy : withNullableType(copy);
}

export function toRealtimeTools(tools: AskVToolDefinition[]): OpenAIRealtimeTool[] {
  return tools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description,
    parameters: toStrictRealtimeSchema(tool.inputSchema) as Anthropic.Tool["input_schema"],
  }));
}

export function toRealtimeToolMetadata(tools: AskVToolDefinition[]): OpenAIRealtimeToolMetadata[] {
  return tools.map((tool) => ({
    name: tool.name,
    mutating: tool.mutating,
    confirmation: tool.confirmation,
    auditTarget: tool.auditTarget ?? null,
  }));
}

export function normalizeAskVRole(role: string | null | undefined): AskVRole {
  if (role === "admin" || role === "partner" || role === "vendor" || role === "field_employee") {
    return role;
  }
  return "any";
}

export function toolsForRole(role: AskVRole | string | null | undefined): AskVToolDefinition[] {
  const normalized = normalizeAskVRole(role);
  if (normalized === "any") return ASK_V_TOOL_REGISTRY;
  return ASK_V_TOOL_REGISTRY.filter((tool) => tool.roles.includes(normalized) || tool.roles.includes("any"));
}

export function findAskVTool(name: string): AskVToolDefinition | null {
  return ASK_V_TOOL_REGISTRY.find((tool) => tool.name === name) ?? null;
}
