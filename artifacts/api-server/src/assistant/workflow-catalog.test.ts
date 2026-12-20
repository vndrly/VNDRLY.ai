import {expect,it} from "vitest";
import {toolsForRole} from "./tool-registry";
import {INTERNAL_WORKFLOW_TOOLS,workflowCatalogForSession} from "./workflow-catalog";
it.each(["admin","partner","vendor","field_employee"])("includes every permitted business operation for %s without a sample limit",role=>{
 const rows=workflowCatalogForSession({role,membershipRole:"admin"});
 expect(new Set(rows.map(row=>row.toolName))).toEqual(new Set(toolsForRole(role).filter(tool=>!INTERNAL_WORKFLOW_TOOLS.has(tool.name)).map(tool=>tool.name)));
 expect(new Set(rows.map(row=>row.id)).size).toBe(rows.length);
 expect([...new Set(rows.filter(row=>!row.packs.length).map(row=>row.toolName))]).toEqual([]);
});
it("retains company admin restrictions and rejects unknown roles",()=>{
 const ordinary=workflowCatalogForSession({role:"vendor",membershipRole:"member"});
 const forbidden=toolsForRole("vendor").filter(tool=>tool.companyAdminOnly).map(tool=>tool.name);
 expect(ordinary.every(row=>!forbidden.includes(row.toolName))).toBe(true);
 expect(workflowCatalogForSession({role:"unknown"})).toEqual([]);
});
it("covers the product families and preserves actual write/confirmation contracts",()=>{
 const rows=workflowCatalogForSession({role:"admin",membershipRole:"admin"});
 expect(rows.length).toBeGreaterThan(100);
 expect(new Set(rows.map(row=>row.category))).toEqual(new Set(["Work Hub","SiteCom","VNDRLY/U","Equipment & Tracking","Admin","Fleet","Field"]));
 for(const row of rows){const original=toolsForRole("admin").find(tool=>tool.name===row.toolName)!;expect(row.confirmation).toBe(original.confirmation==="required");expect(row.mutating).toBe(original.mutating);}
});

it("lists a field ticket workflow under Field without creating a second registry row",()=>{
 const rows=workflowCatalogForSession({role:"vendor",membershipRole:"admin"});
 const tickets=rows.filter(row=>row.toolName==="query_tickets");
 expect(tickets).toHaveLength(1);
 expect(tickets[0]).toMatchObject({category:"Field",categories:["Field"]});
 expect(rows.filter(row=>row.categories.includes("Field")).every(row=>!row.categories.includes("Work Hub"))).toBe(true);
 expect(rows.filter(row=>row.category==="Fleet"||row.category==="SiteCom").every(row=>!row.categories.includes("Field"))).toBe(true);
 const inventory=rows.find(row=>row.toolName==="query_fleet_inventory");
 expect(inventory?.categories).toEqual(["Fleet","Equipment & Tracking"]);
 expect(rows.filter(row=>row.id===inventory?.id)).toHaveLength(1);
 expect(new Set(rows.map(row=>row.id)).size).toBe(rows.length);
});
it("defines ordered current-product workflows before helper handoff",()=>{
 const rows=workflowCatalogForSession({role:"vendor",membershipRole:"admin"});
 const destinations:Record<string,string>={"Work Hub":"/work-hub","Field":"/work-hub","SiteCom":"/site-security","VNDRLY/U":"/vndrly-u","Equipment & Tracking":"/equipment-tracking"};
 for(const row of rows.filter(row=>Object.hasOwn(destinations,row.category))){expect(row.destination).toBe(destinations[row.category]);expect(row.steps).toHaveLength(4);expect(row.steps?.[2]).toContain(row.toolName.replaceAll("_"," ").replace(/\bwork hub\b/g,"Work Hub"));if(row.mutating)expect(row.steps?.[2]).toContain("explicit confirmation");}
 for(const name of ["operate_equipment","assign_catalog_training","list_work_hub_tasks","confirm_visitor_check_in"])expect(rows.some(row=>row.toolName===name&&row.steps?.length===4),name).toBe(true);
});

it("advertises only executable course and exam actions",()=>{
 const rows=workflowCatalogForSession({role:"vendor",membershipRole:"admin"});
 expect(rows.filter(row=>row.toolName==="record_course_instruction").map(row=>row.action).sort()).toEqual(["start","visit","review","practice","answer"].sort());
 expect(rows.filter(row=>row.toolName==="record_certification_exam").map(row=>row.action).sort()).toEqual(["start","answer","submit"].sort());
});
