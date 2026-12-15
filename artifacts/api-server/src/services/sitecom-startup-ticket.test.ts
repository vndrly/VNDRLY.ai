import {beforeEach,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({create:vi.fn(),query:vi.fn(),scope:vi.fn()}));
vi.mock("./gate-links",()=>({gateTrafficScope:m.scope}));
vi.mock("../lib/create-ticket",()=>({createTicketWithHistory:m.create}));
vi.mock("drizzle-orm/node-postgres",()=>({drizzle:(c:unknown)=>c}));
import {ensureSiteComStartupTicket,canMobilizeSiteCom} from "./sitecom-startup-ticket";
const actor={userId:7,vendorId:3,role:"vendor",sv:1,activeMembershipId:5};
let tickets:any[],restricted:boolean;
beforeEach(()=>{m.scope.mockImplementation(async(_c:any,_s:any,siteId:number,stationId:string)=>({siteIds:[siteId],stationIds:[stationId],groupId:null}));tickets=[];restricted=false;vi.clearAllMocks();m.create.mockImplementation(async(_c:any,v:any)=>{const t={id:tickets.length+100,work_type_id:v.workTypeId,closed:false,...v};tickets.push(t);return t;});m.query.mockImplementation(async(sql:string)=>{
 if(sql.startsWith("SELECT r.status"))return {rows:[{status:restricted?"revoked":"pending"}]};
 if(sql.startsWith("SELECT id,work_type_id FROM tickets"))return {rows:tickets.filter(t=>!t.closed).slice(-1)};
 if(sql.startsWith("SELECT DISTINCT a.work_type_id"))return {rows:[]};
 if(sql.startsWith("SELECT id FROM work_types"))return {rows:[{id:20}]};
 return {rows:[]};
});});
it("creates one number without approved terms, reuses it across watches, and opens the next after closure",async()=>{
 const client={query:m.query} as any;
 const first=await ensureSiteComStartupTicket(client,actor,"gate",9);
 expect(first.ticketId).toBe(100);expect(await ensureSiteComStartupTicket(client,actor,"gate",9)).toEqual(first);
 expect(m.create).toHaveBeenCalledOnce();expect(m.create.mock.calls[0][1]).toMatchObject({status:"initiated",engagementTicketKey:"sitecom-post:gate"});
 expect(m.create.mock.calls[0][1]).not.toHaveProperty("checkInTime");
 expect(m.query.mock.calls.some(([sql])=>sql.includes("INSERT INTO partner_vendor_work_type_approvals"))).toBe(false);
 tickets[0].closed=true;expect((await ensureSiteComStartupTicket(client,actor,"gate",9)).ticketId).toBe(101);
 expect(m.create).toHaveBeenCalledTimes(2);
});
it("retains revoked-partner and administrator boundaries",async()=>{
 restricted=true;await expect(ensureSiteComStartupTicket({query:m.query} as any,actor,"gate",9)).rejects.toThrow("revoked");
 expect(m.create).not.toHaveBeenCalled();
 expect(await canMobilizeSiteCom({query:m.query} as any,{...actor,role:"field_employee"},9)).toBe(false);
});
it("allows an actual vendor administrator at a connected site while paperwork is pending",async()=>{
 const query=vi.fn(async(_sql:string,_args:unknown[])=>({rows:[{one:1}],rowCount:1}));
 expect(await canMobilizeSiteCom({query} as any,actor,9)).toBe(true);
 expect(query).toHaveBeenCalledWith(expect.stringContaining("r.status NOT IN ('revoked','restricted')"),[7,3,9,1,5]);
 expect(query.mock.calls[0][0]).toContain("m.role='admin'");
});

it("joins an explicitly linked gate ticket but keeps independent posts separate",async()=>{
 const client={query:m.query} as any;
 m.query.mockImplementation(async(sql:string,args:any[])=>{
  if(sql.startsWith("SELECT id,work_type_id FROM tickets")) return {rows:tickets.filter(t=>!t.closed && args[2].includes(t.engagementTicketKey)).slice(0,1)};
  if(sql.startsWith("SELECT id FROM work_types"))return {rows:[{id:20}]};
  return {rows:[]};
 });
 const original=await ensureSiteComStartupTicket(client,actor,"gate-a",9);
 m.scope.mockResolvedValue({siteIds:[9],stationIds:["gate-a","gate-b"],groupId:null});
 expect((await ensureSiteComStartupTicket(client,actor,"gate-b",9)).ticketId).toBe(original.ticketId);
 expect(m.create).toHaveBeenCalledOnce();
 m.scope.mockResolvedValue({siteIds:[9],stationIds:["independent"],groupId:null});
 expect((await ensureSiteComStartupTicket(client,actor,"independent",9)).ticketId).not.toBe(original.ticketId);
 expect(m.create).toHaveBeenCalledTimes(2);
});
