import {executeAskVSurfaceControl} from "@/lib/askv-surface-controls";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WorkflowsPage from "./workflows";
import { recordWorkflowUse } from "@/lib/workflow-usage";
const state=vi.hoisted(()=>({operations:[] as any[],next:{scope:"user-1-company-1",canRunWorkflows:true,canManageStaff:true,workflows:[],isPending:false,isError:false,selected:null,startHelper:vi.fn(()=>true),showCardGuide:vi.fn(()=>true),show:vi.fn(),select:vi.fn(),refresh:vi.fn()}}));
vi.mock("@/hooks/use-workflow-catalog",()=>({useWorkflowCatalog:()=>({data:state.operations,isPending:false,isError:false,refetch:vi.fn()})}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{role:"vendor",vendorRole:"office",vendorId:1}})}));
vi.mock("@/components/next-steps",()=>({useNextSteps:()=>state.next}));
vi.mock("@/components/guidance-surface",()=>({selectGuidance:vi.fn()}));
vi.mock("@/components/page-back-button",()=>({default:()=> <button>Back</button>}));
beforeEach(()=>{localStorage.clear();vi.clearAllMocks();state.operations=[];state.next.canManageStaff=true;state.next.canRunWorkflows=true;state.next.isPending=false;});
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
  fireEvent.change(screen.getByRole("combobox",{name:"Filter workflows"}),{target:{value:"admin"}});
  expect(screen.getByRole("button",{name:/Manage a gate station/})).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Check out a vehicle/})).toBeNull();
});
it("does not list admin workflows for users without admin permissions",()=>{
  state.next.canManageStaff=false;
  render(<WorkflowsPage/>);
  expect(screen.queryByRole("button",{name:/Manage a gate station/})).toBeNull();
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
