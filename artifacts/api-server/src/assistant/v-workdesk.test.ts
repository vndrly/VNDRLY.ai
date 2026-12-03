import { describe, expect, it } from "vitest";
import { Script } from "node:vm";
import { V_WORKDESK_HTML, V_WORKDESK_TOOL, V_WORKDESK_URI, WORKSPACE_HTML, workdeskRequest } from "./chatgpt-workspace";

describe("V work desk", () => {
  it("chooses only a granted starting source and rejects injected scope arguments", () => {
    expect(workdeskRequest({},new Set(["get_work_hub_briefing"]))).toMatchObject({view:"my_workday",sourceTool:"get_work_hub_briefing"});
    expect(workdeskRequest({},new Set(["query_gate_stations"]))).toMatchObject({view:"gate_board",sourceTool:"query_gate_stations"});
    expect(()=>workdeskRequest({},new Set())).toThrow("No authorized starting view");
    expect(()=>workdeskRequest({role:"admin"},new Set(["query_gate_stations"]))).toThrow("Unknown work desk argument");
    expect(()=>workdeskRequest({view:"gate_board",stationId:"foreign"},new Set(["query_gate_stations"]))).toThrow();
  });
  it("preserves the old compact view while publishing a separate interactive resource", () => {
    expect(V_WORKDESK_TOOL.name).toBe("v_open_workdesk");
    expect(V_WORKDESK_TOOL._meta.ui.resourceUri).toBe(V_WORKDESK_URI);
    expect(V_WORKDESK_TOOL.annotations.readOnlyHint).toBe(true);
    expect(WORKSPACE_HTML).not.toContain('class="v-workdesk"');
    expect(V_WORKDESK_HTML).toContain('class="v-workdesk"');
    expect(V_WORKDESK_HTML.match(/id="title"/g)).toHaveLength(1);
    expect(V_WORKDESK_HTML.match(/id="refresh"/g)).toHaveLength(1);
    expect(V_WORKDESK_HTML).not.toContain("<header hidden>");
    expect(V_WORKDESK_HTML).toContain("name:'v_open_workdesk'");
    expect(()=>new Script(V_WORKDESK_HTML.match(/<script>([\s\S]*)<\/script>/)![1])).not.toThrow();
  });
});
