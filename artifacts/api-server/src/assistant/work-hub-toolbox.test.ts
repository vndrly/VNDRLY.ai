import { describe, expect, it } from "vitest";
import { ASK_V_TOOL_REGISTRY } from "./tool-registry";
import { toolsForRealtime, workHubToolFamilyForPath, VOICE_WORKFLOWS } from "./tool-packs";
import { workHubContextRefSchema } from "@workspace/api-zod";
import { bindWorkHubToolScope, resolveExecutableWorkHubToolRequest } from "./work-hub-tool-runtime";

const namesFor = (
  path: string,
  role = "vendor",
  membershipRole: string | null = null,
) =>
  toolsForRealtime({ role, membershipRole, path }).map((tool) => tool.name);

describe("Work Hub AskV web/iOS parity", () => {
  it("makes saved approval roles and assigned sign-offs available in the ticket workspace", () => {
    const tools = namesFor("/tickets/42", "partner", "admin");
    expect(tools).toContain("get_ticket_approval_route");
    expect(tools).toContain("manage_work_hub_approval");
    expect(tools).toEqual(expect.arrayContaining(["get_ticket_preparation", "save_ticket_preparation", "record_ticket_routing_event"]));
  });
  it("keeps preparation saves behind confirmation and preserves the exact reviewed document and version", () => {
    const input = { ticketId: 42, expectedVersion: 3, operationId: "22222222-2222-4222-8222-222222222222", payload: { fields: { serviceCode: "001", glCode: "6000" }, profile: { approvalRoutes: { partner: { mode: "ordered", stages: [] } } }, allocations: [] } };
    expect(resolveExecutableWorkHubToolRequest("save_ticket_preparation", input, false)).toMatchObject({ requiresConfirmation: true });
    expect(resolveExecutableWorkHubToolRequest("save_ticket_preparation", input, true)).toMatchObject({ method: "PUT", path: "/tickets/42/routing", body: { ...input.payload, expectedVersion: 3, operationId: input.operationId } });
    expect(resolveExecutableWorkHubToolRequest("save_ticket_preparation", { ...input, expectedVersion: undefined }, true)).toHaveProperty("error");
    expect(resolveExecutableWorkHubToolRequest("record_ticket_routing_event", { ...input, payload: { stage: "received", reference: "Actual portal receipt 001", note: "", amountCents: null } }, true)).toMatchObject({ method: "POST", path: "/tickets/42/routing/events", body: { reference: "Actual portal receipt 001", expectedVersion: 3 } });
  });
  it("advertises only executable canonical command contexts, including chat", () => {
    for (const entry of ASK_V_TOOL_REGISTRY) {
      const context = (entry.inputSchema.properties as Record<string, any> | undefined)?.context;
      if (!context?.properties?.kind?.enum) continue;
      const kinds: string[] = context.properties.kind.enum;
      expect(kinds, entry.name).toContain("chat");
      for (const kind of kinds) {
        expect(workHubContextRefSchema.safeParse({ kind, id: "synthetic-demo" }).success, `${entry.name}: ${kind}`).toBe(true);
      }
    }
  });
  it("does not advertise operations that lack a safe executable Work Hub route", () => {
    const actions = (name: string) => {
      const tool = ASK_V_TOOL_REGISTRY.find((entry) => entry.name === name);
      const properties = tool?.inputSchema.properties as
        | Record<string, { enum?: string[] }>
        | undefined;
      return properties?.action?.enum;
    };
    expect(actions("manage_work_hub_channel")).toEqual(["create", "delete"]);
    expect(actions("manage_work_hub_channel_member")).toEqual(["add", "invite"]);
    expect(actions("manage_work_hub_shift")).toEqual([
      "create",
      "claim",
      "update",
      "reschedule",
      "cancel",
    ]);
    expect(actions("manage_work_hub_scheduling")).toEqual([
      "set_availability",
      "book",
    ]);
    expect(actions("manage_work_hub_meeting")).toEqual([
      "create",
      "join",
      "leave",
      "end",
      "update",
      "reschedule",
      "cancel",
      "set_assistant",
    ]);
    expect(actions("manage_work_hub_meeting_file")).toEqual(["delete"]);
    expect(actions("moderate_work_hub_meeting")).toEqual([
      "host_mute",
      "release_host_mute",
      "remove",
      "request_to_speak",
      "check_in",
      "check_out",
    ]);
    expect(actions("manage_work_hub_task")).toEqual([
      "create",
      "update",
      "complete",
      "cancel",
    ]);
    expect(actions("manage_work_hub_form_template")).toEqual([
      "create",
      "assign",
    ]);
    expect(actions("manage_work_hub_approval")).toEqual([
      "request",
      "approve",
      "reject",
    ]);
  });

  it.each([true, false])("maps reviewed assistant invitation state %s to the exact guarded canonical route", (invited) => {
    const occurrenceId = "11111111-1111-4111-8111-111111111111";
    const operationId = "22222222-2222-4222-8222-222222222222";
    const session = { userId: 9, role: "vendor", vendorId: 4 };
    const input = { ...bindWorkHubToolScope({ action: "set_assistant", occurrenceId, payload: { expectedVersion: 3, invited } }, session, "manage_work_hub_meeting"), operationId };
    expect(resolveExecutableWorkHubToolRequest("manage_work_hub_meeting", input, false, session)).toHaveProperty("error");
    expect(resolveExecutableWorkHubToolRequest("manage_work_hub_meeting", input, true, session)).toMatchObject({ method: "POST", path: `/work-hub/meetings/${occurrenceId}/askv`, body: { operationId, expectedVersion: 3, invited } });
    expect(resolveExecutableWorkHubToolRequest("manage_work_hub_meeting", { ...input, payload: { invited } }, true, session)).toHaveProperty("error");
    expect(resolveExecutableWorkHubToolRequest("manage_work_hub_meeting", { ...input, payload: { expectedVersion: 3, invited, consentAccepted: true } }, true, session)).toHaveProperty("error");
  });

  it("keeps the legacy server toolbox available while typed tools replace it in page packs", () => {
    const read = ASK_V_TOOL_REGISTRY.find((tool) => tool.name === "query_work_hub");
    const write = ASK_V_TOOL_REGISTRY.find((tool) => tool.name === "propose_work_hub_action");
    expect(read?.roles).toEqual(expect.arrayContaining(["admin", "partner", "vendor", "field_employee"]));
    expect(write).toMatchObject({ mutating: true, confirmation: "required", auditTarget: "work_hub" });
    expect(write?.inputSchema).toMatchObject({ properties: { operationId: { format: "uuid" } } });
    expect(namesFor("/work-hub/chat")).not.toContain("propose_work_hub_action");
  });

  it("routes every Work Hub page to a compact typed family", () => {
    expect(workHubToolFamilyForPath("/work-hub/activity")).toBe("command");
    expect(workHubToolFamilyForPath("/work-hub/chat")).toBe("collaboration");
    expect(workHubToolFamilyForPath("/work-hub/channels")).toBe("collaboration");
    expect(workHubToolFamilyForPath("/work-hub/calendar")).toBe("scheduling");
    expect(workHubToolFamilyForPath("/work-hub/calls")).toBe("calls");
    expect(workHubToolFamilyForPath("/work-hub/files")).toBe("files");
    expect(workHubToolFamilyForPath("/work-hub/tasks")).toBe("tasks");
    expect(workHubToolFamilyForPath("/work-hub/meetings")).toBe("meetings");
    expect(workHubToolFamilyForPath("/work-hub/billing")).toBe("finance");
    expect(workHubToolFamilyForPath("/work-hub/administration")).toBe("administration");

    expect(namesFor("/work-hub/activity")).toEqual(expect.arrayContaining([
      "get_work_hub_briefing", "search_work_hub", "get_work_hub_activity",
    ]));
    expect(namesFor("/work-hub/chat")).toEqual(expect.arrayContaining([
      "find_work_hub_people", "list_work_hub_messages", "send_work_hub_message",
    ]));
    expect(namesFor("/work-hub/calls")).toEqual(expect.arrayContaining([
      "get_work_hub_calls", "set_work_hub_call_availability", "list_work_hub_voicemail",
    ]));
    expect(namesFor("/work-hub/meetings")).toEqual(expect.arrayContaining([
      "manage_work_hub_meeting", "get_work_hub_meeting_catchup", "ask_work_hub_meeting",
      "moderate_work_hub_meeting",
    ]));
  });

  it("lets Ask V prepare a scheduled shift directly from Gate and Calendar", () => {
    for (const path of ["/gate", "/gate/map?siteId=411", "/gate-map", "/work-hub/calendar"]) {
      expect(namesFor(path)).toEqual(expect.arrayContaining(["manage_work_hub_shift", "find_work_hub_people"]));
    }
  });

  it("gives the Calendar page its complete, focused operational tool pack", () => {
    const names = namesFor("/work-hub/calendar");
    expect(names).toEqual(expect.arrayContaining([
      "get_work_hub_calendar",
      "get_work_hub_agenda",
      "get_work_hub_calendar_item",
      "find_work_hub_meeting_times",
      "find_work_hub_people",
      "list_work_hub_crews",
      "get_work_hub_crew_members",
      "manage_work_hub_calendar_item",
      "get_work_hub_subcontractor_hours",
      "manage_work_hub_subcontractor_hours",
    ]));
  });

  it("gives a company administrator every organization toolbox family without widening ordinary membership", () => {
    const companyAdmin = new Set(namesFor("/work-hub/administration", "vendor", "admin"));
    expect(companyAdmin).toEqual(expect.objectContaining({ size: expect.any(Number) }));
    expect(companyAdmin.has("manage_work_hub_export")).toBe(true);
    expect(companyAdmin.has("manage_work_hub_import")).toBe(true);
    expect(companyAdmin.has("manage_work_hub_retention")).toBe(true);
    expect(companyAdmin.has("manage_work_hub_legal_hold")).toBe(true);

    const member = namesFor("/work-hub/administration", "vendor", "member");
    expect(member).not.toContain("manage_work_hub_export");
    expect(member).not.toContain("manage_work_hub_retention");
    expect(member).not.toContain("manage_work_hub_legal_hold");
    expect(namesFor("/work-hub/channels", "vendor", "member"))
      .not.toContain("manage_work_hub_channel");
    expect(namesFor("/work-hub/channels", "vendor", "admin"))
      .toContain("manage_work_hub_channel");
    expect(namesFor("/work-hub/administration", "admin", null)).not.toContain(
      "manage_work_hub_legal_hold",
    );
  });

  it("discovers the complete role-safe toolbox through focused selections on the dedicated Ask V page", () => {
    expect(namesFor("/work-hub/askv", "vendor", "admin")).toContain("select_tool_pack");
    expect(namesFor("/work-hub/askv", "vendor", "admin").length).toBeLessThan(40);
    const catalogue = (membershipRole: string) => [...new Set(VOICE_WORKFLOWS.flatMap(workflow => toolsForRealtime({ role: "vendor", membershipRole, workflow }).map(tool => tool.name)))];
    const companyAdmin = catalogue("admin");
    expect(companyAdmin).toEqual(expect.arrayContaining([
      "send_work_hub_message",
      "manage_work_hub_task",
      "manage_work_hub_scheduling",
      "start_work_hub_call",
      "ask_work_hub_meeting",
      "prepare_work_hub_file_upload",
      "manage_work_hub_finance",
      "manage_work_hub_export",
      "manage_work_hub_legal_hold",
    ]));
    const member = catalogue("member");
    expect(member).toContain("send_work_hub_message");
    expect(member).not.toContain("manage_work_hub_export");
  });

  it("marks every typed Work Hub mutation for confirmation and auditing", () => {
    const typed = ASK_V_TOOL_REGISTRY.filter((tool) =>
      tool.name.endsWith("_work_hub") ||
      tool.name.includes("_work_hub_"),
    ).filter((tool) => !["query_work_hub", "propose_work_hub_action"].includes(tool.name));
    expect(typed.length).toBeGreaterThanOrEqual(35);
    for (const tool of typed) {
      expect(tool.auditTarget, tool.name).toMatch(/^(work_hub|file|station|channel|task|occurrence|export|profile)$/);
      if (tool.mutating) expect(tool.confirmation, tool.name).toBe("required");
    }
  });
});
