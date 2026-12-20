import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StaffProfileDialog from "./staff-profile-dialog";
const state = vi.hoisted(() => ({ invalidate: vi.fn(), toast: vi.fn(), catalog: { version: 0, entries: [], canEdit: true } as any }));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{userId:101,role:"vendor",vendorId:7,activeMembershipId:501,availableMemberships:[]},isLoading:false})}));
vi.mock("@/lib/staff-role-catalog", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/staff-role-catalog")>(), loadStaffRoleCatalog: async () => state.catalog }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: state.invalidate }) }));
vi.mock("@workspace/api-client-react", () => ({ useGetVendor: () => ({ data: { name: "GateGo", logoSquareUrl: "/logo.png" } }), getGetVendorQueryKey: (id: number) => ["vendor", id] }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock("@/hooks/use-unsaved-changes", () => ({ useUnsavedChanges: () => {} }));
vi.mock("@/components/ui/dialog", () => ({ Dialog: ({ open, children }: any) => open ? children : null }));
vi.mock("./vendor-edit-flyout", () => ({ VendorEditFlyout: ({ children, title }: any) => <section aria-label={title}>{children}</section> }));
vi.mock("./branded-checkbox", () => ({ BrandedCheckbox: ({ checked, onCheckedChange, ...props }: any) => <input type="checkbox" checked={checked} onChange={e => onCheckedChange?.(e.target.checked)} {...props} /> }));
vi.mock("./photo-upload-field", () => ({ PhotoUploadField: () => null }));
vi.mock("./certifications-section", () => ({ default: ({employeeId}: {employeeId:number}) => <section aria-label="Certifications & Training">Employee {employeeId}</section> }));
vi.mock("./employee-portal-login-fields", () => ({ default: ({ employeeId }: any) => <div>Portal login for {employeeId}</div> }));
vi.mock("./staff-enrollment-control", () => ({ default: () => null }));
vi.mock("./employee-access-editor", () => ({ default: ({ operationalRoles, siteLocationIds }: any) => <div data-testid="saved-access">{JSON.stringify({ operationalRoles, siteLocationIds })}</div> }));
const person = { id: 21, vendorId: 7, firstName: "Connie", lastName: "Marsh", email: "connie@example.invalid", vendorRole: "gatekeeper", roles: ["Visitor Notifications"], pecCertification: true };
const access = { eligibleSites: [{ id: 3, name: "Main Gate" }], people: [{ vendorPeopleId: 21, isAdmin: false, operationalRoles: ["gatekeeper", "office"], siteLocationIds: [3] }] };
const response = (body: unknown, ok = true) => ({ ok, json: async () => body });
beforeEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); vi.clearAllMocks(); state.catalog = { version: 0, entries: [], canEdit: true }; vi.stubGlobal("confirm", () => true); });

function api(employee: any = null, permissions: any = null) {
  let current=employee, currentAccess=permissions ?? access.people[0], fail=false; const receipts=new Map<string,any>();
  const actor={role:"vendor",userId:101,vendorId:7,activeMembershipId:501,membershipRole:"admin"};
  const snapshot=(id:number|null)=>({ok:true,profileId:id,vendorId:7,profile:id?current:null,access:id?currentAccess:null,authorizedSiteIds:[3],actor,fingerprint:JSON.stringify({id,current})});
  const fetch=vi.fn(async(url:string,init:any)=>{
    if(url.includes("people-access"))return response({...access,people:current?[{vendorPeopleId:current.id,...currentAccess}]:[]});
    const query=new URL(url,"https://example.invalid").searchParams;
    if(init.method==="POST") {
      const body=JSON.parse(init.body); if(fail)return response({error:"Atomic access failure"},false);
      if(!receipts.has(body.operationId)){current={...body.profile,id:body.profileId??30,vendorId:7};currentAccess={isAdmin:false,...body.access};receipts.set(body.operationId,{ok:true,status:"committed",operationId:body.operationId,profileId:current.id});}
      return response(receipts.get(body.operationId));
    }
    if(query.has("operationId")){const operationId=query.get("operationId")!;return response(receipts.has(operationId)?{ok:true,status:"committed",operationId,result:receipts.get(operationId),current:snapshot(current.id)}:{ok:false,status:"not_recorded",operationId});}
    return response(snapshot(query.get("profileId")==="null"?null:Number(query.get("profileId"))));
  });vi.stubGlobal("fetch",fetch);
  return {fetch,setFailure:(value:boolean)=>{fail=value;},writes:()=>fetch.mock.calls.filter(([,init])=>init.method==="POST"),body:()=>JSON.parse(fetch.mock.calls.find(([,init])=>init.method==="POST")![1].body)};
}
describe("shared staff profile",()=>{
  it("stages the authorized next-step site and atomically saves after manual Save",async()=>{
    const fixture=api(person,{...access.people[0],siteLocationIds:[]});render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={person} defaultSiteId={3}/>);
    await screen.findByDisplayValue("Connie");expect(screen.getByTestId("saved-access").textContent).toContain('"siteLocationIds":[3]');expect(fixture.writes()).toHaveLength(0);
    expect(screen.getByRole("region",{name:"Certifications & Training"}).textContent).toContain("21");
    fireEvent.click(screen.getByRole("button",{name:"Save Changes"}));await waitFor(()=>expect(state.toast).toHaveBeenCalled());expect(fixture.body().profileId).toBe(21);expect(fixture.body().access.siteLocationIds).toEqual([3]);
  });
  it("loads the full canonical employee and preserves profile fields and portal login",async()=>{
    const fixture=api(person);render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={person}/>);await screen.findByDisplayValue("Connie");
    expect((screen.getByLabelText("Assigned role")as HTMLSelectElement).value).toBe("Gatekeeper");expect(screen.getByText("Portal login for 21")).toBeTruthy();expect(screen.queryByLabelText("PEC expiration date")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Save Changes"}));await waitFor(()=>expect(state.toast).toHaveBeenCalled());const payload=fixture.body().profile;expect(payload).not.toHaveProperty("vendorRole");expect(payload).not.toHaveProperty("pecCertification");expect(payload.jobTitle).toBe("Gatekeeper");
  });
  it("uses company role definitions and removes renamed aliases on save",async()=>{
    state.catalog={version:1,canEdit:true,entries:[{id:"common:Payroll",label:"Payroll Coordinator",group:"Accounting",aliases:["Payroll"]},{id:"custom",label:"Travel Coordinator",group:"Office"}]};
    const employee={...person,jobTitle:"Payroll",vendorRole:"office",roles:["Office Staff","Payroll"]};const fixture=api(employee,{...access.people[0],operationalRoles:["office"]});
    render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={employee}/>);await screen.findByDisplayValue("Payroll Coordinator");fireEvent.change(screen.getByLabelText("Add assigned role"),{target:{value:"Travel Coordinator"}});fireEvent.click(screen.getByRole("button",{name:"Save Changes"}));
    await waitFor(()=>expect(state.toast).toHaveBeenCalled());expect(fixture.body().profile.roles).toContain("Travel Coordinator");expect(fixture.body().profile.roles).toContain("Payroll Coordinator");expect(fixture.body().profile.roles).not.toContain("Payroll");
  });
  it("fails closed when current permissions cannot load",async()=>{
    vi.stubGlobal("fetch",vi.fn(async()=>response({error:"Access denied"},false)));render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={person}/>);expect((await screen.findByRole("alert")).textContent).toContain("Access denied");expect((screen.getByRole("button",{name:"Save Changes"}) as HTMLButtonElement).disabled).toBe(true);
  });
  it("adds gate supervision without losing the scheduler's office access or sites",async()=>{
    const employee={...person,vendorRole:"office",jobTitle:"Scheduler",roles:["Office Staff","Scheduler"]};api(employee,{...access.people[0],operationalRoles:["office"]});render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={employee}/>);await screen.findByLabelText("Assigned role");
    fireEvent.change(screen.getByLabelText("Add assigned role"),{target:{value:"Gate Supervisor"}});expect(screen.getByRole("button",{name:"Remove role Gate Supervisor"})).toBeTruthy();expect((screen.getByLabelText("Assigned role")as HTMLSelectElement).value).toBe("Scheduler");expect(screen.getByTestId("saved-access").textContent).toContain('"operationalRoles":["office","gatekeeper","gate_supervisor"]');expect(screen.getByTestId("saved-access").textContent).toContain('"siteLocationIds":[3]');
  });
  it("removes a common role compactly and preserves the original employee record",async()=>{
    const fixture=api(person);render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} person={person}/>);await screen.findByLabelText("Add assigned role");fireEvent.change(screen.getByLabelText("Add assigned role"),{target:{value:"Bookkeeper"}});fireEvent.click(screen.getByRole("button",{name:"Remove role Bookkeeper"}));fireEvent.click(screen.getByRole("button",{name:"Save Changes"}));await waitFor(()=>expect(state.toast).toHaveBeenCalled());expect(fixture.body().profile.roles).not.toContain("Bookkeeper");expect(fixture.body().profile.firstName).toBe("Connie");
  });
  it("retries an atomic failure with the same operation instead of a second creation",async()=>{
    const fixture=api();fixture.setFailure(true);render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} defaultType="Gatekeeper"/>);fireEvent.change(await screen.findByLabelText("First name"),{target:{value:"New"}});fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"Staff"}});fireEvent.change(screen.getByLabelText("Email"),{target:{value:"new@example.invalid"}});fireEvent.submit(screen.getByTestId("shared-staff-profile"));await screen.findByRole("alert");fixture.setFailure(false);fireEvent.submit(screen.getByTestId("shared-staff-profile"));await waitFor(()=>expect(state.toast).toHaveBeenCalled());expect(fixture.writes()).toHaveLength(2);expect(fixture.writes()[0][1].body).toBe(fixture.writes()[1][1].body);
  });
  it.each([
    ["Team Member","Office Staff",["office"]], ["Office Staff","Office Staff",["office"]], ["Gatekeeper","Gatekeeper",["gatekeeper"]], ["Gate Supervisor","Gatekeeper",["gatekeeper","gate_supervisor"]], ["Scheduler","Office Staff",["office"]],
  ]as const)("prefills %s and atomically saves its title and access",async(role,type,permissions)=>{
    const fixture=api();render(<StaffProfileDialog open onOpenChange={vi.fn()} vendorId={7} defaultType={type} defaultRole={role} operationCategories={["gate"]}/>);expect((await screen.findByLabelText("Assigned role")as HTMLSelectElement).value).toBe(role);expect(screen.queryByLabelText("Job title")).toBeNull();expect(screen.queryByText("Additional assigned roles")).toBeNull();expect(screen.queryByRole("checkbox",{name:"Receive site visitor notifications"})).toBeNull();expect(screen.queryByRole("option",{name:"Foreman"})).toBeNull();expect(screen.queryByRole("option",{name:"Dispatch"})).toBeNull();
    fireEvent.change(screen.getByLabelText("First name"),{target:{value:"New"}});fireEvent.change(screen.getByLabelText("Last name"),{target:{value:"Worker"}});fireEvent.change(screen.getByLabelText("Email"),{target:{value:"new@example.invalid"}});fireEvent.submit(screen.getByTestId("shared-staff-profile"));await waitFor(()=>expect(state.toast).toHaveBeenCalled());expect(fixture.body().profile.jobTitle).toBe(role);expect(fixture.body().profile.roles.includes("Administrative Team")).toBe(role==="Team Member");expect(fixture.body().access.operationalRoles).toEqual(permissions);
  });
});
