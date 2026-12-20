import { STAFF_PROFILE_FIELDS } from "../../../api-server/src/assistant/staff-profile-tools";
import { ListFieldEmployeesResponse } from "../../../../lib/api-zod/src/generated/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StaffProfileDialog from "./staff-profile-dialog";
const state = vi.hoisted(() => ({ invalidate: vi.fn(), toast: vi.fn(), actor: {userId:101,role:"vendor",vendorId:7,activeMembershipId:501,vendorRole:"office",iat:1,availableMemberships:[]} as any, catalog: { version: 0, entries: [], canEdit: true } as any }));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:state.actor,isLoading:false})}));
vi.mock("@/lib/staff-role-catalog", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/staff-role-catalog")>(), loadStaffRoleCatalog: async () => state.catalog }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: state.invalidate }) }));
vi.mock("@workspace/api-client-react", () => ({ useGetVendor: () => ({ data: { name: "Synthetic Company", logoSquareUrl: "/logo.png" } }), getGetVendorQueryKey: (id: number) => ["vendor", id] }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock("@/hooks/use-unsaved-changes", () => ({ useUnsavedChanges: () => {} }));
vi.mock("@/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? children : null }));
vi.mock("./vendor-edit-flyout", () => ({ VendorEditFlyout: ({ children, title }: any) => <section aria-label={title}>{children}</section> }));
vi.mock("./photo-upload-field", () => ({ PhotoUploadField: () => null }));
vi.mock("./certifications-section", () => ({ default: ({employeeId}: {employeeId:number}) => <section aria-label="Certifications & Training">Employee {employeeId}</section> }));
vi.mock("./employee-portal-login-fields", () => ({ default: ({ employeeId }: any) => <div>Portal login for {employeeId}</div> }));
vi.mock("./staff-enrollment-control", () => ({ default: () => null }));
const person = { id: 21, vendorId: 7, firstName: "Connie", lastName: "Marsh", email: "connie@example.invalid", vendorRole: "gatekeeper", roles: ["Visitor Notifications"], pecCertification: true };
const access = { eligibleSites: [{ id: 3, name: "Main Gate" }], people: [{ vendorPeopleId: 21, isAdmin: false, operationalRoles: ["gatekeeper", "office"], siteLocationIds: [3] }] };
const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
beforeEach(() => { vi.stubGlobal("ResizeObserver",class {observe(){} unobserve(){} disconnect(){}}); cleanup(); vi.clearAllMocks(); state.catalog = { version: 0, entries: [], canEdit: true }; vi.stubGlobal("confirm", () => true); });

import { useState } from "react";
import { readAskVWebControls, subscribeAskVPageContext } from "@/lib/askv-page-context";
import { act } from "@testing-library/react";
import { applyAskVClientIntentVerified } from "@/lib/askv-client-intents";
const draft = (controlId:string,value:string) => applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId,value}});
const invoke = (value: string) => applyAskVClientIntentVerified({ name: "focus_control", arguments: { controlId: "staff-profile-save", value } });
const writes = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method !== "GET");
let saved: any, savedAccess: any, failAccess = false, mismatch = false, mismatchAccess = false, lostResponse = false, hideReceipt = false, commitCount = 0;
const receipts = new Map<string,any>();
const serverActor = () => ({role:state.actor.role,userId:state.actor.userId,vendorId:7,activeMembershipId:state.actor.activeMembershipId,sessionVersion:state.actor.iat,membershipRole:"admin"});
const snapshot = (id: number | null) => ({ok:true,profileId:id,vendorId:7,profile:id && saved ? {...saved,...(mismatch?{firstName:"Wrong"}:{})} : null,access:id && savedAccess ? {isAdmin:false,...savedAccess,...(mismatchAccess?{operationalRoles:[]}: {})} : null,actor:serverActor(),authorizedSiteIds:[3],fingerprint:JSON.stringify({id,saved,actor:serverActor()})});
function fixture() {
  sessionStorage.clear(); localStorage.clear(); receipts.clear(); commitCount=0;
  saved = null; savedAccess = null; failAccess = false; mismatch = false; mismatchAccess = false; lostResponse = false; hideReceipt = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: any) => {
    if (url.includes("staff-profile-actions")) {
      const query = new URL(url,"https://example.invalid").searchParams;
      if (init.method === "POST") {
        const body=JSON.parse(init.body); body.profile=STAFF_PROFILE_FIELDS.parse(body.profile); if(receipts.has(body.operationId)) return response({...receipts.get(body.operationId),replayed:true});
        if (body.expectedFingerprint !== snapshot(body.profileId).fingerprint) return {...response({error:"staff_profile.stale_review_read_again"},false),status:409};
        if(failAccess) return {...response({error:"Atomic access failure"},false),status:503};
        saved={...body.profile,id:body.profileId??30,vendorId:7,vendorRole:body.access.operationalRoles.includes("field_employee")?"field":body.access.operationalRoles.includes("gatekeeper")?"gatekeeper":"office"}; savedAccess=body.access; commitCount++;
        const result={ok:true,status:"committed",operationId:body.operationId,profileId:saved.id,current:snapshot(saved.id)};receipts.set(body.operationId,result);
        if(lostResponse) throw new Error("Response lost after commit"); return response(result);
      }
      if(query.has("operationId")){const id=query.get("operationId")!;return response(!hideReceipt&&receipts.has(id)?{ok:true,status:"committed",operationId:id,result:receipts.get(id),current:snapshot(saved.id)}:{ok:false,status:"not_recorded",operationId:id});}
      const id=query.get("profileId");return response(snapshot(id === "null"?null:Number(id)));
    }
    if (url.includes("people-access")) return response({eligibleSites: access.eligibleSites, people: savedAccess ? [{vendorPeopleId:30,isAdmin:false,...savedAccess}] : []});
    if (url.includes("vendor-contacts")) return response(saved && saved.vendorRole !== "field" ? [saved] : []);
    if (url.includes("field-employees")) return response([]);
    return response([]);
  }));
}
async function mount(defaultType: "Office Staff" | "Field Employee" = "Office Staff") {
  const onSaved = vi.fn(); const view = render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} defaultType={defaultType} defaultSiteId={3} onSaved={onSaved}/>);
  fireEvent.change(await screen.findByLabelText("First name"), {target:{value:"Synthetic"}});
  fireEvent.change(screen.getByLabelText("Last name"), {target:{value:"Person"}});
  fireEvent.change(screen.getByLabelText("Email"), {target:{value:"synthetic@example.invalid"}});
  return {...view,onSaved};
}
async function review() { let result: any; await act(async()=>{result=await invoke("review");}); expect(result.ok).toBe(true); return result.message.match(/confirm:[a-zA-Z0-9-]+/)![0]; }
async function run(value:string) { let result:any; await act(async()=>{result=await invoke(value);}); return result; }
describe("Ask V employee reviewed save",()=>{
  beforeEach(()=>{fixture();state.actor={userId:101,role:"vendor",vendorId:7,activeMembershipId:501,vendorRole:"office",iat:1,availableMemberships:[]};});
  it("reviews without writes and confirms exact canonical save plus readback",async()=>{
    const view=await mount(); const confirmation=await review(); expect(writes()).toHaveLength(0);
    expect((await run(confirmation)).ok).toBe(true); expect(view.onSaved).toHaveBeenCalledOnce();
    expect(writes().map(([,init])=>init!.method)).toEqual(["POST","PUT"]);
    expect(vi.mocked(fetch).mock.calls.some(([url])=>String(url).includes("staff-profile-actions?profileId=30"))).toBe(true);
    expect((await run(confirmation)).ok).toBe(false);
  });
  it("refuses changed fields and role, closed modal and switched company",async()=>{
    const view=await mount(); let token=await review(); fireEvent.change(screen.getByLabelText("First name"),{target:{value:"Changed"}});
    expect((await run(token)).ok).toBe(false); token=await review();
    fireEvent.change(screen.getByLabelText("Assigned role"),{target:{value:"Team Member"}}); expect((await run(token)).ok).toBe(false);
    token=await review(); view.rerender(<StaffProfileDialog open={false} onOpenChange={vi.fn()} vendorId={7}/>); expect((await run(token)).ok).toBe(false);
    view.rerender(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={8}/>); expect((await run(token)).ok).toBe(false); expect(writes()).toHaveLength(0);
  });
  it("rejects invalid input and expired review",async()=>{
    await mount(); const token=await review(); const now=Date.now(); vi.spyOn(Date,"now").mockReturnValue(now+121000);
    expect((await run(token)).ok).toBe(false); vi.restoreAllMocks(); fireEvent.change(screen.getByLabelText("Email"),{target:{value:"invalid"}});
    expect((await run("review")).ok).toBe(false); expect(writes()).toHaveLength(0);
  });
  it("retries rolled-back atomic access failure with the same operation",async()=>{
    const view=await mount(); failAccess=true; expect((await run(await review())).ok).toBe(false); expect(view.onSaved).not.toHaveBeenCalled();
    failAccess=false; expect((await run(await review())).ok).toBe(true);
    expect(writes().map(([,init])=>init!.method)).toEqual(["POST","POST","PUT"]);
    expect(JSON.parse(writes()[0][1]!.body as string)).toEqual(JSON.parse(writes()[1][1]!.body as string)); expect(commitCount).toBe(1);
  });
  it("never claims success on mismatched canonical readback",async()=>{
    const view=await mount(); mismatch=true; expect((await run(await review())).ok).toBe(false); expect(view.onSaved).not.toHaveBeenCalled(); expect(state.toast).not.toHaveBeenCalled();
  });
  it("cancels review and rejects duplicate confirmation while saving",async()=>{
    await mount(); const cancelled=await review(); expect((await run("cancel")).ok).toBe(true); expect((await run(cancelled)).ok).toBe(false); expect(writes()).toHaveLength(0);
    const token=await review(); const original=fetch; let release!:()=>void;
    const paused=new Promise<void>(resolve=>{release=resolve;});
    vi.stubGlobal("fetch",vi.fn(async(url:any,init:any)=>{if(init.method==="POST") await paused; return original(url,init);}));
    let pending!:ReturnType<typeof invoke>; act(()=>{pending=invoke(token);});
    expect((await run(token)).ok).toBe(false); expect((await run("review")).ok).toBe(false);
    let result:any; await act(async()=>{release(); result=await pending;}); expect(result.ok).toBe(true);
  });
  it("rejects company changes during an in-flight create before access writes",async()=>{
    const view=await mount(); const token=await review(); const original=fetch; let release!:()=>void;
    const paused=new Promise<void>(resolve=>{release=resolve;});
    vi.stubGlobal("fetch",vi.fn(async(url:any,init:any)=>{if(init.method==="POST") await paused; return original(url,init);}));
    let pending!:ReturnType<typeof invoke>; act(()=>{pending=invoke(token);});
    view.rerender(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={8}/>);
    let result:any; await act(async()=>{release();result=await pending;}); expect(result.ok).toBe(false); expect(view.onSaved).not.toHaveBeenCalled();
    expect(writes().some(([,init])=>init?.method==="PUT")).toBe(false);
  });
  it("verifies field employees through their canonical field directory",async()=>{
    const view=await mount("Field Employee"); expect((await run(await review())).ok).toBe(true); expect(saved.vendorRole).toBe("field"); expect(view.onSaved).toHaveBeenCalledOnce();
    const roster=ListFieldEmployeesResponse.parse([{...saved,phone:null,vendorName:null,isActive:true,pecCertification:false,pecExpirationDate:null,createdAt:"2026-12-05T00:00:00Z"}]); expect(roster[0]).not.toHaveProperty("roles");expect(saved.roles.length).toBeGreaterThan(0);
    expect(vi.mocked(fetch).mock.calls.some(([url])=>String(url).includes("field-employees"))).toBe(false);
  });
  it("rejects mismatched access readback",async()=>{
    const view=await mount(); mismatchAccess=true; expect((await run(await review())).ok).toBe(false); expect(view.onSaved).not.toHaveBeenCalled();
  });
  it("patches an existing profile only after review and confirms access readback",async()=>{
    saved={...person,id:30,jobTitle:"Gatekeeper",phone:null,photoUrl:null}; savedAccess={operationalRoles:["gatekeeper"],siteLocationIds:[]};
    const onSaved=vi.fn(); render(<StaffProfileDialog open vendorId={7} person={saved} onOpenChange={vi.fn()} onSaved={onSaved}/>);
    await screen.findByDisplayValue("Connie"); await waitFor(()=>expect((screen.getByRole("button",{name:"Save Changes"}) as HTMLButtonElement).disabled).toBe(false)); const token=await review(); expect(writes()).toHaveLength(0); expect((await run(token)).ok).toBe(true);
    expect(writes().map(([,init])=>init!.method)).toEqual(["POST","PUT"]); expect(onSaved).toHaveBeenCalledOnce();
  });
  it("operates registered role and real custom site checkbox drafts and invalidates review",async()=>{
    await mount(); const refreshed=vi.fn(); const dispose=subscribeAskVPageContext(refreshed); let token=await review();
    const site=readAskVWebControls().find(item=>item.control.id === "employee-site-3")!.control;
    expect(site.kind).toBe("toggle"); expect(site.options).toEqual(["on","off"]); expect(site.saves).toBeUndefined();
    await act(async()=>{expect((await draft("employee-site-3","off")).ok).toBe(true);}); expect(screen.getByRole("checkbox",{name:"Main Gate"}).getAttribute("aria-checked")).toBe("false"); expect((await run(token)).ok).toBe(false);
    token=await review(); await act(async()=>{expect((await draft("staff-assigned-role","Team Member")).ok).toBe(true);}); expect((await run(token)).ok).toBe(false);
    await act(async()=>{expect((await draft("employee-site-3","invalid")).ok).toBe(false);}); expect(writes()).toHaveLength(0); expect(refreshed).toHaveBeenCalled(); dispose();
  });
  it("operates additional roles, removal and visitor notification draft setters",async()=>{
    saved={...person,id:30,jobTitle:"Gatekeeper",phone:null,photoUrl:null}; savedAccess={operationalRoles:["gatekeeper"],siteLocationIds:[]};
    render(<StaffProfileDialog open vendorId={7} person={saved} onOpenChange={vi.fn()}/>); await screen.findByDisplayValue("Connie");
    await act(async()=>{expect((await draft("staff-add-role","Office Staff")).ok).toBe(true);});
    expect(screen.getByRole("button",{name:"Remove role Office Staff"})).toBeTruthy();
    const token=await review(); await act(async()=>{expect((await draft("staff-remove-role-0","activate")).ok).toBe(true);}); expect((await run(token)).ok).toBe(false);
    await act(async()=>{expect((await draft("staff-visitor-notifications","off")).ok).toBe(true);});
    expect(screen.getByRole("checkbox",{name:"Receive site visitor notifications"}).getAttribute("aria-checked")).toBe("false"); expect(writes()).toHaveLength(0);
  });
  it("closes a controlled modal through its canonical cancel and invalidates review",async()=>{
    function Controlled(){const [open,setOpen]=useState(true);return <StaffProfileDialog open={open} onOpenChange={setOpen} vendorId={7}/>;}
    render(<Controlled/>); fireEvent.change(await screen.findByLabelText("First name"),{target:{value:"Synthetic"}}); fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"Person"}}); fireEvent.change(screen.getByLabelText("Email"),{target:{value:"person@example.invalid"}});
    const token=await review(); await act(async()=>{expect((await draft("staff-profile-cancel","activate")).ok).toBe(true);}); expect(screen.queryByTestId("shared-staff-profile")).toBeNull(); expect((await run(token)).ok).toBe(false); expect(writes()).toHaveLength(0);
  });
  it("limits the Windows bridge to current registered employee controls",async()=>{
    await mount(); expect((await window.__vndrlyAskVStaffControl!("staff-first","Injected")).ok).toBe(false);
    let result:any; await act(async()=>{result=await window.__vndrlyAskVStaffControl!("staff-profile-save","review");}); expect(result.ok).toBe(true); expect(writes()).toHaveLength(0);
    expect((await window.__vndrlyAskVStaffControl!("staff-profile-save","activate")).ok).toBe(false);
  });
  it("invalidates a same-company review when the actor or membership changes",async()=>{
    const view=await mount(); let token=await review(); state.actor={...state.actor,userId:102}; view.rerender(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()}/>);
    expect((await run(token)).ok).toBe(false); expect(writes()).toHaveLength(0);
    fireEvent.change(await screen.findByLabelText("First name"),{target:{value:"Synthetic"}}); fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"Person"}});fireEvent.change(screen.getByLabelText("Email"),{target:{value:"synthetic@example.invalid"}});
    token=await review(); state.actor={...state.actor,activeMembershipId:502}; view.rerender(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()}/>); expect((await run(token)).ok).toBe(false); expect(writes()).toHaveLength(0);
  });
  it("does not write access or claim completion after an in-flight actor change",async()=>{
    const view=await mount(); const token=await review(); const original=fetch; let release!:()=>void;const paused=new Promise<void>(resolve=>{release=resolve;});
    vi.stubGlobal("fetch",vi.fn(async(url:any,init:any)=>{if(init.method==="POST") await paused; return original(url,init);}));
    let pending!:ReturnType<typeof invoke>;act(()=>{pending=invoke(token);});state.actor={...state.actor,userId:102,activeMembershipId:502};view.rerender(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()} onSaved={view.onSaved}/>);
    let result:any;await act(async()=>{release();result=await pending;});expect(result.ok).toBe(false);expect(view.onSaved).not.toHaveBeenCalled();expect(writes().some(([,init])=>init?.method==="PUT")).toBe(false);
  });
  it("recovers a committed create with a lost response without creating again",async()=>{
    const view=await mount(); lostResponse=true; hideReceipt=true;
    expect((await run(await review())).ok).toBe(false);expect(view.onSaved).not.toHaveBeenCalled();expect(commitCount).toBe(1);
    hideReceipt=false;lostResponse=false;expect((await run(await review())).ok).toBe(true);expect(commitCount).toBe(1);expect(writes().map(([,init])=>init!.method)).toEqual(["POST","PUT"]);expect(view.onSaved).toHaveBeenCalledOnce();
  });
  it("replays the exact original operation when a committed receipt is temporarily hidden",async()=>{
    const view=await mount();lostResponse=true;hideReceipt=true;expect((await run(await review())).ok).toBe(false);
    lostResponse=false;expect((await run(await review())).ok).toBe(false);expect(commitCount).toBe(1);expect(writes()).toHaveLength(2);expect(writes()[0][1]!.body).toBe(writes()[1][1]!.body);
    hideReceipt=false;expect((await run(await review())).ok).toBe(true);expect(view.onSaved).toHaveBeenCalledOnce();
  });
  it("retains unresolved operation across remount and refuses a different draft",async()=>{
    const view=await mount();lostResponse=true;hideReceipt=true;expect((await run(await review())).ok).toBe(false);view.unmount();
    const next=await mount();fireEvent.change(screen.getByLabelText("First name"),{target:{value:"Changed"}});expect((await run(await review())).ok).toBe(false);expect(writes()).toHaveLength(1);expect(next.onSaved).not.toHaveBeenCalled();
  });
  it("requires a new review when the canonical fingerprint becomes outdated",async()=>{
    const view=await mount();const token=await review();saved={id:99,vendorId:7,firstName:"Concurrent",roles:[]};
    expect((await run(token)).ok).toBe(false);expect(commitCount).toBe(0);expect(view.onSaved).not.toHaveBeenCalled();expect((await run(token)).ok).toBe(false);
    expect((await run(await review())).ok).toBe(true);expect(commitCount).toBe(1);
  });
  it("does not claim completion if membership changes after the atomic commit",async()=>{
    const view=await mount();const token=await review();const original=fetch;let release!:()=>void;const paused=new Promise<void>(resolve=>{release=resolve;});
    vi.stubGlobal("fetch",vi.fn(async(url:any,init:any)=>{if(String(url).includes("profileId=30"))await paused;return original(url,init);}));
    let pending!:ReturnType<typeof invoke>;act(()=>{pending=invoke(token);});await waitFor(()=>expect(commitCount).toBe(1));
    state.actor={...state.actor,activeMembershipId:502};view.rerender(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()} onSaved={view.onSaved}/>);
    let result:any;await act(async()=>{release();result=await pending;});expect(result.ok).toBe(false);expect(view.onSaved).not.toHaveBeenCalled();expect(state.toast).not.toHaveBeenCalled();
  });
  it("preserves the original operation on an operation-binding conflict",async()=>{
    await mount();const original=fetch;let reject=true;vi.stubGlobal("fetch",vi.fn(async(url:any,init:any)=>init.method==="POST"&&reject?{...response({error:"staff_profile.operation_binding_changed"},false),status:409}:original(url,init)));
    expect((await run(await review())).ok).toBe(false);reject=false;expect((await run(await review())).ok).toBe(true);expect(writes()[0][1]!.body).toBe(writes()[1][1]!.body);expect(commitCount).toBe(1);
  });
  it("restores the original uncertain draft after the modal remounts",async()=>{
    const view=await mount();lostResponse=true;hideReceipt=true;expect((await run(await review())).ok).toBe(false);view.unmount();hideReceipt=false;
    const onSaved=vi.fn();render(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()} onSaved={onSaved}/>);await screen.findByDisplayValue("Synthetic");expect((screen.getByLabelText("Email")as HTMLInputElement).value).toBe("synthetic@example.invalid");expect((await run(await review())).ok).toBe(true);expect(commitCount).toBe(1);expect(writes().map(([,init])=>init!.method)).toEqual(["POST","PUT"]);expect(onSaved).toHaveBeenCalledOnce();
  });
  it("supports a platform administrator targeting staff without an active vendor",async()=>{
    state.actor={...state.actor,role:"admin",vendorId:null,activeMembershipId:null};const view=await mount();expect((await run(await review())).ok).toBe(true);expect(view.onSaved).toHaveBeenCalledOnce();expect(saved.vendorId).toBe(7);
  });
  it("refuses a vendor actor targeting another company",async()=>{
    state.actor={...state.actor,vendorId:8};render(<StaffProfileDialog open vendorId={7} onOpenChange={vi.fn()}/>);await screen.findByRole("alert");expect((await run("review")).ok).toBe(false);expect(writes()).toHaveLength(0);
  });
  it("reviews and stores the same trimmed profile accepted by the real API schema",async()=>{
    const view=await mount();fireEvent.change(screen.getByLabelText("First name"),{target:{value:"  Synthetic  "}});fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"  Person  "}});
    let result:any;await act(async()=>{result=await invoke("review");});expect(result.ok).toBe(true);expect(result.message).toContain('"firstName":"Synthetic"');expect(result.message).toContain('"lastName":"Person"');
    expect((await run(result.message.match(/confirm:[a-zA-Z0-9-]+/)![0])).ok).toBe(true);
    const profile=JSON.parse(writes()[0][1]!.body as string).profile;expect(STAFF_PROFILE_FIELDS.parse(profile)).toEqual(profile);expect(saved.firstName).toBe("Synthetic");expect(saved.lastName).toBe("Person");expect(view.onSaved).toHaveBeenCalledWith(expect.objectContaining({firstName:"Synthetic",lastName:"Person"}));
  });
  it("normalizes every approved string field and responsibility before the real schema parses it",async()=>{
    saved={...person,id:30,vendorRole:"office",jobTitle:"Office Staff",firstName:"  Synthetic  ",lastName:"  Person  ",email:"  existing@example.invalid  ",phone:" (405) 555-0199 ",photoUrl:"  /synthetic.png  ",roles:["  Custom responsibility  "]};savedAccess={operationalRoles:["office"],siteLocationIds:[]};
    render(<StaffProfileDialog open vendorId={7} person={saved} onOpenChange={vi.fn()}/>);await screen.findByLabelText("First name");await waitFor(()=>expect((screen.getByRole("button",{name:"Save Changes"}) as HTMLButtonElement).disabled).toBe(false));let result:any;await act(async()=>{result=await invoke("review");});expect(result.ok).toBe(true);expect(result.message).toContain('"photoUrl":"/synthetic.png"');expect(result.message).toContain('"Custom responsibility"');
    expect((await run(result.message.match(/confirm:[a-zA-Z0-9-]+/)![0])).ok).toBe(true);const profile=JSON.parse(writes()[0][1]!.body as string).profile;
    for(const field of ["firstName","lastName","email","phone","jobTitle","photoUrl"])expect(profile[field]).toBe(profile[field]?.trim());for(const role of profile.roles)expect(role).toBe(role.trim());expect(STAFF_PROFILE_FIELDS.parse(profile)).toEqual(profile);expect(profile.phone).toBe("4055550199");
  });
  it("refuses whitespace-only names before review or writes",async()=>{
    await mount();fireEvent.change(screen.getByLabelText("First name"),{target:{value:"   "}});expect((await run("review")).ok).toBe(false);expect(writes()).toHaveLength(0);
  });
  it("retains a lost committed create across a fresh login without another UUID or POST",async()=>{
    const first=await mount();lostResponse=true;hideReceipt=true;expect((await run(await review())).ok).toBe(false);const originalBody=writes()[0][1]!.body;const uuid=vi.spyOn(crypto,"randomUUID");first.unmount();sessionStorage.clear();state.actor={...state.actor,iat:2};
    const next=await mount();const token=await review();uuid.mockClear();const start=vi.mocked(fetch).mock.calls.length;expect((await run(token)).ok).toBe(false);expect(String(vi.mocked(fetch).mock.calls[start][0])).toContain(`operationId=${JSON.parse(originalBody as string).operationId}`);expect(JSON.parse(localStorage.getItem("vndrly:staff-profile-pending:101:7")!).body.operationId).toBe(JSON.parse(originalBody as string).operationId);expect(writes()).toHaveLength(1);expect(writes()[0][1]!.body).toBe(originalBody);expect(uuid).not.toHaveBeenCalled();expect(commitCount).toBe(1);expect(next.onSaved).not.toHaveBeenCalled();uuid.mockRestore();
  });
  it("retains a lost committed create when a new tab has empty session storage",async()=>{
    const first=await mount();lostResponse=true;hideReceipt=true;expect((await run(await review())).ok).toBe(false);const original=JSON.parse(writes()[0][1]!.body as string);first.unmount();sessionStorage.clear();
    const next=await mount();hideReceipt=false;lostResponse=false;expect((await run(await review())).ok).toBe(true);expect(writes().map(([,init])=>init!.method)).toEqual(["POST","PUT"]);expect(commitCount).toBe(1);expect(next.onSaved).toHaveBeenCalledOnce();expect(original.operationId).toBeTruthy();
  });
  it("refuses initial permission denial without writes",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>response({error:"Forbidden"},false)));
    render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7}/>); await screen.findByRole("alert"); expect((await run("review")).ok).toBe(false); expect(writes()).toHaveLength(0);
  });
});
