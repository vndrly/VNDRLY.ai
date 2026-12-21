import React from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AskVSurfaceProvider } from "@/lib/askv-page-surface";
import Card from "./GateMapAdministrationCard";
import { executeAskVClientIntent } from "@/lib/askv-client-tools";
const state = vi.hoisted(() => ({ resolve: null as any, api: vi.fn(), gps: vi.fn(), company: 5 }));
vi.mock("@/lib/askv-client-tools", async importOriginal => { const actual = await importOriginal<any>(); return { ...actual, registerAskVControlResolver: (paths: any, fn: any) => { state.resolve = fn; return actual.registerAskVControlResolver(paths, fn); } }; });
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/lib/api", () => ({ getApiBase: () => "https://synthetic.example.test", apiFetch: vi.fn() }));
vi.mock("@workspace/gate-booth", async () => ({ ...await vi.importActual("@workspace/gate-booth"), registerVoicePageContext: () => () => {}, notifyVoicePageContextChanged: () => {} }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 7, vendorId: state.company }, activeMembershipId: 1 }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "blue" }) }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: async () => {} }), useQuery: ({queryKey}: any) => ({ data: queryKey[0]==="gate-site-startup-options" ? {partners:[{id:12,name:"Real Partner"}]} : queryKey[0].endsWith("sites") ? { sites: [{ id: 42, name: "Synthetic Site" }] } : { stations: [] } }) }));
vi.mock("@/lib/auth", () => ({ getUser:async()=>({id:7,vendorId:state.company,activeMembershipId:1}), captureAuthScope: () => ({}), isAuthScopeCurrent: () => true }));
vi.mock("expo-location", () => ({ Accuracy: { High: 1 }, requestForegroundPermissionsAsync: async () => ({status:"granted"}), getCurrentPositionAsync: () => state.gps() }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("expo-secure-store", () => ({ getItemAsync: async () => null, setItemAsync: async () => {}, deleteItemAsync: async () => {} }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("./GateFormNotice", () => ({ default: () => null }));
vi.mock("@/components/GateSelectField", () => ({ default: () => null }));
vi.mock("@/components/TogglePillButton", () => ({ default: () => null }));
vi.mock("@/components/ModalDraft", () => ({ ModalPressable: ({children}:any) => <div>{children}</div>, ModalTextInput: () => null }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: (...args:any[]) => state.api(...args) }));
const gate = { id: "synthetic-gate", name: "Synthetic Gate", latitude: 35, longitude: -98 };
it("does not claim check-ins ready when startup returns no matching operating duty",async()=>{
 const {apiFetch}=await import("@/lib/api");vi.mocked(apiFetch).mockReset();
 vi.mocked(apiFetch).mockResolvedValueOnce({siteId:90,stationId:"newgate",ticketId:91,operatingGate:null}).mockResolvedValueOnce({stations:[{id:"newgate"}]});
 const result=await executeAskVClientIntent({name:"create_sitecom_gate",arguments:{operationId:"11111111-1111-4111-8111-111111111111",partnerId:12,siteName:"PTT Site",gateName:"PTT Gate",expectedActor:{userId:7,vendorId:5,activeMembershipId:1}}},"/mobile/gate");
 expect(result).toMatchObject({ok:false,saved:true,message:expect.stringContaining("check-ins are not ready")});
 expect(JSON.parse(vi.mocked(apiFetch).mock.calls[0][1]!.body as string)).toMatchObject({beginCheckIns:true});
});
it("runs direct same-card PTT startup with actual device position and rejects changed actor",async()=>{
 const {apiFetch}=await import("@/lib/api"),{router}=await import("expo-router");vi.mocked(router.push).mockClear();
 vi.mocked(apiFetch).mockResolvedValueOnce({siteId:90,stationId:"newgate",ticketId:91,operatingGate:{siteId:90,stationId:"newgate"}}).mockResolvedValueOnce({stations:[{id:"newgate"}]});
 const intent={name:"create_sitecom_gate",arguments:{operationId:"11111111-1111-4111-8111-111111111111",partnerId:12,siteName:"PTT Site",gateName:"PTT Gate",expectedActor:{userId:7,vendorId:5,activeMembershipId:1}}};
 const result=await executeAskVClientIntent(intent,"/mobile/gate");expect(result).toMatchObject({ok:true,saved:true});
 expect(apiFetch).toHaveBeenCalledWith("/api/gate-change-over/site-startups",expect.objectContaining({method:"POST",body:expect.stringContaining('"latitude":35')}),expect.anything());expect(router.push).not.toHaveBeenCalled();
 vi.mocked(apiFetch).mockClear();state.company=6;expect(await executeAskVClientIntent(intent,"/mobile/gate")).toMatchObject({ok:false});expect(apiFetch).not.toHaveBeenCalled();
});
it("creates from check-in/out PTT without navigating away from the same card",async()=>{
 const {router}=await import("expo-router");vi.mocked(router.push).mockClear();
 render(<AskVSurfaceProvider path="/gate" controlPaths={["/gate","/site-security"]} title="Check-in / Check-out"><Card es={false} stayOnPage/></AskVSurfaceProvider>);
 let filled:any;await act(async()=>{filled=await executeAskVClientIntent({name:"prefill_draft",arguments:{form:"gate-create",values:{createSite:true,partnerId:12,siteName:"PTT Site",name:"PTT Gate",latitude:35,longitude:-98}}},"/mobile/gate");});
 expect(filled.ok).toBe(true);expect(router.push).not.toHaveBeenCalled();
 state.api.mockResolvedValue({siteId:90,stationId:"newgate",ticketId:91});
 let saved:any;await act(async()=>{saved=await executeAskVClientIntent({name:"focus_control",arguments:{controlId:"create-site-and-start-checkins",value:"create-and-start-checkins"}},"/mobile/gate");});
 expect(saved.message).toBe("Site and gate created. Check-ins are ready at the selected gate.");expect(saved).toMatchObject({ok:true,saved:true});expect(state.api).toHaveBeenCalledWith("/site-startups",expect.objectContaining({name:"PTT Site",gateName:"PTT Gate",partnerId:12}));expect(router.push).not.toHaveBeenCalled();
});
it("executes explicit create-and-start-checkins through the actual registered voice control",async()=>{
 mount();await run("startup-site-name","New Site");await draft();
 state.api.mockResolvedValue({siteId:90,stationId:"newgate",ticketId:91});
 let result:any;await act(async()=>{result=await executeAskVClientIntent({name:"focus_control",arguments:{controlId:"create-site-and-start-checkins",value:"create-and-start-checkins"}},"/gate/map");});
 expect(result).toMatchObject({ok:true,saved:true});expect(state.api).toHaveBeenCalledWith("/site-startups",expect.objectContaining({name:"New Site",partnerId:12,gateName:"Synthetic Gate"}));
});
it("keeps startup retry IDs stable for the same draft and renews them for changed drafts",async()=>{
 const crypto=await import("expo-crypto");let sequence=0;
 const uuid=vi.spyOn(crypto,"randomUUID").mockImplementation(()=>`11111111-1111-4111-8111-${String(++sequence).padStart(12,"0")}`);
 try{
  mount();await run("startup-site-name","New Site");await draft();state.api.mockRejectedValue(new Error("Temporary failure"));
  await run("create-site-and-start-checkins","create-and-start-checkins");await run("create-site-and-start-checkins","create-and-start-checkins");
  const first=state.api.mock.calls[0][1].operationId;expect(state.api.mock.calls[1][1].operationId).toBe(first);
  await run("startup-site-name","Changed Site");await run("create-site-and-start-checkins","create-and-start-checkins");
  expect(state.api.mock.calls[2][1].operationId).not.toBe(first);expect(state.api.mock.calls[2][1].address).toBe("");
 }finally{uuid.mockRestore();}
});
function mount() { return render(<AskVSurfaceProvider path="/gate/map" controlPaths={["/gate/map"]} title="Map"><Card es={false}/></AskVSurfaceProvider>); }
async function run(id:string,value?:string) { let result:any; await act(async()=> { result=await state.resolve(id,value); }); return result; }
async function draft() { await run("gate-name","Synthetic Gate"); await run("use-my-location"); }
beforeEach(()=> { localStorage.clear(); state.company=5; state.api.mockReset(); state.gps.mockReset(); state.gps.mockResolvedValue({coords:{latitude:35,longitude:-98}}); state.api.mockImplementation(async(path:string)=>path==="/stations"?gate:{stations:[gate]}); });
afterEach(cleanup);
it("awaits actual GPS completion and reports permission/device failure",async()=> { mount(); let finish:any; state.gps.mockImplementation(()=>new Promise(resolve=> {finish=resolve;})); let operation:any; await act(async()=> { operation=state.resolve("use-my-location"); }); expect(operation).toBeInstanceOf(Promise); await act(async()=> { finish({coords:{latitude:35,longitude:-98}}); }); expect(await operation).toMatchObject({ok:true,saved:false,message:expect.stringContaining("35")}); state.gps.mockRejectedValue(new Error("denied")); expect(await run("use-my-location")).toContain("Could not get GPS"); });
it("requires exact review then awaits canonical saved record",async()=> { mount(); await draft(); expect(await run("save-gate","confirmed")).toContain("fresh review"); expect(await run("save-gate")).toContain("Synthetic Gate"); expect(state.api).not.toHaveBeenCalled(); expect(await run("save-gate","confirmed")).toMatchObject({ok:true,saved:true,message:expect.stringContaining("saved and verified")}); expect(state.api.mock.calls.map(c=>c[0])).toEqual(["/stations","/station-management/stations?siteId=42"]); });
it("returns delayed save failure and blocks duplicate create across remount",async()=> { state.api.mockRejectedValue(new Error("Synthetic response lost")); const view=mount(); await draft(); await run("save-gate"); expect(await run("save-gate","confirmed")).toContain("not verified"); await run("save-gate"); await run("save-gate","confirmed"); view.unmount(); mount(); await draft(); await run("save-gate"); await run("save-gate","confirmed"); expect(state.api.mock.calls.filter(c=>c[0]==="/stations")).toHaveLength(1); });
it("rejects canonical mismatch and stale review",async()=> { mount(); await draft(); await run("save-gate"); await run("gate-name","Changed"); expect(await run("save-gate","confirmed")).toContain("fresh review"); await run("gate-name","Synthetic Gate"); state.api.mockImplementation(async(path:string)=>path==="/stations"?gate:{stations:[{...gate,latitude:0}]}); await run("save-gate"); expect(await run("save-gate","confirmed")).toContain("not verified"); });

it("returns completed save through the actual native client intent", async()=> {
  mount(); await draft();
  const intent = (value?:string) => executeAskVClientIntent({name:"focus_control",arguments:{controlId:"save-gate",...(value?{value}:{})}},"/gate/map");
  expect(await intent()).toMatchObject({ok:false,message:expect.stringContaining("Synthetic Gate")});
  let result:any; await act(async()=> {result=await intent("confirmed");});
  expect(result).toMatchObject({ok:true,saved:true,message:expect.stringContaining("saved and verified")});
});

it("does not dispatch when durable pending request cannot be retained",async()=> { mount(); await draft(); await run("save-gate"); const storage=vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("Storage unavailable");}); try { expect(await run("save-gate","confirmed")).toContain("not verified"); expect(state.api).not.toHaveBeenCalled(); } finally {storage.mockRestore();} });
it("invalidates the exact review when active company changes",async()=> { const view=mount(); await draft(); await run("save-gate"); state.company=6; view.rerender(<AskVSurfaceProvider path="/gate/map" controlPaths={["/gate/map"]} title="Map"><Card es={false}/></AskVSurfaceProvider>); expect(await run("save-gate","confirmed")).toContain("fresh review"); expect(state.api).not.toHaveBeenCalled(); });
