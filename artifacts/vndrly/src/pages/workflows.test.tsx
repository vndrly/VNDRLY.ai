import {executeAskVSurfaceControl} from "@/lib/askv-surface-controls";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WORKFLOW_PRODUCT_CATEGORIES } from "@/lib/workflow-directory";
import WorkflowsPage from "./workflows";
import { recordWorkflowUse } from "@/lib/workflow-usage";
const state=vi.hoisted(()=>({username:"john@elerick.com",operations:[] as any[],next:{scope:"user-1-company-1",canRunWorkflows:true,canManageStaff:true,workflows:[],isPending:false,isError:false,selected:null,startHelper:vi.fn(()=>true),showCardGuide:vi.fn(()=>true),show:vi.fn(),select:vi.fn(),refresh:vi.fn()}}));
vi.mock("@/hooks/use-workflow-catalog",()=>({useWorkflowCatalog:()=>({data:state.operations,isPending:false,isError:false,refetch:vi.fn()})}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{username:state.username,role:"vendor",vendorRole:"office",vendorId:1}})}));
vi.mock("@/components/next-steps",()=>({useNextSteps:()=>state.next}));
vi.mock("@/components/guidance-surface",()=>({selectGuidance:vi.fn()}));
vi.mock("@/components/page-back-button",()=>({default:()=> <button>Back</button>}));
beforeEach(()=>{state.username="john@elerick.com";localStorage.clear();vi.clearAllMocks();state.operations=[];state.next.canManageStaff=true;state.next.canRunWorkflows=true;state.next.isPending=false;});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it("reuses account usage while typing and refreshes it after a recorded launch",()=>{
  const get=vi.spyOn(Storage.prototype,"getItem");
  render(<WorkflowsPage/>);
  const usageReads=()=>get.mock.calls.filter(([key])=>String(key).startsWith("vndrly:workflow-usage:")).length;
  const initial=usageReads();
  for(const value of ["check","check in","vehicle"])fireEvent.change(screen.getByRole("textbox",{name:"Search workflows"}),{target:{value}});
  expect(usageReads()).toBe(initial);
  fireEvent.change(screen.getByRole("textbox",{name:"Search workflows"}),{target:{value:""}});
  act(()=>recordWorkflowUse(state.next.scope,"gate-vehicle-check-out"));
  expect(usageReads()).toBeGreaterThan(initial);
  expect(screen.getAllByRole("listitem")[0].textContent).toContain("Check out a vehicle");
});
it("searches actual workflow names, descriptions and keywords as the user types",()=>{
  render(<WorkflowsPage/>);
  fireEvent.change(screen.getByRole("textbox",{name:"Search workflows"}),{target:{value:"check visitor in"}});
  expect(screen.getByRole("button",{name:/Check in a vehicle/})).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Check out a vehicle/})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:/Check in a vehicle/}));
  expect(state.next.startHelper).toHaveBeenCalledWith("gate-vehicle-check-in",undefined);
  expect(state.next.show).toHaveBeenCalledOnce();
  expect(screen.queryByText("Policies")).toBeNull();
  expect(screen.queryByText("People and coverage")).toBeNull();
});
it("filters admin workflows and promotes frequently used workflows",()=>{
  recordWorkflowUse(state.next.scope,"gate-vehicle-check-out");
  render(<WorkflowsPage/>);
  expect(screen.getAllByRole("listitem")[0].textContent).toContain("Check out a vehicle");
  fireEvent.change(screen.getByRole("combobox",{name:"Filter workflows"}),{target:{value:"admin-office"}});
  expect(screen.getByRole("button",{name:/Manage a gate station/})).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Check out a vehicle/})).toBeNull();
});
it("does not list admin workflows for users without admin permissions",()=>{
  state.next.canManageStaff=false;
  render(<WorkflowsPage/>);
  expect(screen.queryByRole("button",{name:/Manage a gate station/})).toBeNull();
  expect(screen.getByRole("option",{name:"Admin Only"})).toBeTruthy();
  expect(screen.queryByRole("option",{name:"Admin workflows"})).toBeNull();
});
it("does not expose the helper catalog without workflow access",()=>{
  state.next.canRunWorkflows=false;
  render(<WorkflowsPage/>);
  expect(screen.queryAllByRole("listitem")).toHaveLength(0);
});
it("does not show a permanent loading state when the saved queue is disabled",()=>{
  state.next.canRunWorkflows=false;
  state.next.isPending=true;
  render(<WorkflowsPage/>);
  expect(screen.queryByText("Loading saved workflows…")).toBeNull();
  expect(screen.getByText("No workflows are available for your current account.")).toBeTruthy();
});
it("groups the visible workflows under alphabetical category headings",()=>{
 state.operations=[
  {id:"operation:fleet",title:"Dispatch a run",description:"Send a truck.",keywords:[],category:"Fleet",access:"office",toolName:"dispatch_run",packs:["fleet"],requiredFields:[],confirmation:true,mutating:true},
  {id:"operation:admin",title:"Invite a person",description:"Invite someone to the company.",keywords:[],category:"Admin",access:"admin",toolName:"invite_person",packs:["accounts"],requiredFields:[],confirmation:true,mutating:true},
 ];
 render(<WorkflowsPage/>);
 const headings=screen.getAllByRole("heading",{level:3}).map(heading=>heading.textContent);
 expect(headings).not.toContain("Fleet");
 expect(screen.queryByRole("button",{name:/Dispatch a run/})).toBeNull();
 expect(headings.indexOf("Admin")).toBeLessThan(headings.indexOf("SiteCom"));
});
it("lists a field ticket under Field and keeps an overlapping workflow as one row",()=>{
 state.operations=[
  {id:"operation:query_tickets",title:"View tickets",description:"Read the current tickets.",keywords:["tickets"],category:"Field",categories:["Field"],access:"account",toolName:"query_tickets",packs:["tickets"],requiredFields:[],confirmation:false,mutating:false},
  {id:"operation:query_fleet_inventory",title:"View fleet inventory",description:"Read fleet equipment.",keywords:[],category:"Fleet",categories:["Fleet","Equipment & Tracking"],access:"office",toolName:"query_fleet_inventory",packs:["fleet"],requiredFields:[],confirmation:false,mutating:false},
 ];
 render(<WorkflowsPage/>);
 expect(screen.getAllByRole("button",{name:/View tickets/})).toHaveLength(1);
 expect(screen.queryByRole("button",{name:/View fleet inventory/})).toBeNull();
 expect(WORKFLOW_PRODUCT_CATEGORIES).toContain("Fleet");
 expect(screen.queryByRole("option",{name:"Fleet"})).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:"Product workflows"}),{target:{value:"Work Hub"}});
 expect(screen.queryByRole("button",{name:/View tickets/})).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:"Product workflows"}),{target:{value:"Field"}});
 expect(screen.getAllByRole("heading",{level:3}).map(heading=>heading.textContent)).toEqual(["Field"]);
 expect(screen.getAllByRole("button",{name:/View tickets/})).toHaveLength(1);
});
it("includes non-Gate operations from the canonical catalog and filters by product",()=>{
 state.operations=[{id:"operation:create_task",title:"Create a task",description:"Create work for an employee.",keywords:["add work"],category:"Work Hub",access:"account",toolName:"create_task",packs:["tasks"],requiredFields:["title"],confirmation:true,mutating:true}];
 render(<WorkflowsPage/>);
 fireEvent.change(screen.getByRole("textbox",{name:"Search workflows"}),{target:{value:"add work"}});
 expect(screen.getByRole("button",{name:/Create a task/})).toBeTruthy();
 fireEvent.change(screen.getByRole("textbox",{name:"Search workflows"}),{target:{value:""}});
 fireEvent.change(screen.getByRole("combobox",{name:"Product workflows"}),{target:{value:"Work Hub"}});
 expect(screen.getAllByRole("listitem")).toHaveLength(1);
});

it("starts Next Steps from the updated product workflow before handing it to Ask V",()=>{
 const operation={id:"operation:operate_equipment:connect",title:"Connect equipment",description:"Connect the selected equipment",keywords:[],category:"Equipment & Tracking",access:"account",toolName:"operate_equipment",action:"connect",requiredFields:["assetId"],confirmation:true,mutating:true,packs:["assets"],destination:"/equipment-tracking",steps:["Read equipment","Review connection","Confirm","Verify saved result"]};state.operations=[operation];
 render(<WorkflowsPage/>);fireEvent.click(screen.getByRole("button",{name:/Connect equipment/}));expect(state.next.showCardGuide).toHaveBeenCalledWith(expect.objectContaining({id:operation.id,steps:operation.steps,action:expect.objectContaining({href:"/equipment-tracking"})}));
});

it("lets Ask V search and filter the current registry without inventing workflows",async()=>{
 render(<WorkflowsPage/>);await act(async()=>{expect(await executeAskVSurfaceControl("workflow-search","check in")).toMatchObject({ok:true});});
 expect((screen.getByRole("textbox",{name:"Search workflows"}) as HTMLInputElement).value).toBe("check in");
 expect(await executeAskVSurfaceControl("workflow-product","invented product")).toMatchObject({ok:false});
});

vi.mock("wouter", async importOriginal => ({...await importOriginal<typeof import("wouter")>(),Redirect:({to}:any)=><div data-testid="workflow-redirect">{to}</div>}));
it("redirects an unlisted account away from direct Workflows access",()=>{state.username="another-admin@vndrly.ai";render(<WorkflowsPage/>);expect(screen.getByTestId("workflow-redirect").textContent).toBe("/work-hub");expect(screen.queryByRole("textbox",{name:"Search workflows"})).toBeNull();});
