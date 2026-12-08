import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ticket:{vendor_id:7,site_location_id:41,status:"in_progress",closed_at:null,is_gate:true,managed_crew:[] as any[]},eligible:true,queries:[] as {sql:string;values:any[]}[],saved:[] as any[],released:false}));
vi.mock("@workspace/db",()=>({pool:{connect:async()=>({
  query:async(sql:string,values:any[]=[])=>{
    state.queries.push({sql,values});
    if(sql.includes("FOR UPDATE OF t"))return {rows:[structuredClone(state.ticket)]};
    if(sql.includes("FOR SHARE OF"))return {rows:state.eligible?[{display_name:"Approved subcontractor"}]:[]};
    if(sql.startsWith("UPDATE tickets"))state.saved=JSON.parse(values[1]);
    return {rows:[]};
  },release:()=>{state.released=true;},
})}}));
import {changeManagedCrew,directGateCrewIneligible,readManagedTicketAttendance} from "./ticket-managed-crew";
const input={ticketId:83,vendorId:7,actorUserId:5,managedUserId:200,action:"add" as const};
beforeEach(()=>{state.ticket={vendor_id:7,site_location_id:41,status:"in_progress",closed_at:null,is_gate:true,managed_crew:[]};state.eligible=true;state.queries=[];state.saved=[];state.released=false;});
describe("managed ticket crew",()=>{
  it("locks ticket and grants, saves user identity and returns a collision-safe key",async()=>{
    const row=await changeManagedCrew(input);
    expect(row).toMatchObject({managedUserId:200,employeeId:-200,rosterKey:"managed:200",employeeName:"Approved subcontractor"});
    expect(state.saved[0]).toMatchObject({managedUserId:200,addedByUserId:5,removedAt:null});
    const grant=state.queries.find(q=>q.sql.includes("FOR SHARE OF"))!;
    expect(grant.values).toEqual([200,7,41]);
    for(const guard of ["s.status='active'","sponsor.status='active'","g.status='active'","g.site_id=$3","u.suspended_at IS NULL"])expect(grant.sql).toContain(guard);
    expect(state.queries.at(-1)?.sql).toBe("COMMIT");
    expect(state.released).toBe(true);
  });
  it.each(["revoked","wrongVendor","closed","nonGate"])("rejects %s without saving",async(reason)=>{
    if(reason==="revoked")state.eligible=false;
    if(reason==="wrongVendor")state.ticket.vendor_id=8;
    if(reason==="closed")state.ticket.closed_at="2026-01-01" as any;
    if(reason==="nonGate")state.ticket.is_gate=false;
    await expect(changeManagedCrew(input)).rejects.toHaveProperty("status");
    expect(state.saved).toEqual([]);expect(state.queries.at(-1)?.sql).toBe("ROLLBACK");
  });
  it("preserves history on removal even when eligibility has been revoked",async()=>{
    state.ticket.managed_crew=[{id:"old",managedUserId:200,employeeName:"Worker",addedAt:"2026-01-01",addedByUserId:2,removedAt:null,removedByUserId:null}];
    state.eligible=false;
    await changeManagedCrew({...input,action:"remove"});
    expect(state.saved[0]).toMatchObject({id:"old",addedByUserId:2,removedByUserId:5,removedAt:expect.any(String)});
    expect(state.queries.some(q=>q.sql.includes("FOR SHARE OF"))).toBe(false);
  });
  it("rejects duplicate roster membership and retains earlier removal history on re-add",async()=>{
    state.ticket.managed_crew=[{managedUserId:200,removedAt:null}];
    await expect(changeManagedCrew(input)).rejects.toMatchObject({code:"crew.already_on_roster"});
    state.ticket.managed_crew[0].removedAt="2026-01-02";
    await changeManagedCrew(input);
    expect(state.saved).toHaveLength(2);expect(state.saved[0].removedAt).toBe("2026-01-02");
  });
  it("only projects attendance explicitly linked by ticket, vendor and site",async()=>{
    const query=vi.fn(async(_sql:string,_values:unknown[])=>({rows:[]}));
    await readManagedTicketAttendance(83,{query} as any);
    expect(query.mock.calls[0][0]).toContain("s.ticket_number=t.id::text");
    expect(query.mock.calls[0][0]).toContain("s.site_location_id=t.site_location_id");
    expect(query.mock.calls[0][0]).toContain("s.owner_org_id=t.vendor_id");
    expect(query.mock.calls[0][0]).not.toMatch(/INSERT|UPDATE/);
  });
  it("rechecks direct gate crew site approval without narrowing ordinary field crews",async()=>{
    const query=vi.fn(async(_sql:string,_values:unknown[])=>({rows:[{ineligible:true}]}));
    expect(await directGateCrewIneligible(83,200,{query} as any)).toBe(true);
    expect(query.mock.calls[0][1]).toEqual([83,200]);
    expect(query.mock.calls[0][0]).toContain("a.site_location_id=t.site_location_id");
    expect(query.mock.calls[0][0]).toContain("r.is_active=true");
    query.mockResolvedValue({rows:[]});
    expect(await directGateCrewIneligible(83,200,{query} as any)).toBe(false);
  });
});
