import { TRAINING_TOOL_NAMES } from "./training-tools";
import { EQUIPMENT_TOOL_NAMES } from "./equipment-tools";
import { STAFF_PROFILE_TOOL_NAMES } from "./staff-profile-tools";
import {FLEET_AUXILIARY_TOOLS,FLEET_COMMERCIAL_TOOLS,FLEET_COMMERCIAL_READ_TOOLS} from "./fleet-commercial-tools";
import { INVITATION_CAPABILITY_TOOLS } from "./capabilities/invitations";
import { WORKFORCE_CAPABILITY_TOOLS } from "./capabilities/workforce";
import { ASSET_CAPABILITY_TOOLS } from "./capabilities/assets";
import { TRIP_CAPABILITY_TOOLS } from "./capabilities/trips";
import { SAFETY_CAPABILITY_TOOLS } from "./capabilities/safety";
import { ACCOUNT_CAPABILITY_TOOLS } from "./capabilities/accounts";
import { MARKETPLACE_TOOLS, MARKETPLACE_READ_TOOL_NAMES } from "./marketplace-tool-catalog";
import {
  ASK_V_TOOL_REGISTRY,
  normalizeAskVRole,
  type AskVRole,
  type AskVToolDefinition,
} from "./tool-registry";
import {
  WORK_HUB_TOOL_FAMILIES,
  WORK_HUB_TOOL_NAMES_BY_FAMILY,
  type WorkHubToolFamily,
} from "./work-hub-tools";

const IMPLEMENTATION_A_TOOL_NAMES = [
  ...INVITATION_CAPABILITY_TOOLS, ...WORKFORCE_CAPABILITY_TOOLS, ...ASSET_CAPABILITY_TOOLS,
  ...TRIP_CAPABILITY_TOOLS, ...SAFETY_CAPABILITY_TOOLS, ...ACCOUNT_CAPABILITY_TOOLS,
].map((tool) => tool.name);

const CORE_TOOLS = new Set([
  "query_my_last_gate_shift",
  "select_tool_pack",
  "lookup_user_progress",
  "query_attention_briefing",
  "query_notifications",
  "query_site_locations",
  "lookup_site_detail",
  "open_screen",
  "focus_control",
  "prefill_draft",
  "launch_camera",
]);

const GATE_SCREEN_TOOLS = new Set([
  "read_gate_task",
  "update_gate_task",
  "query_gate_visit_movements", "confirm_gate_visit_movement",
  "manage_gate_shift",
  "offer_gate_workflow",
  "query_gate_setup_progress",
  "query_gate_daily_billing", "configure_gate_daily_billing", "invoice_gate_post",
  "query_gate_stations", "create_sitecom_gate", "query_sitecom_startup_options",
  "query_gate_arrivals",
  "query_gate_change_over",
  "query_shift_notes",
  "query_gate_report",
  "query_gate_log",
  "search_gate_history",
  "resolve_gate_check_in",
  "prepare_visitor_check_in",
  "find_active_visitors",
  "prepare_visitor_check_out",
  "confirm_visitor_check_in",
  "confirm_visitor_check_out",
  "start_paid_travel",
  "assume_gate_shift",
  "set_gate_coverage_status",
  "deliver_gate_report",
  "reconcile_stale_gate_visit",
  "reverse_gate_reconciliation",
  "query_active_visitors",
  "query_visits",
]);

const TICKET_SCREEN_TOOLS = new Set([
  "get_ticket_preparation",
  "save_ticket_preparation",
  "record_ticket_routing_event",
  "get_ticket_approval_route",
  "manage_work_hub_approval",
  "schedule_ticket_crew",
  "set_ticket_flag",
  "acknowledge_ticket_assignment",
  "manage_ticket_record",
  "lookup_open_tickets",
  "query_gps_trail",
  "query_ticket_labor",
  "query_ticket_logged_miles",
  "query_work_type_history",
  "query_ticket_detail",
  "query_tickets",
  "query_ticket_notes",
  "query_ticket_proof_packet",
  "query_ticket_crew",
  "query_ticket_route_eta",
  "query_ticket_mileage_audit",
  "set_ticket_lifecycle",
  "close_ticket_for_review",
  "post_ticket_comment",
  "start_ticket_entry",
]);

const SAFETY_SCREEN_TOOLS = new Set([
  ...SAFETY_CAPABILITY_TOOLS.map(tool => tool.name),
  "query_safety_events",
  "lookup_safety_metrics",
  "draft_safety_report",
]);

const ONBOARDING_SCREEN_TOOLS = new Set([
  "start_onboarding",
  "set_onboarding_field",
  "complete_onboarding_step",
  "finalize_onboarding",
]);

export const VOICE_WORKFLOWS = [
  "auto",
  "gate",
  "gate_notes",
  "locations",
  "tickets",
  "safety",
  "onboarding",
  "operations",
  "finance",
  "reports",
  "catalog",
  "marketplace",
  "market",
  "fleet",
  "fleet_cargo",
  "fleet_maintenance",
  "fleet_commercial",
  "finance_actions",
  "notifications",
  "assets",
  "workforce",
  "trips",
  "accounts",
  "collaboration",
  "tasks",
  "training",
  "scheduling",
  "calls",
  "meetings",
  "files",
  "administration",
  "workday",
  "device_capture",
  "workflow_navigation",
  "gate_recovery",
  "work_hub_command",
] as const;
export type VoiceWorkflow = (typeof VOICE_WORKFLOWS)[number];
export function isVoiceWorkflow(value: unknown): value is VoiceWorkflow {
  return (
    typeof value === "string" &&
    (VOICE_WORKFLOWS as readonly string[]).includes(value)
  );
}
// Ticket preparation lives in the ticket pack; template authoring lives in
// administration. Keep task execution small enough for realtime selection.
const TASK_SPECIALIST_TOOLS = new Set([
  "get_ticket_approval_route", "get_ticket_preparation", "save_ticket_preparation", "record_ticket_routing_event",
  "manage_work_hub_form_template", "manage_work_hub_checklist_template",
]);
const TASK_EXECUTION_TOOLS = [...WORK_HUB_TOOL_NAMES_BY_FAMILY.tasks].filter(name => !TASK_SPECIALIST_TOOLS.has(name) && !TRAINING_TOOL_NAMES.has(name) && !EQUIPMENT_TOOL_NAMES.has(name));
const WORKFLOW_TOOLS: Record<Exclude<VoiceWorkflow, "auto">, Set<string>> = {
  assets: new Set([...ASSET_CAPABILITY_TOOLS.map(tool => tool.name),...EQUIPMENT_TOOL_NAMES]),
  training: new Set([...TRAINING_TOOL_NAMES,...[...WORK_HUB_TOOL_NAMES_BY_FAMILY.tasks].filter(name=>name.includes("library"))]),
  workforce: new Set([...WORKFORCE_CAPABILITY_TOOLS, ...INVITATION_CAPABILITY_TOOLS].map(tool => tool.name).concat("find_work_hub_people",...STAFF_PROFILE_TOOL_NAMES)),
  trips: new Set(TRIP_CAPABILITY_TOOLS.map(tool => tool.name)),
  accounts: new Set(ACCOUNT_CAPABILITY_TOOLS.map(tool => tool.name)),
  notifications: new Set(["query_notifications", "mark_notifications_read"]),
  fleet: new Set(ASK_V_TOOL_REGISTRY.filter(tool => /fleet/.test(tool.name) && !/cargo|replacement|maintenance|defect|compliance|agreement|rate|invoice|billing/.test(tool.name)).map(tool => tool.name)),
  fleet_cargo: new Set(ASK_V_TOOL_REGISTRY.filter(tool => /fleet/.test(tool.name) && /cargo|replacement/.test(tool.name)).map(tool => tool.name)),
  fleet_maintenance: new Set(ASK_V_TOOL_REGISTRY.filter(tool => /fleet/.test(tool.name) && /maintenance|defect|compliance/.test(tool.name)).map(tool => tool.name)),
  fleet_commercial: new Set([...FLEET_COMMERCIAL_TOOLS, ...FLEET_AUXILIARY_TOOLS, ...FLEET_COMMERCIAL_READ_TOOLS].map(tool => tool.name)),
  finance_actions: new Set(["record_ticket_payment", "reverse_ticket_payment_record", ...WORK_HUB_TOOL_NAMES_BY_FAMILY.finance]),
  collaboration: new Set(WORK_HUB_TOOL_NAMES_BY_FAMILY.collaboration),
  tasks: new Set(TASK_EXECUTION_TOOLS),
  scheduling: new Set(WORK_HUB_TOOL_NAMES_BY_FAMILY.scheduling),
  calls: new Set(WORK_HUB_TOOL_NAMES_BY_FAMILY.calls),
  meetings: new Set(WORK_HUB_TOOL_NAMES_BY_FAMILY.meetings),
  files: new Set(WORK_HUB_TOOL_NAMES_BY_FAMILY.files),
  administration: new Set([...WORK_HUB_TOOL_NAMES_BY_FAMILY.administration,...STAFF_PROFILE_TOOL_NAMES, "manage_work_hub_form_template", "manage_work_hub_checklist_template", "query_company_operations", "set_company_operations"]),
  gate: GATE_SCREEN_TOOLS,
  gate_notes: new Set(["query_operating_gate", "query_gate_stations", "query_gate_change_over", "query_shift_notes", "query_gate_log", "manage_gate_shift", "query_all_gates_activity", "query_gate_staffing_alerts", "query_gate_recovery_operators"]),
  locations: new Set(["query_gate_coverage_map", "query_map_equipment", "lookup_crew_member_status", "lookup_map_origin", "estimate_driving_route", "launch_maps"]),
  tickets: TICKET_SCREEN_TOOLS,
  safety: SAFETY_SCREEN_TOOLS,
  onboarding: ONBOARDING_SCREEN_TOOLS,
  operations: new Set([
    "query_vendor_performance",
    "query_field_metrics",
    "lookup_site_operational_status",
    "query_live_crew",
    "lookup_crew_member_status",
    "query_crew_eta",
    "query_crew_route_summary",
    "lookup_map_origin",
    "estimate_driving_route",
    "query_certifications",
    "lookup_org_contacts",
    "query_flagged_tickets",
  ]),
  finance: new Set([
    "query_fleet_billing_options",
    "query_gate_daily_billing",
    "lookup_open_invoices",
    "query_invoice_summary",
    "query_invoices",
    "query_invoice_lines",
    "query_ar_aging",
    "query_revenue_summary",
    "query_crew_cost",
    "lookup_ticket_payment_status",
    "lookup_accounting_connection",
  ]),
  reports: new Set([
    "query_my_work_history",
    "query_gate_report",
    "query_sales_tax_by_state",
    "query_nec1099_summary",
    "query_1099_k_summary",
    "query_1099_misc_summary",
    "query_revenue_summary",
    "query_vendor_performance",
    "query_field_metrics",
  ]),
  catalog: new Set([
    ...MARKETPLACE_READ_TOOL_NAMES,
    "query_hotlist_jobs",
    "query_hotlist_bids",
    "query_vendor_catalog",
    "query_partner_approvals",
  ]),
  workday: new Set(["set_my_shift_status","manage_my_workday","set_my_on_call_status","query_my_workday","query_native_work_status"]),
  device_capture: new Set(["request_native_location","request_native_ticket_photo","query_native_device_requests"]),
  workflow_navigation: new Set(["deep_link_to"]),
  gate_recovery: new Set(["admit_gate_visit","recover_gate_watch","query_native_work_status","set_my_shift_status"]),
  work_hub_command: new Set(["propose_work_hub_action","query_work_hub","search_work_hub","get_work_hub_activity","get_work_hub_briefing","query_company_operations"]),
  market: new Set(["get_stock_quote", "get_crude_oil_price"]),
  marketplace: new Set(MARKETPLACE_TOOLS.map(tool => tool.name)),
};

const ROLE_READ_TOOLS: Record<AskVRole, Set<string>> = {
  admin: new Set([
    "query_tickets",
    "query_live_crew",
    "query_crew_eta",
    "lookup_org_contacts",
  ]),
  partner: new Set(["query_tickets", "query_live_crew", "lookup_site_detail"]),
  vendor: new Set([
    "query_tickets",
    "query_live_crew",
    "query_crew_eta",
    "lookup_crew_member_status",
  ]),
  field_employee: new Set([
    "query_tickets",
    "query_ticket_detail",
    "query_ticket_route_eta",
  ]),
  any: new Set(["query_tickets"]),
};

export function voiceWorkflowForPath(path: string): VoiceWorkflow {
  if (/\/fleet(?:[/-]|$)/i.test(path)) return "fleet";
  if (/onboarding/i.test(path)) return "onboarding";
  if (/gate|site-security|visitor|change-over|shift-notes/i.test(path)) return "gate";
  if (/ticket/i.test(path)) return "tickets";
  if (/safety/i.test(path)) return "safety";
  if (/invoice|statement|bill|accounting/i.test(path)) return "finance";
  if (/report|analytics/i.test(path)) return "reports";
  if (/service-marketplace|job-offers|vendor-capabilities/i.test(path)) return "marketplace";
  if (/hotlist|catalog/i.test(path)) return "catalog";
  if (/crew|site|field-employee/i.test(path)) return "operations";
  return "auto";
}

export function workHubToolFamilyForPath(path: string): WorkHubToolFamily {
  const module = path.toLowerCase().match(/\/work-hub\/([^/?#]+)/)?.[1] ?? "activity";
  if (["chat", "channels", "crews"].includes(module)) return "collaboration";
  if (["calendar"].includes(module)) return "scheduling";
  if (["calls", "voicemail"].includes(module)) return "calls";
  if (["files", "notes", "files-notes", "inventory", "assets"].includes(module)) return "files";
  if (["tasks", "forms", "tasks-forms", "library", "bundle", "assignment", "training", "checklist"].includes(module)) return "tasks";
  if (["meetings"].includes(module)) return "meetings";
  if (["billing", "payroll", "finance"].includes(module)) return "finance";
  if (["administration", "admin", "import-export", "implementation-exports", "settings", "settings-connections", "connections"].includes(module)) return "administration";
  return "command";
}

export function toolsForRealtime(args: {
  role: AskVRole | string | null | undefined;
  membershipRole?: string | null;
  path?: string | null;
  entityId?: number | null;
  workflow?: VoiceWorkflow;
  gateGuidance?: boolean;
}): AskVToolDefinition[] {
  const role = normalizeAskVRole(args.role);
  const path = args.path ?? "";
  const siteSecurity = /(?:^|\/)site-security(?:[/?#]|$)/i.test(path);
  const allowed = new Set<string>(CORE_TOOLS);
  if (!args.workflow || args.workflow === "auto") for (const name of ROLE_READ_TOOLS[role] ?? []) allowed.add(name);
  const workflow =
    args.workflow && args.workflow !== "auto"
      ? args.workflow
      : voiceWorkflowForPath(path);
  if (workflow !== "auto")
    for (const name of WORKFLOW_TOOLS[workflow]) allowed.add(name);
  if (["vendor","admin"].includes(role) && /employees|people|staff|gate-map|work-hub\/(?:administration|admin)/i.test(path)) for (const name of STAFF_PROFILE_TOOL_NAMES) allowed.add(name);
  if (args.gateGuidance || /^\/(?:(?:mobile|native)\/)?(?:dashboard|work-hub(?:\/askv)?)\/?(?:[?#].*)?$/.test(path)) allowed.add("query_gate_setup_progress");
  if (args.gateGuidance || /\/work-hub\/askv(?:[/?#]|$)/.test(path)) allowed.add("offer_gate_workflow");
  if (/\/(fleet(?:-map|-log)?|gate-map|company-operations)(?:\/|$)/i.test(path)) {
    for(const tool of ASK_V_TOOL_REGISTRY) if([...FLEET_COMMERCIAL_TOOLS,...FLEET_AUXILIARY_TOOLS].some(row=>row.name===tool.name)||tool.name.startsWith("query_fleet_") || ["create_fleet_inventory_asset","enroll_fleet_inventory_asset","edit_fleet_inventory_asset","recommend_fleet_destinations","save_fleet_ticket_plan","save_fleet_destination","finalize_fleet_ticket"].includes(tool.name) || tool.name === "query_gate_coverage_map" || tool.name === "query_company_operations" || tool.name === "set_company_operations") allowed.add(tool.name);
  }
  if(role==="partner"&&args.membershipRole==="admin"&&/partners|fleet-agreements/.test(path))for(const name of ["approve_fleet_rate_agreement","query_fleet_compliance_policy","query_fleet_policy_impact","activate_fleet_compliance_policy"])allowed.add(name);
  // Financial workflow selection remains read-only; Gate billing writes are
  // offered on their own reviewed screen and still require trusted approval.
  if (role === "vendor" && /\/gate(?:\/history\/billing|-billing)(?:\/|$)/i.test(path)) {
    allowed.add("configure_gate_daily_billing"); allowed.add("invoice_gate_post");
  }
  if (siteSecurity || /change-over(?:[/?#]|$)/i.test(path)) {
    for (const name of ["query_all_gates_activity", "query_gate_staffing_alerts", "query_gate_recovery_operators", "recover_gate_watch"]) allowed.add(name);
  }
  if (siteSecurity || /(?:\/gate(?:\/|$)|\/gate-map(?:[/?#]|$)|\/work-hub\/calendar(?:[/?#]|$))/i.test(path)) {
    allowed.add("manage_work_hub_shift");
    allowed.add("find_work_hub_people");
  }
  if (siteSecurity || /(?:^|\/)gate(?:[/?#]|$)|gate-history(?:[/?#]|$)/i.test(path)) {
    for (const name of ["admit_gate_visit", "query_native_work_status", "set_my_shift_status"]) allowed.add(name);
  }
  if(args.workflow === "assets" || /\/(?:equipment-tracking|equipment)(?:[/?#]|$)/i.test(path)) for(const name of EQUIPMENT_TOOL_NAMES)allowed.add(name);
  if(/\/vndrly-u(?:[/?#]|$)/i.test(path)) for(const name of WORK_HUB_TOOL_NAMES_BY_FAMILY.tasks)if(name.includes("library"))allowed.add(name);
  const inWorkHub = /\/work-hub(?:\/|$)/i.test(path);
  if (/\/(?:profile|compliance)(?:\/|$)/i.test(path)) {
    for (const name of ["get_work_hub_settings", "set_work_hub_language", "get_work_hub_connections", "prepare_work_hub_profile", "confirm_work_hub_profile", "get_work_hub_gate_locations", "prepare_work_hub_gate_location", "confirm_work_hub_gate_location"]) allowed.add(name);
  }
  if (inWorkHub) {
    if(workHubToolFamilyForPath(path)==="meetings") allowed.delete("launch_scanner");
    if (workHubToolFamilyForPath(path) === "files") {
      for (const tool of ASSET_CAPABILITY_TOOLS) allowed.add(tool.name);
      for (const name of ["list_work_hub_channels", "list_work_hub_notes", "manage_work_hub_note"]) allowed.add(name);
    }
    allowed.delete("query_work_hub");
    allowed.delete("propose_work_hub_action");
    const families = /\/work-hub\/stash(?:[/?#]|$)/i.test(path)
      ? ["scheduling" as const, "collaboration" as const]
      : workHubToolFamilyForPath(path) === "command" &&
      /\/work-hub\/askv(?:[/?#]|$)/i.test(path)
        ? ["command" as const]
        : [workHubToolFamilyForPath(path)];
    if (/\/work-hub(?:\/?(?:[?#].*)?|\/askv(?:[/?#].*)?)$/i.test(path)) {
      for (const name of WORKFLOW_TOOLS.market) allowed.add(name);
    }
    for (const family of families) {
      for (const name of family === "tasks" ? TASK_EXECUTION_TOOLS : WORK_HUB_TOOL_NAMES_BY_FAMILY[family]) {
        allowed.add(name);
      }
    }
    if(workHubToolFamilyForPath(path)==="tasks") {
      const libraryPage=/\/work-hub\/(?:library|bundle|assignment|training|checklist)(?:[/?#]|$)/i.test(path);
      for(const name of WORK_HUB_TOOL_NAMES_BY_FAMILY.tasks) {
        const libraryTool=name.includes("library");
        if(libraryPage ? !libraryTool : libraryTool && !["get_library_checklist"].includes(name)) allowed.delete(name);
      }
    }
    // Conversation pages need messaging and away rules; crew administration
    // belongs to its own page. The Ask V command page retains both workflows.
    if (/\/work-hub\/(?:chat|channels)(?:[/?#]|$)/i.test(path)) {
      for (const name of ["get_work_hub_crew_members", "manage_work_hub_crew", "manage_work_hub_crew_member"]) allowed.delete(name);
    }
    if (/\/work-hub\/crews(?:[/?#]|$)/i.test(path)) {
      for (const name of ["query_work_hub_away_responder", "query_work_hub_away_channels", "manage_work_hub_away_responder", "list_work_hub_messages", "send_work_hub_message", "manage_work_hub_message", "react_work_hub_message", "mark_work_hub_channel_read", "list_work_hub_notes", "manage_work_hub_note", "manage_work_hub_chat", "respond_work_hub_invitation"]) allowed.delete(name);
    }
    if (/\/work-hub\/calendar(?:\/|$)/i.test(path)) {
      for (const name of [
        "find_work_hub_people",
        "list_work_hub_crews",
        "get_work_hub_crew_members",
        "get_task_ticket_options",
        "get_ticket_task_work",
        "manage_task_ticket_work",
        "list_work_hub_tasks",
        "manage_work_hub_task",
      ]) allowed.add(name);
    }
  }
  if(args.workflow === "training" || /\/(?:vndrly-u|work-hub\/(?:library|bundle|course|assignment|training|checklist))(?:[/?#]|$)/i.test(path))for(const name of TRAINING_TOOL_NAMES)allowed.add(name);
  return ASK_V_TOOL_REGISTRY.filter((tool) => {
    if (/shift-notes/i.test(path) && tool.mutating && !(args.workflow === "gate_notes" && tool.name === "manage_gate_shift")) return false;
    if (!allowed.has(tool.name)) return false;
    if (
      tool.companyAdminOnly &&
      args.membershipRole !== "admin"
    ) return false;
    return tool.roles.includes(role) || tool.roles.includes("any");
  });
}
