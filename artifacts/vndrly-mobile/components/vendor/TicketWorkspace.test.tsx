import React from "react";
import {afterEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
const state=vi.hoisted(()=>({list:vi.fn(),live:vi.fn()}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{id:10,role:"vendor",vendorId:7,activeMembershipId:2,availableMemberships:[{id:2,role:"admin"}]},activeMembershipId:2})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#3260CD"})}));
vi.mock("expo-router",()=>({useLocalSearchParams:()=>({})}));
vi.mock("@/lib/ios-admin-host",()=>({openIosAdminRoute:vi.fn()}));
vi.mock("@/hooks/use-tickets-rate-limit-gate",()=>({useTicketsRateLimitGate:()=>({rateLimited:false})}));
vi.mock("@/hooks/useTicketNudgeFlash",()=>({useTicketNudgeFlash:()=>({nudgeFlashingTicketIds:new Set()})}));
vi.mock("./VendorTranslation",()=>({useVendorTranslation:()=>({t:(key:string)=>key,i18n:{language:"en"}})}));
vi.mock("../../../vwin-admin-native/src/shared/ui",()=>({Icon:()=>null}));
vi.mock("@/components/AskVPttButton",()=>({default:()=>null}));
vi.mock("@/components/work-hub/LocalDateTimeField",()=>({default:()=>null}));
vi.mock("@/components/work-hub/HomeDashboardTasks",()=>({default:()=> <div>Assignment builder workflow</div>}));
vi.mock("@/components/work-hub/CreateTaskButton",()=>({default:()=> <button>Add Ticket Assignment</button>}));
vi.mock("@/components/work-hub/NativeWorkCrews",()=>({default:()=> <div>Work crews workflow</div>}));
vi.mock("@/components/SphereBackButton",async()=>{const {createElement}=await import("react");return {default:({onPress,accessibilityLabel,disabled,testID}:any)=>createElement("button",{onClick:onPress,"aria-label":accessibilityLabel,disabled,"data-testid":testID})};});
vi.mock("./TicketHistory",async()=>{const React=await import("react");return {default:()=>{const [draft,setDraft]=React.useState("");return <div>Original history face<input aria-label="history-draft" value={draft} onChange={event=>setDraft(event.target.value)}/></div>;}};});
vi.mock("./TicketWorkspaceFlagged",()=>({default:()=> <div>Flagged face</div>}));
vi.mock("./TicketJourneys",()=>({DashboardTicketJourneys:({headerAction,replacement,openTicketsAction}:any)=> <div>{headerAction}{replacement?? <div>Ticket status{openTicketsAction}</div>}</div>}));
vi.mock("./TicketLive",()=>({useTicketLiveConnectionStatus:(...args:unknown[])=>{state.live(...args);return "live";}}));
vi.mock("@workspace/api-client-react",()=>({
 useListTickets:(...args:unknown[])=>{state.list(...args);return {data:{items:[],total:0},isLoading:false,error:null};},getListTicketsQueryKey:(params?:unknown)=>["tickets",params],useListSiteLocations:()=>({data:[]}),getTicket:vi.fn(),getGetTicketQueryKey:(id:number)=>["ticket",id],
}));
import Workspace,{ticketHistoryParams} from "./TicketWorkspace";
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("exact vendor ticket workspace composition",()=>{
 it("keeps source query parameter names and workflow-stage mapping",()=>{
  expect(ticketHistoryParams({page:2,sort:"number:asc",search:"#00042",site:"11",status:"working",vendorId:7})).toEqual({limit:25,offset:50,allHistory:true,sortBy:"number",sortDir:"asc",search:"00042",siteLocationId:11,workflowStage:"working",vendorId:7});
 });
 it("opens History by default and preserves toolbar ordering and original live endpoints",()=>{
  render(<QueryClientProvider client={new QueryClient()}><Workspace hotlistPanel={<div>Hotlist face</div>} approvalsPanel={<div>Approvals face</div>}/></QueryClientProvider>);
  expect(screen.getByText("Original history face")).toBeTruthy();
  expect(screen.getAllByRole("button").map(node=>node.getAttribute("aria-label"))).toEqual(["Open Hotlist","Open Ticket Status","Show ticket status","Open Ticket Assignment Builder","Open Flagged Tickets","Open Partner Approvals","Full screen"]);
  fireEvent.click(screen.getByRole("button",{name:"Open Ticket Assignment Builder"}));expect(screen.getByText("Assignment builder workflow")).toBeTruthy();
  expect(state.list.mock.calls[0][0]).toMatchObject({vendorId:7,limit:25,offset:0,allHistory:true,sortBy:"created",sortDir:"desc"});
  expect(state.live.mock.calls.map(args=>(args[0] as {url:string}).url)).toContain("/api/live-locations/events?vendorId=7");
 });
 it("keeps child state mounted while fullscreen changes the existing parent layout",()=>{
  const changed=vi.fn();render(<QueryClientProvider client={new QueryClient()}><Workspace onFullscreenChange={changed}/></QueryClientProvider>);
  fireEvent.change(screen.getByLabelText("history-draft"),{target:{value:"Keep draft"}});
  fireEvent.click(screen.getByRole("button",{name:"Full screen"}));expect((screen.getByLabelText("history-draft") as HTMLInputElement).value).toBe("Keep draft");expect(changed).toHaveBeenLastCalledWith(true);
  fireEvent.click(screen.getByRole("button",{name:"Exit full screen"}));expect((screen.getByLabelText("history-draft") as HTMLInputElement).value).toBe("Keep draft");expect(changed).toHaveBeenLastCalledWith(false);
 });
});
