import { expect, it, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { ticketsTable, workHubTaskEventsTable, workHubTasksTable, vendorWorkTypesTable, workTypesTable } from "@workspace/db";
import { attachTaskTicketPlan, recordTaskWorkContribution, readTicketTaskAttributions, readTaskTicketCatalog } from "./task-ticket-attribution";
import { taskTicketPlanPayload, taskWorkContributionPayload } from "./task-ticket-payload";
vi.mock("../lib/field-ticket-access", () => ({ canReadTicket: async () => true }));
vi.mock("./task-assignment", () => ({ canManageTaskAssignments: (session: any) => session.membershipRole === "admin" }));
const task = { id:"11111111-1111-4111-8111-111111111111", ownerOrgType:"vendor",ownerOrgId:4,assigneeUserId:7,createdById:7,version:3 } as any;
const session = { userId:7,vendorId:4,role:"vendor" } as any;
const owner = { type:"vendor",id:4 } as const;
const entry = {serviceId:8,workedOn:"2026-12-14",minutesWorked:90,quantity:2,notes:"Completed two welds"};
function fixture({foreign=false,status="in_progress",catalog=[{id:8,code:"W-01",name:"Weld",description:"Pipe weld"}]}={}) {
  const insert = vi.fn(), update = vi.fn();
  const catalogWhere=vi.fn(), reads:unknown[]=[];
  const link = {detail:{ticketId:42,minutesWorked:0,services:[{id:8,name:"Weld"}]}};
  const db = { select: () => ({from:(table:any) => {
    reads.push(table);
    const rows = table === ticketsTable ? [{id:42,vendorId:foreign?5:4,partnerId:9,partnerName:"Partner",siteName:"Site",status,revision:0}] : table === workHubTasksTable ? [task] : table === workHubTaskEventsTable ? [link] : table === vendorWorkTypesTable ? [{id:8}] : table === workTypesTable ? catalog : [];
    // The duplicate-link read selects IDs, while the contribution read selects details.
    const query:any = {innerJoin:()=>query,where:(scope:unknown)=>{if(table===workTypesTable)catalogWhere(scope);return query;},limit:()=>query,for:()=>query,orderBy:()=>query,then:(resolve:any,reject:any)=>Promise.resolve(rows).then(resolve,reject)};
    return query;
  }}), insert:()=>({values:insert}), update:()=>({set:(value:any)=>{update(value);return {where:vi.fn()};}}) } as any;
  return {db,insert,update,catalogWhere,reads};
}
it("offers H2S from the ticket partner catalog without requiring a vendor offering",async()=>{
  const h2s={id:275,code:"H2S",name:"H2S Monitoring & Safety Trailer",description:"H2S monitoring"};
  const f=fixture({catalog:[h2s]});
  const result=await readTaskTicketCatalog(f.db,session,owner,42);
  expect(result.services).toEqual([h2s]);
  expect(f.reads).not.toContain(vendorWorkTypesTable);
  const scope=new PgDialect().sqlToQuery(f.catalogWhere.mock.calls[0][0]);
  expect(scope.params).toEqual([9]);
  expect(scope.sql).toContain('"partner_id"');
  expect(f.insert).not.toHaveBeenCalled();
});
it("validates multiple services and dated contributions without requiring multiple workers or visits",()=>{
  expect(taskTicketPlanPayload.parse({ticketId:42,serviceIds:[8,9]}).serviceIds).toEqual([8,9]);
  for(const serviceIds of [[],[8,8]]) expect(taskTicketPlanPayload.safeParse({ticketId:42,serviceIds}).success).toBe(false);
  for(const extra of [{minutesWorked:-1},{minutesWorked:1.5},{workedOn:"2026-02-30"},{notes:""},{quantity:0}]) expect(taskWorkContributionPayload.safeParse({...entry,...extra}).success).toBe(false);
});
it("records the actual caller and dated work while leaving ticket status and billable lines untouched",async()=>{
  const f=fixture();
  await expect(recordTaskWorkContribution(f.db,session,task.id,owner,3,entry)).resolves.toMatchObject({ticketId:42,...entry});
  expect(f.insert).toHaveBeenCalledExactlyOnceWith({taskId:task.id,actorUserId:7,eventType:"ticket.work-recorded",detail:{ticketId:42,...entry}});
  expect(f.update).toHaveBeenCalledExactlyOnceWith({version:4,updatedAt:expect.any(Date)});
});
it("rejects a different service, another company's ticket, stale versions and submitted tickets before writing",async()=>{
  for(const [options,version,payload] of [[{},3,{...entry,serviceId:99}],[{foreign:true},3,entry],[{},2,entry],[{status:"submitted"},3,entry]] as const){
    const f=fixture(options);await expect(recordTaskWorkContribution(f.db,session,task.id,owner,version,payload)).rejects.toThrow();expect(f.insert).not.toHaveBeenCalled();expect(f.update).not.toHaveBeenCalled();
  }
});
it("rejects a field worker contributing to another worker's task",async()=>{
  const f=fixture();await expect(recordTaskWorkContribution(f.db,{...session,userId:10},task.id,owner,3,entry)).rejects.toThrow();expect(f.insert).not.toHaveBeenCalled();
});

it("rolls up three workers over multiple days while retaining each contribution's author and service", async()=>{
  const tasks=[7,8,9].map(id=>({id:`task-${id}`,title:`Work ${id}`,description:null,ownerOrgType:"vendor",ownerOrgId:4,version:1,assigneeUserId:id,createdById:7,detail:{ticketId:42,minutesWorked:0,services:[{id:8,code:"W-01",name:"Weld",description:"Pipe weld"}]}}));
  const work=[7,8,9].map((id,index)=>({taskId:`task-${id}`,actorUserId:id,actorName:`Worker ${id}`,createdAt:new Date(),detail:{...entry,workedOn:`2026-12-${12+index}`,minutesWorked:60*(index+1)}}));
  const database={select:(fields:any)=>({from:()=>{const rows=fields.taskId?work:tasks;const query:any={innerJoin:()=>query,where:()=>query,orderBy:()=>query,then:(resolve:any,reject:any)=>Promise.resolve(rows).then(resolve,reject)};return query;}})} as any;
  const result=await readTicketTaskAttributions(database,session,42);
  expect(result.reduce((sum,row)=>sum+row.minutesWorked,0)).toBe(360);
  expect(result.flatMap(row=>"contributions" in row ? row.contributions : []).map((row:any)=>[row.actorUserId,row.workedOn])).toEqual([[7,"2026-12-12"],[8,"2026-12-13"],[9,"2026-12-14"]]);
});
