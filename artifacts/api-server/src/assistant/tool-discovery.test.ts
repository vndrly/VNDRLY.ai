import {expect,it} from "vitest";
import {discoverPermittedTools} from "./tool-discovery";
import {toolsForRealtime} from "./tool-packs";
it("finds relevant tools across unrelated domains from their actual definitions",()=>{
 for(const [query,name] of [["historical recorded hours grouped by week","query_my_work_history"],["stock quote trading symbol","get_stock_quote"],["list files documents folders","list_work_hub_documents"]]) {
   const rows=discoverPermittedTools({role:"vendor",membershipRole:"admin",path:"/site-security"},query,15);
   if(name==="list_work_hub_documents")expect(rows.some(row=>/file|document/.test(row.tool.name))).toBe(true);
   else expect(rows.map(row=>row.tool.name),query).toContain(name);
 }
});
it("preserves role and read-only screen restrictions",()=>{
 const args={role:"field_employee",path:"/gate/shift-notes"};
 for(const row of discoverPermittedTools(args,"billing employee invoice shift update",40)) {
   expect(row.tool.mutating).toBe(false);
   expect(row.workflows.some(workflow=>toolsForRealtime({...args,workflow:workflow as any}).some(tool=>tool.name===row.tool.name))).toBe(true);
 }
});
