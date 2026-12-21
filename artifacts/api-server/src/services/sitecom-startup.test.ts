import {describe,it,expect,vi,beforeEach} from "vitest";
const m=vi.hoisted(()=>({query:vi.fn(),ticket:vi.fn()}));
vi.mock("./gate-change-over",()=>({changeOverTransaction:(cb:any)=>cb({query:m.query}),ChangeOverError:class extends Error{constructor(public status:number,public code:string,message:string){super(message);}}}));
vi.mock("./sitecom-startup-ticket",()=>({ensureSiteComStartupTicket:m.ticket}));
import {createSiteComStartup, SiteComStartupSchema} from "./sitecom-startup";
const session={userId:7,vendorId:9,role:"vendor",sv:1,activeMembershipId:3} as const;
const input={operationId:"00000000-0000-4000-8000-000000000001",partnerId:2,name:"New Site",address:"Actual address",latitude:35,longitude:-97,gateName:"Main"};
beforeEach(()=>{vi.clearAllMocks();});
describe("SiteCom site startup",()=>{
 it("accepts actual GPS without inventing a postal address",()=>{const {address,...gps}=input;expect(SiteComStartupSchema.parse(gps).address).toBe("");expect(SiteComStartupSchema.parse({...gps,address:""}).address).toBe("");});
 it("refuses unauthorized company before business writes",async()=>{m.query.mockResolvedValue({rows:[],rowCount:0});await expect(createSiteComStartup(session,input)).rejects.toMatchObject({status:403});expect(m.query.mock.calls.some(([q])=>q.startsWith("INSERT"))).toBe(false);expect(m.ticket).not.toHaveBeenCalled();});
 it("creates site, gate and startup ticket under one transaction callback",async()=>{m.query.mockImplementation(async(q:string)=>q.startsWith("SELECT 1")?{rowCount:1,rows:[{}]}:q.startsWith("INSERT INTO site_locations")?{rows:[{id:42}]}:q.startsWith("INSERT INTO gate_stations")?{rows:[{id:"station",site_id:42}]}:{rows:[],rowCount:1});m.ticket.mockResolvedValue({ticketId:88});await expect(createSiteComStartup(session,input)).resolves.toMatchObject({siteId:42,stationId:"station",ticketId:88});expect(m.ticket).toHaveBeenCalledWith(expect.anything(),session,"station",42);expect(m.query.mock.calls.some(([q])=>q.includes("INSERT INTO work_hub_client_operations"))).toBe(true);});
 it("rejects changed operation receipt without creating another site",async()=>{m.query.mockImplementation(async(q:string)=>q.startsWith("SELECT 1")?{rowCount:1,rows:[{}]}:q.startsWith("SELECT result_json")?{rows:[{result_json:{binding:"different"}}]}:{rows:[]});await expect(createSiteComStartup(session,input)).rejects.toMatchObject({status:409});expect(m.query.mock.calls.some(([q])=>q.startsWith("INSERT"))).toBe(false);});
 it("refuses model-invented invalid coordinates before persistence",async()=>{await expect(createSiteComStartup(session,{...input,latitude:100})).rejects.toThrow();expect(m.query).not.toHaveBeenCalled();});
});
