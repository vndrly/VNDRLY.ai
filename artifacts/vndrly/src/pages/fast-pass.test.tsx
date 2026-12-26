import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FastPassPage from "./fast-pass";
const state=vi.hoisted(()=>({user:{userId:7,activeMembershipId:9,vendorId:10,partnerId:null},status:503,starts:[] as any[]}));
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:state.user})}));
vi.mock("wouter",()=>({useLocation:()=>["/fleet",vi.fn()],Link:({children,href,...props}:any)=><a href={href} {...props}>{children}</a>}));
vi.mock("@/components/equipment/equipment-select",()=>({EquipmentSelect:({children,...props}:any)=><select {...props}>{children}</select>}));
vi.mock("@/components/equipment/equipment-workspace",()=>({EquipmentWorkspace:()=>null}));
vi.mock("@/components/page-back-button",()=>({default:()=>null}));
vi.mock("@/components/sitecom-mini-button",()=>({SiteComMiniButton:({icon,...props}:any)=><button {...props}>{icon}</button>}));
beforeEach(()=>{
  state.status=503;state.starts=[];localStorage.clear();
  vi.stubGlobal("ResizeObserver",class { observe(){} unobserve(){} disconnect(){} });
  Element.prototype.scrollIntoView=vi.fn();
  vi.stubGlobal("fetch",vi.fn(async (url:string,init?:RequestInit)=>{
    const path=String(url);let body:unknown=null,status=200;
    if(path.endsWith("/options"))body={owner:{type:"vendor",id:10},userId:7,company:"Synthetic carrier",firstName:"Test",lastName:"Driver",vehicles:[],rigs:[],sites:[{id:11,name:"Authorized site",destinations:[]}]};
    else if(path.endsWith("/history"))body={trips:[],before:null};
    else if(path.endsWith("/trips")&&init?.method==="POST"){state.starts.push(JSON.parse(String(init.body)));status=state.status;body={error:"Synthetic unavailable"};}
    return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
  }));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function page(){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><FastPassPage/></QueryClientProvider>);}
async function fill(){
  await screen.findByText("Synthetic carrier");
  fireEvent.change(screen.getByLabelText("Truck plate"),{target:{value:"TEST1"}});
  fireEvent.click(screen.getByLabelText("Plate state"));
  fireEvent.click(await screen.findByRole("option",{name:/Texas/}));
  fireEvent.change(screen.getByLabelText("Site"),{target:{value:"11"}});
  fireEvent.change(screen.getByLabelText("Planned arrival"),{target:{value:"2026-12-22T10:00"}});
  fireEvent.change(screen.getByLabelText("Planned departure"),{target:{value:"2026-12-22T12:00"}});
  fireEvent.click(screen.getByRole("checkbox"));
}
it("presents V/PASS with immediate cards and no full Fleet dispatch controls",async()=>{
  page();expect(screen.getByRole("heading",{name:"V/PASS"})).toBeTruthy();
  expect(screen.getByRole("heading",{name:"Company & drivers"})).toBeTruthy();
  expect(screen.getByRole("heading",{name:"Trip history"})).toBeTruthy();
  await screen.findByText("Synthetic carrier");
  expect(screen.queryByText("Dispatch a run")).toBeNull();
  expect((screen.getByRole("button",{name:"Start pre-check-in"}) as HTMLButtonElement).disabled).toBe(true);
  expect(state.starts).toHaveLength(0);
});
it("keeps the same operation and self/company binding when a start outcome is uncertain",async()=>{
  page();await fill();fireEvent.click(screen.getByRole("button",{name:"Start pre-check-in"}));
  await screen.findByRole("alert");expect(state.starts).toHaveLength(1);
  fireEvent.click(screen.getByRole("button",{name:"Start pre-check-in"}));
  await waitFor(()=>expect(state.starts).toHaveLength(2));
  expect(state.starts[1].operationId).toBe(state.starts[0].operationId);
  expect(state.starts[0]).toMatchObject({owner:{type:"vendor",id:10},driverUserId:7,siteLocationId:11});
});
it("unlocks corrections after a known rejected start rather than trapping an invalid draft",async()=>{
  state.status=403;page();await fill();fireEvent.click(screen.getByRole("button",{name:"Start pre-check-in"}));
  await screen.findByRole("alert");await waitFor(()=>expect(screen.getByLabelText("Truck plate").closest("fieldset")?.disabled).toBe(false));
  fireEvent.change(screen.getByLabelText("Truck plate"),{target:{value:"TEST2"}});
  fireEvent.click(screen.getByRole("button",{name:"Start pre-check-in"}));
  await waitFor(()=>expect(state.starts).toHaveLength(2));
  expect(state.starts[1].operationId).not.toBe(state.starts[0].operationId);
  expect(state.starts[1].fastPass.identity.vehiclePlate).toBe("TEST2");
});
