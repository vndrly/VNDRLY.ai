import React from "react";
import {render,screen,fireEvent,waitFor,cleanup,within} from "@testing-library/react";
import {afterEach,beforeEach,describe,it,expect,vi} from "vitest";
import en from "@/lib/locales/en.json";
const state=vi.hoisted(()=>({api:vi.fn(),current:true,document:vi.fn(),share:vi.fn(),mapRoute:vi.fn()}));
vi.mock("@/lib/api",()=>({apiFetch:(...args:unknown[])=>state.api(...args),getApiBase:()=>"https://fixture.invalid"}));
vi.mock("@/lib/auth",()=>({captureAuthScope:()=>"fixture-scope",isAuthScopeCurrent:()=>state.current,getUser:async()=>({id:1,role:"vendor",vendorId:7})}));
vi.mock("@/hooks/useColors",()=>({useColors:()=>({foreground:"#fff",mutedForeground:"#aaa",card:"#222",border:"#555",primary:"#2688cc",destructive:"#ff6666"})}));
vi.mock("react-i18next",()=>{const t=(key:string,opts?:any)=>key.split(".").reduce((value:any,k)=>value?.[k],en)??opts?.defaultValue??key;return {useTranslation:()=>({i18n:{language:"en"},t})};});
vi.mock("@expo/vector-icons",()=>({Feather:({name}:any)=><span data-icon={name}/>}));
vi.mock("./DismissibleModal",()=>({default:({visible,children}:any)=>visible?<div role="dialog">{children}</div>:null}));
vi.mock("./TicketMiniCardButton",()=>({default:({children,onPress,disabled,testID,accessibilityLabel}:any)=><button data-testid={testID} aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>{children}</button>}));
vi.mock("@/lib/apiErrors",()=>({translateApiError:(error:any,_t:any,fallback:string)=>error?.message??fallback}));
vi.mock("@/components/work-hub/NativeNoteDraft",()=>({default:()=>null}));
vi.mock("@/components/work-hub/NativeDictation",()=>({default:()=>null}));
vi.mock("@/components/FreshnessPill",()=>({default:()=> <span>Live</span>}));
vi.mock("@/lib/credential-documents",()=>({uploadCredentialDocument:()=>state.document(),openCredentialDocument:vi.fn()}));
vi.mock("@/lib/askv-document-upload",()=>({pickAndUploadAskVDocument:vi.fn()}));
vi.mock("./AuthedImage",()=>({default:({uri}:any)=><img data-testid="authed-ticket-image" src={uri}/>}));
vi.mock("./TicketRouteMap",()=>({TicketRouteMap:(props:any)=>{state.mapRoute(props);return <div data-testid="fixture-ticket-route-map"/>;}}));
vi.mock("./ticketCsv",()=>({shareTicketCsv:(...args:unknown[])=>state.share(...args)}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#2688cc",name:"Fixture"})}));
vi.mock("@/lib/photos",()=>({captureAndUploadImage:vi.fn(),pickAndUploadImage:vi.fn()}));
vi.mock("expo-router",()=>({router:{push:vi.fn()}}));
vi.mock("expo-image",()=>({Image:()=>null}));
vi.mock("@/lib/maps",()=>({openInMaps:vi.fn()}));
vi.mock("@/lib/ptt",()=>({isPttComment:()=>false,playPttUri:vi.fn(),pttAttachmentPlayUri:(value:string)=>value,pttDurationLabel:()=>""}));
import TicketTrackingDetails from "./TicketTrackingDetails";
import TicketAuditFilters,{filterTicketAudit,emptyTicketAuditFilter} from "./TicketAuditFilters";
import CommentsPanel from "./CommentsPanel";
import TicketSiteVisitSummary from "./TicketSiteVisitSummary";
const ticket={id:44,status:"in_progress",vendorId:7,description:"Fixture scope",fieldEmployeeId:11,fieldEmployeeName:"Direct Worker",notes:"Field note"};
const user={id:1,role:"vendor",vendorId:7,activeMembershipId:1} as any;
beforeEach(()=>{vi.clearAllMocks();state.current=true;state.api.mockImplementation(async(path:string,init?:any)=>path.startsWith("/api/field-employees")?[{id:11,vendorId:7,firstName:"Direct",lastName:"Worker"},{id:11,managedUserId:11,vendorId:7,firstName:"Managed",lastName:"Worker"},{id:12,vendorId:7,firstName:"Inactive",lastName:"Worker",isActive:false},{id:13,vendorId:8,firstName:"Other",lastName:"Company"}]:init?.method?{}:[]);state.share.mockResolvedValue(undefined);});
afterEach(cleanup);
describe("native ticket requested formatting and qualified identity",()=>{
 it.each([['11',{fieldEmployeeId:11,gateEmployeeUserId:null}],['managed:11',{fieldEmployeeId:null,gateEmployeeUserId:11}]] as const)("saves %s only on explicit review, without aliasing equal direct/managed IDs",async(key,identity)=>{
  render(<TicketTrackingDetails ticket={ticket} user={user} onRefresh={async()=>{}}/>);
  expect(state.api).not.toHaveBeenCalled();fireEvent.click(screen.getByTestId("button-edit-tracking-details"));
  await waitFor(()=>expect(state.api).toHaveBeenCalledWith("/api/field-employees?vendorId=7&ticketId=44",{},"fixture-scope"));
  fireEvent.click(screen.getByLabelText("Select employee"));await screen.findByTestId("tracking-employee-managed:11");
  expect(screen.queryByText(/Requirements not configured/)).toBeNull();expect(screen.queryByText("Inactive Worker")).toBeNull();expect(screen.queryByText("Other Company")).toBeNull();
  fireEvent.click(screen.getByTestId(`tracking-employee-${key}`));expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(0);
  fireEvent.click(screen.getByTestId("button-save-tracking-details"));await waitFor(()=>expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(1));
  const call=state.api.mock.calls.find(call=>call[1]?.method);expect(call?.[0]).toBe("/api/tickets/44");expect(call?.[1].method).toBe("PATCH");expect(JSON.parse(call?.[1].body)).toEqual({...identity,description:"Fixture scope",notes:"Field note"});
 });
 it("does not expose assignment edits to read-only partner viewers",()=>{render(<TicketTrackingDetails ticket={ticket} user={{...user,role:"partner"}} onRefresh={async()=>{}}/>);expect(screen.queryByTestId("button-edit-tracking-details")).toBeNull();expect(state.api).not.toHaveBeenCalled();});
 it("rejects stale account and newly read-only ticket submissions without PATCH",async()=>{
  const view=render(<TicketTrackingDetails ticket={ticket} user={user} onRefresh={async()=>{}}/>);
  state.current=false;fireEvent.click(screen.getByTestId("button-edit-tracking-details"));expect(state.api).not.toHaveBeenCalled();
  state.current=true;fireEvent.click(screen.getByTestId("button-edit-tracking-details"));await waitFor(()=>expect(state.api).toHaveBeenCalled());
  state.current=false;fireEvent.click(screen.getByTestId("button-save-tracking-details"));expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(0);
  state.current=true;view.rerender(<TicketTrackingDetails ticket={{...ticket,status:"approved"}} user={user} onRefresh={async()=>{}}/>);
  fireEvent.click(screen.getByTestId("button-save-tracking-details"));expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(0);
 });
 it("omits read-only admin description and notes when updating the eligible assignment",async()=>{
  render(<TicketTrackingDetails ticket={ticket} user={{...user,role:"admin"}} onRefresh={async()=>{}}/>);fireEvent.click(screen.getByTestId("button-edit-tracking-details"));await waitFor(()=>expect(state.api).toHaveBeenCalled());
  expect((screen.getByLabelText("Description") as HTMLInputElement).readOnly).toBe(true);
  fireEvent.click(screen.getByTestId("button-save-tracking-details"));await waitFor(()=>expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(1));
  expect(JSON.parse(state.api.mock.calls.find(call=>call[1]?.method)?.[1].body)).toEqual({fieldEmployeeId:11,gateEmployeeUserId:null});
 });
 it("keeps audit dates blank and both dropdowns multi-select without writing",async()=>{
  function Fixture(){const[value,setValue]=React.useState(emptyTicketAuditFilter);return <TicketAuditFilters value={value} onChange={setValue}/>;}
  render(<Fixture/>);expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe("");expect((screen.getByLabelText("To") as HTMLInputElement).value).toBe("");
  fireEvent.click(screen.getByLabelText("Kind"));const checks=screen.getAllByRole("checkbox");fireEvent.click(checks[0]);fireEvent.click(checks[1]);expect(screen.getAllByRole("checkbox",{checked:true})).toHaveLength(2);expect(state.api).not.toHaveBeenCalled();
  expect(filterTicketAudit([{fromStatus:null,toStatus:"in_progress",actorRole:"vendor",createdAt:"2026-12-08"},{fromStatus:null,toStatus:"awaiting_acceptance",actorRole:"admin",createdAt:"2026-12-08"}],{kinds:["created","invite_sent"],actors:["vendor"],from:"",to:""})).toHaveLength(1);
 });
 it("places Log count and freshness together and sends only from the internal arrow",async()=>{
  state.api.mockResolvedValue([]);render(<CommentsPanel source="ticket" parentId={44}/>);const heading=await screen.findByTestId("ticket-log-heading");expect(within(heading).getByText("Log")).toBeTruthy();expect(within(heading).getByText("0 notes")).toBeTruthy();expect(within(heading).getByText("Live")).toBeTruthy();
  expect(getComputedStyle(within(heading).getByText("Log")).marginTop).toBe("0px");
  expect(state.api.mock.calls.filter(call=>call[1]?.method)).toHaveLength(0);const input=screen.getByPlaceholderText((en as any).comments.addNotePlaceholder);fireEvent.change(input,{target:{value:"Fixture reviewed note"}});fireEvent.click(screen.getByTestId("button-post-comment"));await waitFor(()=>expect(state.api.mock.calls.filter(call=>call[1]?.method==="POST")).toHaveLength(1));expect(JSON.parse(state.api.mock.calls.find(call=>call[1]?.method==="POST")?.[1].body)).toEqual({content:"Fixture reviewed note",attachments:[]});expect(screen.getByLabelText("Add attachment")).toBeTruthy();
 });
 it("retains opaque document metadata through the private document flow and renders documents separately from authenticated photos",async()=>{
  let comments:any[]=[];
  state.document.mockResolvedValue("/api/storage/objects/opaque-document");
  state.api.mockImplementation(async(_path:string,init?:any)=>{if(init?.method==="POST"){const body=JSON.parse(init.body);comments=[{id:1,content:body.content,attachments:body.attachments,createdAt:"2026-12-08T12:00:00Z",createdByName:"Fixture",createdById:1,seenCount:0,seenBy:[]}];return {};}return comments;});
  render(<CommentsPanel source="ticket" parentId={44}/>);
  await screen.findByTestId("ticket-log-heading");
  expect(screen.queryByRole("button",{name:"Document"})).toBeNull();
  fireEvent.click(screen.getByTestId("ticket-log-add-attachment"));fireEvent.click(await screen.findByRole("button",{name:"Document"}));
  await screen.findByRole("button",{name:"Open document"});
  expect(screen.queryByTestId("authed-ticket-image")).toBeNull();
  fireEvent.click(screen.getByTestId("button-post-comment"));
  await screen.findByText("Document.pdf");
  expect(JSON.parse(state.api.mock.calls.find(call=>call[1]?.method==="POST")?.[1].body).attachments).toEqual(["/api/storage/objects/opaque-document#file=Document.pdf"]);
  expect(screen.queryByTestId("authed-ticket-image")).toBeNull();
 });
 it("exports the actual GPS CSV from the compact summary header and omits the removed description",async()=>{
  state.api.mockResolvedValue({site:null,people:[],route:[{id:1,latitude:35,longitude:-97,recordedAt:"2026-12-08T12:00:00Z"}],timeline:{},totals:{peopleCount:0,totalOnSiteMinutes:0,leadTravelMinutes:null,routePointCount:1}});
  render(<TicketSiteVisitSummary ticketId={44}/>);await waitFor(()=>expect((screen.getByTestId("button-export-site-visit-csv") as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText("Work location, combined worker time, and recorded people and equipment positions.")).toBeNull();fireEvent.click(screen.getByTestId("button-export-site-visit-csv"));expect(state.share).toHaveBeenCalledWith("ticket-44-gps-timeline.csv",expect.stringContaining("35,-97"));
  expect(state.mapRoute.mock.lastCall?.[0].height).toBe(220);expect(state.mapRoute.mock.lastCall?.[0].ActionButton).toBeTruthy();
  const metric=screen.getByText((en as any).ticketDetail.siteVisitSummary.onSiteCount);expect(metric.compareDocumentPosition(screen.getByTestId("fixture-ticket-route-map")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByTestId("ticket-askv-actions")).toBeNull();fireEvent.click(screen.getByTestId("button-toggle-ticket-askv"));expect(await screen.findByTestId("ticket-askv-actions")).toBeTruthy();
  fireEvent.click(screen.getByTestId("button-expand-ticket-map"));expect(state.mapRoute.mock.lastCall?.[0].height).toBe(400);
 });
});
