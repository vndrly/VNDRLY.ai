import { expect, it } from "vitest";
import { resolveExecutableWorkHubToolRequest } from "./work-hub-tool-runtime";
import { WORKFORCE_CAPABILITY_TOOLS } from "./capabilities/workforce";
it("preserves explicit offset window and pagination from Ask V to canonical coverage", () => {
 const input = { startsAt: "2026-11-01T00:00:00-05:00", endsAt: "2026-11-08T00:00:00-06:00", limit: 100, cursor: "signed-page" };
 const result = resolveExecutableWorkHubToolRequest("query_workforce_coverage", input, false) as {path:string};
 const url = new URL(result.path, "http://test");
 for(const [key,value] of Object.entries(input)) expect(url.searchParams.get(key)).toBe(String(value));
 const tool = WORKFORCE_CAPABILITY_TOOLS.find(t=>t.name === "query_workforce_coverage")!;
 expect(tool.input_schema.properties).toHaveProperty("startsAt");
 expect(tool.description).toContain("hasMore");
});

import { PLAN_EXECUTION_BUSINESS_READ_CANDIDATES } from "./plan-execution-read-policy";
it("preserves workforce plan window and cursor and bounds each projection page", () => {
 const policy=PLAN_EXECUTION_BUSINESS_READ_CANDIDATES.query_workforce_coverage;
 const input={startsAt:"2026-11-01T00:00:00-05:00",endsAt:"2026-11-08T00:00:00-06:00",cursor:"opaque",limit:20};
 expect(policy.parse(input)).toEqual(input);
 expect(policy.safeParse({...input,limit:21}).success).toBe(false);
 expect(policy.safeParse({startsAt:input.startsAt}).success).toBe(false);
});
