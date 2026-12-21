vi.mock("./gate-map-fullscreen-askv",()=>({FullscreenAskV:()=>null}));
import { getGetVendorQueryKey } from "@workspace/api-client-react";
import { readGateSelection } from "@/lib/gate-selection";
import { clearGateSelections, saveGateSelection } from "@/lib/gate-selection";
import { equipmentFixture } from "./equipment/fixture.test-data";
import { act, cleanup, render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const mocks = vi.hoisted(() => ({ read: vi.fn(), points: [] as any[], mapProps: {} as any, mapRenders: 0, constrained: false, equipment: [] as any[] }));
vi.mock("./equipment/client",()=>({equipmentRequest:async()=>({equipment:mocks.equipment,capabilities:{canManage:true}})}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mocks.constrained }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, vendorId: 2, activeMembershipId: 3 } }) }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: mocks.read }));
vi.mock("@/components/mapbox-map", () => ({ MapboxMap: (props: any) => { mocks.mapRenders++; mocks.points = props.points; mocks.mapProps = props; return <div data-testid="coverage-map">Map{props.topControls}{props.bottomControls}</div>; } }));
vi.mock("@/components/work-hub/chrome", () => ({ BrandedInput: (props: any) => <input {...props} />, BrandedSelect: (props: any) => <select {...props} /> }));
vi.mock("./gate-map-activity-panel", () => ({ GateMapActivityPanel: () => <section aria-label="Gate activity">Gate activity</section> }));
import { GateCoverageMap } from "./gate-coverage-map";
it("opens the site list in the shared card body and retains its search while switching views",()=>{
 mocks.read.mockResolvedValue({gates:[],sites:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap activityInMap siteListInMap siteList={<input aria-label="Site search"/>} /></QueryClientProvider>);
 const activity=screen.getByRole('button',{name:'Site Activity'}),locations=screen.getByRole('button',{name:'Site locations'});
 expect(activity.nextElementSibling).toBe(locations);expect(locations.querySelector('svg.lucide-map-pin')).toBeTruthy();
 fireEvent.click(locations);const layer=screen.getByRole('region',{name:'Site locations layer'});
 expect(layer.closest('.gate-map-card-body')).toBeTruthy();fireEvent.change(screen.getByRole('textbox',{name:'Site search'}),{target:{value:'Jones'}});
 fireEvent.click(activity);expect(screen.queryByRole('region',{name:'Site locations layer'})).toBeNull();
 fireEvent.click(locations);expect((screen.getByRole('textbox',{name:'Site search'}) as HTMLInputElement).value).toBe('Jones');
 fireEvent.click(locations);expect(screen.queryByRole('region',{name:'Site locations layer'})).toBeNull();
});
it("switches between activity and the authorized administration form while retaining its draft",async()=>{
 mocks.read.mockImplementation(async(path:string)=>path==='/station-management/sites'?{sites:[{id:12,name:'Authorized site'}]}:path.startsWith('/station-management/stations')?{stations:[]}:{gates:[],sites:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap activityInMap administrationInMap /></QueryClientProvider>);
 const admin=await screen.findByRole('button',{name:'Administrative functions'});
 const activity=screen.getByRole('button',{name:'Site Activity'});
 expect(activity.nextElementSibling).toBe(admin);expect(admin.nextElementSibling).toBe(screen.getByRole('button',{name:'Refresh'}));
 expect(admin.querySelector('svg.lucide-settings2')).toBeTruthy();
 fireEvent.click(admin);
 const layer=screen.getByRole('region',{name:'Administrative functions layer'});
 const field=within(layer).getByLabelText('New Gate Location Name');fireEvent.change(field,{target:{value:'Unsaved gate draft'}});
 fireEvent.click(activity);expect(screen.queryByRole('region',{name:'Administrative functions layer'})).toBeNull();
 fireEvent.click(admin);expect((within(layer).getByLabelText('New Gate Location Name') as HTMLInputElement).value).toBe('Unsaved gate draft');
 fireEvent.click(admin);expect(screen.queryByRole('region',{name:'Administrative functions layer'})).toBeNull();
 expect(mocks.read.mock.calls.some(([,options])=>options?.method==='POST')).toBe(false);
});
it("toggles Site Activity inside the map frame from the SiteCom button beside refresh",()=>{
 mocks.read.mockResolvedValue({gates:[],sites:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap activityInMap /></QueryClientProvider>);
 const toggle=screen.getByRole('button',{name:'Site Activity'});
 expect(toggle.nextElementSibling).toBe(screen.getByRole('button',{name:'Refresh'}));
 expect(toggle.querySelector('svg.lucide-eye')).toBeTruthy();
 expect(screen.queryByRole('region',{name:'Site Activity layer'})).toBeNull();
 fireEvent.click(toggle);
 const layer=screen.getByRole('region',{name:'Site Activity layer'});
 expect(layer.closest('.gate-map-card-body')).toBeTruthy();
 expect(layer.closest('.gate-map-frame')).toBeNull();
 expect(layer.parentElement?.querySelector('.gate-map-base-layer')?.hasAttribute('inert')).toBe(true);
 expect(within(layer).getByText('Gate activity')).toBeTruthy();
 expect(toggle.getAttribute('aria-expanded')).toBe('true');
 fireEvent.click(toggle);expect(screen.queryByRole('region',{name:'Site Activity layer'})).toBeNull();
 fireEvent.click(toggle);fireEvent.click(screen.getByRole('button',{name:'Close Site Activity'}));
 expect(screen.queryByRole('region',{name:'Site Activity layer'})).toBeNull();
});
it("places the copied Gate selector card immediately above the map with a single selector", () => {
  mocks.read.mockImplementation(async () => ({ gates: [], sites: [], staff: [], duties: [] }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <GateCoverageMap showGateSelector showGateSelectorCard />
  </QueryClientProvider>);
  const selectorCard = screen.getByRole("region", { name: "Site | Gate" });
  const mapCard = screen.getByRole("region", { name: "Gate coverage map" });
  expect(selectorCard.nextElementSibling).toBe(mapCard);
  expect(selectorCard.classList.contains("shift-card--selector-only")).toBe(true);
  expect(selectorCard.contains(screen.getByTestId("select-gate-map-location"))).toBe(true);
  expect(mapCard.querySelector('[data-testid="select-gate-map-location"]')).toBeNull();
  const title = screen.getByRole("heading", { name: "Map" });
  const live = screen.getByRole("button", { name: "Live" });
  expect(title.nextElementSibling?.contains(live)).toBe(true);
  expect(live.closest('[aria-label="Coverage time controls"]')).toBeNull();
  const headingRow = title.parentElement;
  expect(headingRow?.contains(screen.getByRole("button", { name: "Day of" }))).toBe(true);
  expect(headingRow?.contains(screen.getByLabelText("Coverage clock"))).toBe(true);
  expect(headingRow?.contains(screen.getByRole("button", { name: "Refresh" }))).toBe(true);
});
it("shows the signed-in person's fresh device fix without duplicating their server marker", async () => {
 let report!: PositionCallback;
 const clearWatch = vi.fn();
 vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: vi.fn(), watchPosition: vi.fn(success => { report = success; return 12; }), clearWatch } });
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],duties:[],staff:[{userId:1,name:"Test Admin",onShift:true,compliance:{color:"green",reasons:[]},fresh:false,location:null,assignment:"Office",locationReason:"no_report"}]});
 const view = render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await screen.findByText("Test Admin");
 act(() => report({timestamp:Date.now(),coords:{latitude:35.5,longitude:-97.2,accuracy:10}} as GeolocationPosition));
 expect(mocks.points.some(point=>point.id==="staff:1")).toBe(false);
 fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));
 fireEvent.click(screen.getByText("All (1)"));
 const personRow = screen.getAllByRole("button", {name:/Test Admin/}).find(button => button.textContent?.includes("Location current"));
 expect(personRow).toBeTruthy();
 expect((personRow as HTMLButtonElement).disabled).toBe(false);
 fireEvent.click(screen.getByRole("button",{name:"Show staff locations"}));
 act(() => report({timestamp:Date.now(),coords:{latitude:35.5,longitude:-97.2,accuracy:10}} as GeolocationPosition));
 expect(mocks.points.filter(point=>point.id==="staff:1")).toHaveLength(1);
 expect(mocks.points.find(point=>point.id==="staff:1")).toMatchObject({latitude:35.5,longitude:-97.2,personMarker:true,imageUrl:"/images/map-people/green.png",fullLabel:"Test Admin"});
 fireEvent.click(screen.getByRole("button",{name:"Hide staff locations"}));
 expect(mocks.points.some(point=>point.id==="staff:1")).toBe(false);
 act(() => report({timestamp:Date.now()-180000,coords:{latitude:35.5,longitude:-97.2,accuracy:10}} as GeolocationPosition));
 expect(mocks.points.some(point=>point.id==="staff:1")).toBe(false);
 view.unmount();
 expect(clearWatch).toHaveBeenCalledWith(12);
});
it("renders the map and roster layout while authorized coverage is still loading",async()=>{
 let resolveCoverage!: (value: any) => void;
 mocks.read.mockImplementation((path:string)=>path.startsWith("/coverage-map")?new Promise(resolve=>{resolveCoverage=resolve;}):path==="/map"?Promise.resolve({gates:[{id:"gate-1",siteId:1,siteName:"Test Site",name:"Main Gate",latitude:32,longitude:-102}]}):Promise.resolve({sites:[]}));
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector/></QueryClientProvider>);
 expect(screen.getByTestId("coverage-map")).toBeTruthy();
 expect(screen.getByText("Staff locations")).toBeTruthy();
 expect(screen.getByText("Gate activity")).toBeTruthy();
 expect(screen.queryByText("Loading coverage details…")).toBeNull();
 expect(screen.queryByText("No app-enabled employees returned.")).toBeNull();
 expect(screen.queryByText("No employees")).toBeNull();
 expect(document.querySelector('[data-group="watch"] summary small')?.textContent).toBe("");
 await waitFor(()=>expect(mocks.points.map(point=>point.id)).toContain("gate:gate-1"));
 expect(mocks.points.find(point=>point.id==="gate:gate-1")?.title).not.toContain("Coverage loading");
 expect(screen.getByRole("option",{name:"Test Site"})).toBeTruthy();
 expect(screen.queryByText("Loading coverage details…")).toBeNull();
 await act(async()=>resolveCoverage({at:new Date().toISOString(),gates:[{id:"gate-1",siteId:1,siteName:"Test Site",name:"Main Gate",latitude:32,longitude:-102}],duties:[],staff:[]}));
 await waitFor(()=>expect(document.querySelector('[data-group="watch"] summary small')?.textContent).toBe("0"));expect(screen.queryByText("No app-enabled employees returned.")).toBeNull();
});
it("lets V reveal a named staff member through the same map selection",async()=>{
 window.history.replaceState({},"","/gate/map?staffUserId=23");
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],duties:[],staff:[{userId:23,name:"Sharon",fresh:true,location:{latitude:32,longitude:-102,capturedAt:new Date().toISOString()},assignment:"Gate",locationReason:"current"}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.mapProps.selectedPointId).toBe("staff:23"));
 expect(mocks.points.map(point=>point.id)).toContain("staff:23");
 expect(document.querySelector("[data-askv-map]")?.getAttribute("data-focus-state")).toBe("loading");
 act(()=>mocks.mapProps.onCameraIdle([-102,32]));
 await waitFor(()=>expect(document.querySelector("[data-askv-map]")?.getAttribute("data-focus-state")).toBe("displayed"));
});
it("reports unavailable staff locations without fabricating a map pin",async()=>{
 window.history.replaceState({},"","/gate/map?staffUserId=23");
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],duties:[],staff:[{userId:23,name:"Sharon",fresh:false,location:null,assignment:"Gate",locationReason:"no_report"}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(document.querySelector("[data-askv-map]")?.getAttribute("data-focus-state")).toBe("unavailable"));
 expect(mocks.points.map(point=>point.id)).not.toContain("staff:23");
});
it("lets V reveal recorded equipment and retains its last-known freshness",async()=>{
 window.history.replaceState({},"",`/gate/map?equipmentId=${equipmentFixture.id}`);
 mocks.equipment=[equipmentFixture];mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.mapProps.selectedPointId).toBe(`equipment:${equipmentFixture.id}`));
 act(()=>mocks.mapProps.onCameraIdle([equipmentFixture.location!.longitude,equipmentFixture.location!.latitude]));
 expect(document.querySelector("[data-askv-map]")?.getAttribute("data-focus-state")).toBe("displayed");
 expect(mocks.points.find(point=>point.id===`equipment:${equipmentFixture.id}`)?.color).toBe("#9ca3af");
 expect(document.getElementById("gate-map-canvas-native-slot")?.dataset.webDetailOpen).toBe("0");
});
it("reveals a group of current staff, fits their locations and closes the picker",async()=>{
 const location={latitude:32,longitude:-102,capturedAt:new Date().toISOString()};
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"g",siteId:1,name:"Gate",siteName:"Site",latitude:30,longitude:-100}],duties:[],staff:[
  {userId:1,name:"Person A",role:"office",fresh:true,location,assignment:"Office",locationReason:"current"},
  {userId:2,name:"Person B",role:"gatekeeper",fresh:true,location:{...location,latitude:33},assignment:"Gate",locationReason:"current"},
  {userId:3,name:"No GPS",fresh:false,location:null,assignment:"",locationReason:"no_report"},
 ]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 const toggle=await screen.findByRole("button",{name:"Reveal Staff"});
 expect(toggle.getAttribute("aria-expanded")).toBe("false");
 expect(mocks.points.filter(point=>point.id.startsWith("staff:"))).toHaveLength(0);
 fireEvent.click(toggle);await waitFor(()=>expect(screen.getByText("All (3)")).toBeTruthy());fireEvent.click(screen.getByRole("button",{name:"Reveal All"}));
 expect(screen.getByRole("button",{name:"Reveal Staff"}).getAttribute("aria-expanded")).toBe("false");
 expect(mocks.mapProps.fitPoints.map((point:any)=>point.id)).toEqual(["staff:1","staff:2"]);expect(mocks.mapProps.fitToData).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));fireEvent.click(screen.getByText("Individuals (3)"));fireEvent.click(screen.getAllByRole("button",{name:/^Person B/}).at(-1)!);
 expect(screen.getByRole("button",{name:"Reveal Staff"}).getAttribute("aria-expanded")).toBe("false");expect(mocks.mapProps).toMatchObject({selectedPointId:"staff:2",center:[-102,33],fitToData:false});
 expect(mocks.points.filter(point=>point.id.startsWith("staff:")).map(point=>point.id)).toEqual(["staff:2"]);
 fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));expect(screen.queryByRole("heading",{name:"Reveal Staff"})).toBeNull();
});
it("starts in Street view and shows site radii without gate-centered circles",async()=>{
 mocks.read.mockResolvedValue({at:new Date().toISOString(),staff:[],duties:[],gates:[
  {id:"east",siteId:1,name:"East",siteName:"Site",linkGroupId:"spur",latitude:32,longitude:-102},
  {id:"west",siteId:2,name:"West",siteName:"Linked site",linkGroupId:"spur",latitude:32.01,longitude:-102},
 ]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 const settings=await screen.findByRole("button",{name:"Map settings"});
 expect(settings.getAttribute("aria-expanded")).toBe("false");
 expect(screen.queryByRole("switch",{name:"Dark Mode"})).toBeNull();
 fireEvent.click(settings);
 expect(settings.getAttribute("aria-expanded")).toBe("true");
 expect(mocks.mapProps.styleKind).toBe("dark");expect(mocks.mapProps.lines).toHaveLength(1);expect(mocks.mapProps.circles).toHaveLength(0);
 expect(screen.getByRole("switch",{name:"Dark Mode"}).getAttribute("aria-checked")).toBe("true");
 expect(mocks.mapProps.className).toContain("is-dark-mode");
 fireEvent.click(screen.getByRole("switch",{name:"Dark Mode"}));expect(mocks.mapProps.styleKind).toBe("street");
 expect(mocks.mapProps.className).not.toContain("is-dark-mode");
 expect(mocks.mapProps.enhancedStreetContrast).toBe(true);
 fireEvent.click(screen.getByRole("switch",{name:"Dark Mode"}));expect(mocks.mapProps.styleKind).toBe("dark");
 fireEvent.click(screen.getByRole("switch",{name:"Links"}));expect(mocks.mapProps.lines).toHaveLength(0);expect(mocks.mapProps.circles).toHaveLength(0);
 fireEvent.click(screen.getByRole("switch",{name:"Street / Satellite"}));expect(mocks.mapProps.styleKind).toBe("satellite");
 fireEvent.click(screen.getByRole("switch",{name:"Links"}));expect(mocks.mapProps.lines).toHaveLength(1);
 fireEvent.click(settings);expect(screen.queryByRole("switch",{name:"Dark Mode"})).toBeNull();
 fireEvent.click(settings);expect(screen.getByRole("switch",{name:"Links"}).getAttribute("aria-checked")).toBe("true");
});
it("keeps on-call contact links usable without GPS and reflects a started shift with no assignment", async()=>{
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],duties:[],staff:[{userId:8,name:"On-call worker",phone:"(432) 555-1234",email:"worker@example.invalid",onCall:true,onShift:true,fresh:false,location:null,assignment:"No active assignment recorded",locationReason:"no_report"}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap /></QueryClientProvider>);
 const call=(await screen.findByText("On Call")).closest("details")!;
 await waitFor(()=>expect(call.querySelector("strong")?.textContent).toBe("On-call worker"));
 fireEvent.click(call.querySelector("summary")!);
 expect(screen.getByRole("link",{name:"(432) 555-1234"}).getAttribute("href")).toBe("tel:4325551234");
 expect(screen.getByRole("link",{name:"worker@example.invalid"}).closest("li")?.getAttribute("data-on-shift")).toBe("true");
 expect(screen.getByRole("button",{name:"On-call worker"}).hasAttribute("disabled")).toBe(true);
 expect(screen.getByText(/No active assignment recorded/)).toBeTruthy();
});
beforeEach(() => { document.documentElement.requestFullscreen = vi.fn().mockResolvedValue(undefined); });
it("does not substitute pane expansion when true fullscreen is denied", async () => {
 document.documentElement.requestFullscreen = vi.fn().mockRejectedValue(new Error('denied'));
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap /></QueryClientProvider>);
 fireEvent.click(await screen.findByRole('button',{name:'Expand map'}));
  await waitFor(()=>expect(document.documentElement.requestFullscreen).toHaveBeenCalledOnce());expect(await screen.findByText(/This browser does not allow true fullscreen/)).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Collapse map'})).toBeNull();
});
afterEach(() => { clearGateSelections(); localStorage.clear(); mocks.equipment=[];mocks.constrained=false; cleanup(); vi.clearAllMocks(); vi.useRealTimers(); window.history.replaceState(null,"","/"); vi.unstubAllGlobals(); });
it("closes the expanded header back action without navigating away",async()=>{
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
 const back=vi.spyOn(window.history,"back");
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap expandedHeader={close=><button onClick={close}>Close expanded map</button>}/></QueryClientProvider>);
 fireEvent.click(await screen.findByRole("button",{name:"Expand map"}));
 fireEvent.click(await screen.findByRole("button",{name:"Close expanded map"}));
 expect(screen.queryByRole("button",{name:"Close expanded map"})).toBeNull();
 expect(screen.getByRole("button",{name:"Expand map"})).toBeTruthy();
 expect(back).not.toHaveBeenCalled();
 back.mockRestore();
});
it("opens the authorized exact pin from a notification link",async()=>{
 const id="00000000-0000-4000-8000-000000000001";window.history.replaceState(null,"",`/gate/map?pinId=${id}&siteId=1`);
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[],pins:[{id,siteId:1,label:"Meeting point",notes:"",latitude:32,longitude:-102,createdAt:new Date().toISOString(),createdById:1}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.mapProps).toMatchObject({selectedPointId:`pin:${id}`,center:[-102,32],fitToData:false}));
 expect(mocks.mapProps.anchoredPopup.pointId).toBe(`pin:${id}`);
 const canvas=document.getElementById("gate-map-canvas-native-slot")!;
 expect(JSON.parse(canvas.dataset.pinDetail!).label).toBe("Meeting point");
 expect(canvas.dataset.webDetailOpen).toBe("0");
 act(()=>window.dispatchEvent(new CustomEvent("gate-native-map-pin-detail",{detail:{action:"edit",pinId:id}})));
 await waitFor(()=>expect(document.getElementById("gate-map-pin-native-slot")?.dataset.pin).toContain("Meeting point"));
});
it("keeps inactive gates selectable but uses a grey marker and an inactive flyout", async () => {
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), staff: [], duties: [], gates: [
    { id: "east", siteId: 1, name: "East Gate", siteName: "Antelope", active: true, latitude: 32, longitude: -102 },
    { id: "north", siteId: 1, name: "North Gate", siteName: "Antelope", active: false, latitude: 32.01, longitude: -102 },
  ] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap showGateSelector /></QueryClientProvider>);
  await screen.findByRole("option", { name: "Antelope | North Gate" });
  const north = mocks.points.find(point => point.id === "gate:north");
  expect(north.color).toBe("#9ca3af");
  expect(north.title).toContain("Inactive");
  expect(mocks.points.find(point => point.id === "gate:east").color).not.toBe("#9ca3af");
  act(() => north.onClick());
  expect(mocks.mapProps.anchoredPopup.content.props.active).toBe(false);
});
it("uses the viewing selector to focus one gate without creating or editing a gate", async () => {
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), staff: [], gates: [
    { id: "a", siteId: 1, name: "North gate", siteName: "Site A", latitude: 31, longitude: -102 },
    { id: "b", siteId: 1, name: "South gate", siteName: "Site A", latitude: 32, longitude: -103 },
    { id: "c", siteId: 2, name: "Main gate", siteName: "Site B", siteLatitude: 33, siteLongitude: -104 },
  ], duties: [] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap showGateSelector /></QueryClientProvider>);
  const selector = await screen.findByTestId("select-gate-map-location");
  expect(screen.getByTestId("gate-gps-indicator").contains(selector)).toBe(true);
  expect(screen.getByTestId("gate-gps-indicator").getAttribute("data-gps-status")).toBe("unavailable");
  expect(screen.queryByText("GPS not evaluated on this map")).toBeNull();
  expect(await screen.findByRole("option", { name: "Site A | South gate" })).toBeTruthy();
  fireEvent.change(selector, { target: { value: "b" } });
  expect(mocks.mapProps).toMatchObject({ selectedPointId: "gate:b", center: [-103, 32], zoom: 16, fitToData: false });
  expect(screen.queryByText("Select a gate on the map")).toBeNull();
  fireEvent.change(selector, { target: { value: "c" } });
  expect(mocks.mapProps.center).toEqual([-104, 33]);
  expect(mocks.mapProps.center).toEqual([-104, 33]);
  fireEvent.change(selector, { target: { value: "" } });
  expect(mocks.mapProps.fitToData).toBe(true);
  expect(mocks.mapProps.selectedPointId).toBeNull();
  expect(mocks.mapProps.fitPoints.map((point:any)=>point.id)).toEqual(["gate:a","gate:b","gate:c"]);
  expect(mocks.read.mock.calls.every(call => call.length === 1 && (call[0] === "/coverage-map" || call[0] === "/map" || call[0] === "/station-management/sites" || call[0] === "/watches" || call[0] === "/selector-options" || /^\/(linked-gates|movements)\?siteId=[12](?:&stationId=[bc])?$/.test(call[0])))).toBe(true);
});
it("centers on current GPS without replacing the chosen gate, then returns to that selection",async()=>{
 const geo=vi.fn((success:PositionCallback)=>success({coords:{latitude:30,longitude:-100}} as GeolocationPosition));
 vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:geo}});
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"a",siteId:1,name:"East",siteName:"Antelope",latitude:32,longitude:-102}],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector/></QueryClientProvider>);
 const select=await screen.findByTestId("select-gate-map-location");await screen.findByRole("option",{name:"Antelope"});fireEvent.change(select,{target:{value:"a"}});
 const me=screen.getByRole("button",{name:"Center on Me"});expect(me.closest(".gate-map-tool-center")).toBeTruthy();
 fireEvent.click(me);expect(mocks.mapProps).toMatchObject({center:[-100,30],selectedPointId:"my-location",fitToData:false});
 expect((select as HTMLSelectElement).value).toBe("a");
 fireEvent.change(select,{target:{value:"a"}});expect(mocks.mapProps).toMatchObject({center:[-102,32],selectedPointId:"gate:a"});
 vi.unstubAllGlobals();
});
it("keeps the camera at the selected gate when GPS access fails",async()=>{
 vi.stubGlobal("navigator",{geolocation:{getCurrentPosition:vi.fn((_success,error)=>error({code:1}))}});
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"a",siteId:1,name:"East",siteName:"Antelope",latitude:32,longitude:-102}],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector/></QueryClientProvider>);
 const select=await screen.findByTestId("select-gate-map-location");await screen.findByRole("option",{name:"Antelope"});fireEvent.change(select,{target:{value:"a"}});
  fireEvent.click(screen.getByRole("button",{name:"Center on Me"}));expect(await screen.findByText("Your location could not be obtained.")).toBeTruthy();
 expect(mocks.mapProps.center).toEqual([-102,32]);expect(mocks.points.some(point=>point.id==="my-location")).toBe(false);vi.unstubAllGlobals();
});
it("keeps stale staff off the map and exposes missing observations without an action", async () => {
  mocks.read.mockResolvedValue({ at: "2026-10-13T15:00:00Z", gates: [], duties: [], staff: [
    { userId: 4, name: "Fresh", fresh: true, assignment: "Gate A", locationReason: "current", location: { latitude: 31, longitude: -102, capturedAt: "2026-10-13T15:00:00Z" } },
    { userId: 5, name: "Stale", fresh: false, assignment: "Gate B", locationReason: "stale_or_inaccurate", location: { latitude: 32, longitude: -103, capturedAt: "2026-10-13T12:00:00Z" } },
    { userId: 6, name: "Missing", fresh: false, assignment: "Gate C", locationReason: "no_report", location: null },
  ] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap /></QueryClientProvider>);
  await screen.findByText("Fresh");
  expect(mocks.points).toEqual([]);
  fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));
  fireEvent.click(screen.getByRole("button",{name:"Show staff locations"}));
  expect(mocks.points.map(point => point.id)).toEqual(["staff:4"]);
  fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));

  expect(mocks.points.map(point => point.id)).toEqual(["staff:4"]);
  expect(screen.getByText(/stale or inaccurate/)).toBeTruthy();
  expect(screen.getByText(/no report/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Day of" }));
  fireEvent.input(screen.getByLabelText("Date and time (Central Time)"), { target: { value: "2026-10-12T10:00" } });
  await waitFor(() => expect(mocks.read).toHaveBeenCalledWith("/coverage-map?at=2026-10-12T15%3A00%3A00.000Z"));
  expect(mocks.read.mock.calls.every(call => call.length === 1)).toBe(true);
});

it("ticks beneath the Live controls without rerendering the map or fetching each second", async () => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-10-28T23:57:01Z"));
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), gates: [], staff: [], duties: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } } });
  await client.prefetchQuery({queryKey:getGetVendorQueryKey(2),queryFn:async()=>({id:2,name:"Fixture vendor"}),staleTime:Infinity});
  await client.prefetchQuery({ queryKey: ["gate-coverage-map", 1, 3, null], queryFn: () => mocks.read("/coverage-map") });
  await client.prefetchQuery({ queryKey: ["gate-map-locations", 1, 3, 2, undefined], queryFn: () => mocks.read("/map"), staleTime: 30000 });
  await client.prefetchQuery({queryKey:["gate-active-watches",1,3,2,undefined],queryFn:async()=>({watches:[]}),staleTime:Infinity});
  await client.prefetchQuery({queryKey:["equipment",1,2,3],queryFn:async()=>({equipment:[],capabilities:{canManage:true}})});
  await client.prefetchQuery({queryKey:["gate-station-management-sites",1,3,2,undefined],queryFn:async()=>({sites:[]}),staleTime:30000});
  await act(async () => {
    render(<QueryClientProvider client={client}><GateCoverageMap /></QueryClientProvider>);
    await vi.advanceTimersByTimeAsync(5);
  });
  const initialReads = mocks.read.mock.calls.length; expect(initialReads).toBeGreaterThanOrEqual(2);
  const renders = mocks.mapRenders;
  const clock = screen.getByLabelText("Coverage clock");
  const titleRow=clock.closest('.gate-map-title-row');
  expect(titleRow?.querySelector('.gate-map-title-live button[aria-pressed="true"]')?.textContent).toBe("Live");
  expect(titleRow?.querySelector('.gate-map-title-refresh button[aria-label="Refresh"]')).toBeTruthy();
  expect(screen.queryByText(/^As of/)).toBeNull();
  expect(screen.queryByLabelText(/Coverage time \(leave blank/)).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(clock.textContent).toBe("10/28/26, 6:57:03 PM CT");
  expect(mocks.mapRenders).toBe(renders);
  expect(mocks.read).toHaveBeenCalledTimes(initialReads);
  await act(async () => { await vi.advanceTimersByTimeAsync(27000); });
  expect(mocks.read.mock.calls.filter(([path])=>path==="/coverage-map")).toHaveLength(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(mocks.read.mock.calls.filter(([path])=>path==="/coverage-map")).toHaveLength(2);
  client.clear();
});
it("groups all app employees, sorts names, and pans to a selected current staff location", async () => {
  const location = { latitude: 31, longitude: -102, capturedAt: new Date().toISOString() };
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), gates: [], duties: [], staff: [
    { userId: 8, name: "Zoe", onWatch: true, onCall: true, fresh: true, assignment: "Site A | Main Gate", locationReason: "current", location },
    { userId: 9, name: "Ben", onCall: true, fresh: true, assignment: "On call", locationReason: "current", location: { ...location, latitude: 32 } },
    { userId: 10, name: "Zach", fresh: true, assignment: "Field ticket", locationReason: "current", location },
    { userId: 11, name: "Amy", fresh: true, assignment: "Field ticket", locationReason: "current", location },
    { userId: 12, name: "Unavailable", fresh: false, assignment: "None", locationReason: "sharing_off", location: null },
  ] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap /></QueryClientProvider>);
  const watch = (await screen.findByText("On Watch")).closest("details")!;
  await waitFor(()=>expect(watch.querySelector("strong")?.textContent).toBe("Zoe"));
  expect(watch.querySelector("strong")?.textContent).toBe("Zoe");
  const others = screen.getByText("Everyone else").closest("details")!;
  fireEvent.click(others.querySelector("summary")!);
  expect([...others.querySelectorAll("strong")].map(row => row.textContent)).toEqual(["Amy", "Unavailable", "Zach"]);
  fireEvent.click(screen.getByRole("button", { name: /^Amy/ }));
  expect(mocks.mapProps).toMatchObject({ selectedPointId: "staff:11", center: [-102, 31], panToSelectedPoint: true, fitToData: false });
  expect((screen.getByRole("button", { name: /^Unavailable/ }) as HTMLButtonElement).disabled).toBe(true);
});
it("adds tracked vehicle hover details without treating routing failure as zero speed or ETA", async () => {
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), gates: [], duties: [], staff: [], vehicles: [
    { runId: "run", latitude: 31, longitude: -102, vehicleLabel: "Truck 24", driverName: "Driver", title: "Water haul", companyName: "Hauler", ticketNumber: "T24", destinationName: "Site A", originName: "Yard", speedMph: null, etaMinutes: null, accuracyMeters: 8, headingDegrees: 90, observedAt: new Date().toISOString() },
  ] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap /></QueryClientProvider>);
  await waitFor(()=>expect(mocks.points[0]?.id).toBe("vehicle:run"));
  expect(mocks.points[0]).toMatchObject({ id: "vehicle:run", popupOnHover: true, popupClassName: "gate-map-vehicle-popup" });
  expect(mocks.points[0].popupHtml).toContain("Yard");
  expect(mocks.points[0].popupHtml).toContain("Not available");
});
it("uses branded on-map controls without coverage filters and preserves refresh and expand", async () => {
  mocks.read.mockResolvedValue({ at: new Date().toISOString(), staff: [], gates: [
    { id: "a", name: "North gate", siteName: "Site A", latitude: 31, longitude: -102 },
    { id: "b", name: "South gate", siteName: "Site A", latitude: 32, longitude: -103 },
  ], duties: [{ id: "d", stationId: "a", name: "Operator", startedAt: new Date().toISOString(), coverage: {} }] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateCoverageMap /></QueryClientProvider>);
  await waitFor(() => expect(mocks.points.map(point => point.id)).toEqual(["gate:a", "gate:b"]));
  expect(screen.queryByRole("button", { name: "Staffed" })).toBeNull();
  expect(screen.queryByRole("button", { name: /^All$/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "No recorded duty" })).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Map settings"}));
  const street = screen.getByRole("switch", { name: "Street / Satellite" });
  expect(street.textContent).toBe("Street");
  expect(street.closest('.gate-map-layer-controls')).toBeTruthy();
  const settings=street.closest('.gate-map-layer-toggles')!;
  expect(Array.from(settings.querySelectorAll('[role="switch"]')).map(control=>control.getAttribute('aria-label'))).toEqual(['Links','Site Locations','Street / Satellite','Dark Mode']);
  expect(mocks.mapProps.customZoomControls).toBe(true);
  expect((screen.getByRole("combobox",{name:"Sort On Call"}) as HTMLSelectElement).value).toBe("nearest");
  expect(street.querySelector("svg")).toBeNull();
  fireEvent.click(street);
  expect(street.textContent).toBe("Satellite");
  expect(mocks.mapProps.styleKind).toBe("satellite");
  expect(street.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(street);
  expect(mocks.mapProps.styleKind).toBe("dark");
  expect(street.getAttribute("aria-checked")).toBe("false");
  expect(screen.queryByRole("button", { name: "Center on Selection" })).toBeNull();
  expect(screen.getByRole("button", { name: "Fit to coverage" }).closest(".gate-map-view-controls")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Expand map" }));
  expect((await screen.findByRole("button", { name: "Collapse map" }))).toBeTruthy();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.getByRole("button", { name: "Expand map" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await waitFor(() => expect(mocks.read.mock.calls.length).toBeGreaterThan(1));
});

it("hides staff by default and toggles all staff without hiding gates or closing Reveal Staff",async()=>{
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"g",siteId:1,name:"Gate",siteName:"Site",latitude:30,longitude:-100}],duties:[],staff:[{userId:1,name:"Worker",fresh:true,location:{latitude:32,longitude:-102,capturedAt:new Date().toISOString()},assignment:"Office",locationReason:"current"}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.points.map(point=>point.id)).toEqual(["gate:g"]));
 fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));

 fireEvent.click(screen.getByRole("button",{name:"Show staff locations"}));
 expect(mocks.points.map(point=>point.id)).toEqual(["gate:g","staff:1"]);
 expect(screen.getByRole("button",{name:"Reveal Staff"}).getAttribute("aria-expanded")).toBe("true");
 fireEvent.click(screen.getByRole("button",{name:"Hide staff locations"}));
 expect(mocks.points.map(point=>point.id)).toEqual(["gate:g"]);
 fireEvent.click(screen.getByText("Individuals (1)"));
 fireEvent.click(screen.getAllByRole("button",{name:/^Worker/}).at(-1)!);
 expect(mocks.mapProps.selectedPointId).toBe("staff:1");
 fireEvent.click(screen.getByRole("button",{name:"Reveal Staff"}));
 fireEvent.click(screen.getByRole("button",{name:"Hide staff locations"}));
 expect(mocks.points.map(point=>point.id)).toEqual(["gate:g"]);expect(mocks.mapProps.selectedPointId).toBeNull();
});

it("uses enter/exit full screen in constrained views and restores the map on exit",async()=>{
 mocks.constrained=true;
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector showGateSelectorCard expandedHeader={close=><button onClick={close}>Leave full screen</button>}/></QueryClientProvider>);
 fireEvent.click(await screen.findByRole("button",{name:"Expand map"}));
 expect((await screen.findByRole("button",{name:"Collapse map"})).closest(".gate-map-fullscreen")).toBeTruthy();
 const map = screen.getByTestId("coverage-map");
 const timeRow = map.closest(".gate-map-frame")?.previousElementSibling as HTMLElement;
 expect(timeRow.classList.contains("gate-map-fullscreen-time-row")).toBe(true);
 expect(within(timeRow).getByRole("button",{name:"Live"})).toBeTruthy();
 expect(within(timeRow).getByRole("button",{name:"Day of"})).toBeTruthy();
 expect(within(timeRow).getByLabelText("Coverage clock")).toBeTruthy();
 expect(within(timeRow).queryByRole("button",{name:"Refresh"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Leave full screen"})).toBeNull();
 expect(mocks.mapProps.height).toBe("100%");
 fireEvent.click(screen.getByRole("button",{name:"Collapse map"}));
 expect(screen.getByRole("button",{name:"Expand map"})).toBeTruthy();
 expect(document.querySelector(".gate-map-fullscreen-time-row")).toBeNull();
 expect(mocks.mapProps.height).toBe("calc(var(--gate-map-height, 420px) * 1.2)");
});
it("uses full screen on iPad even with a wide viewport",async()=>{
 const platform=vi.spyOn(navigator,"platform","get").mockReturnValue("MacIntel");
 const previousTouch=Object.getOwnPropertyDescriptor(navigator,"maxTouchPoints");
 Object.defineProperty(navigator,"maxTouchPoints",{configurable:true,value:5});
 try {
  mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button",{name:"Expand map"}));
  expect((await screen.findByRole("button",{name:"Collapse map"}))).toBeTruthy();
  expect(mocks.mapProps.className).toContain("is-ios-map");
 } finally {platform.mockRestore();if(previousTouch)Object.defineProperty(navigator,"maxTouchPoints",previousTouch);else Reflect.deleteProperty(navigator,"maxTouchPoints");}
});

it("reveals equipment separately, fits its known location, then returns center to selected gates",async()=>{
 mocks.equipment=[equipmentFixture];mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"east",siteId:1,name:"East",siteName:"Site",latitude:31,longitude:-101}],duties:[],staff:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.points.map(p=>p.id)).toEqual(["gate:east"]));
 fireEvent.click(screen.getByRole("button",{name:"Reveal Equipment"}));await screen.findByText("Trailers (1)");
 fireEvent.click(screen.getByRole("button",{name:"Show equipment locations"}));expect(mocks.points.map(p=>p.id)).toEqual(["gate:east",`equipment:${equipmentFixture.id}`]);
 fireEvent.click(screen.getByRole("button",{name:"Reveal In Yard"}));expect(mocks.mapProps.fitPoints.map((p:any)=>p.id)).toEqual([`equipment:${equipmentFixture.id}`]);
 act(()=>mocks.points.find(p=>p.id.startsWith("equipment:")).onClick());expect(mocks.mapProps.selectedPointId).toBe(`equipment:${equipmentFixture.id}`);
 fireEvent.click(screen.getByRole("button",{name:"Fit to coverage"}));expect(mocks.mapProps.selectedPointId).toBeNull();expect(mocks.mapProps.fitPoints.map((p:any)=>p.id)).toEqual(["gate:east"]);
 fireEvent.click(screen.getByRole("button",{name:"Reveal Equipment"}));fireEvent.click(screen.getByRole("button",{name:"Hide equipment locations"}));expect(mocks.points.map(p=>p.id)).toEqual(["gate:east"]);
});
it("shows the map without the loading message while gate coverage is pending",()=>{
 mocks.read.mockReturnValue(new Promise(()=>{}));
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 expect(screen.queryByText("Loading coverage details…")).toBeNull();
 expect(screen.getByTestId("coverage-map")).toBeTruthy();
 expect(screen.queryByText("No mapped locations for this filter")).toBeNull();
});
it.each([true, false])("keeps refresh available without the coverage error row (selector card: %s)", async showGateSelectorCard=>{
 const coverage = vi.fn().mockRejectedValueOnce(new Error("Timed out")).mockResolvedValue({gates:[],staff:[],duties:[]});
 mocks.read.mockImplementation(async path=>path.startsWith("/coverage-map") ? coverage() : {gates:[{id:"known",siteId:1,siteName:"Fixture site",name:"Fixture gate",latitude:35,longitude:-97}],sites:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
  <GateCoverageMap showGateSelector showGateSelectorCard={showGateSelectorCard} />
 </QueryClientProvider>);
 const refresh=screen.getByRole("button",{name:"Refresh"});
 await waitFor(()=>expect((refresh as HTMLButtonElement).disabled).toBe(false));
 expect(screen.queryByText(/Gate coverage could not be loaded/)).toBeNull();
 expect(screen.getByTestId("coverage-map")).toBeTruthy();
 expect(screen.queryByText("No mapped locations for this filter")).toBeNull();
 fireEvent.click(refresh);
 await waitFor(()=>expect(coverage).toHaveBeenCalledTimes(2));
});

it("loads Dashboard selection on Map and persists a newly selected gate for the return", async () => {
 saveGateSelection({userId:1,activeMembershipId:3,vendorId:2},2,"west");
 mocks.read.mockResolvedValue({at:new Date().toISOString(),staff:[],duties:[],gates:[
 {id:"east",siteId:1,name:"East",siteName:"First site",latitude:31,longitude:-101},
 {id:"west",siteId:2,name:"West",siteName:"Second site",latitude:32,longitude:-102}]});
 const view=render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.mapProps.selectedPointId).toBe("gate:west"));
 act(()=>mocks.points.find(point=>point.id==="gate:east").onClick());
 await waitFor(()=>expect(readGateSelection({userId:1,activeMembershipId:3,vendorId:2})).toEqual({siteId:"1",stationId:"east"}));
 view.unmount();
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 await waitFor(()=>expect(mocks.mapProps.selectedPointId).toBe("gate:east"));
});

it("places the embedded site list after gate activity below the map card",async()=>{
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap siteList={<div data-testid="site-list">Site list</div>}/></QueryClientProvider>);
 const activity=await screen.findByRole("region",{name:"Gate activity"});
 const list=screen.getByTestId("site-list");
 expect(screen.getByRole("region",{name:"Gate coverage map"}).contains(list)).toBe(false);
 expect(activity.compareDocumentPosition(list)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(screen.queryByText("Guide map and log")).toBeNull();
});

it("keeps Gate activity outside the dedicated Map card when a gate is selected", async () => {
  window.history.replaceState({}, "", "/gate/map?stationId=west");
  mocks.read.mockResolvedValue({
    at: new Date().toISOString(), staff: [], duties: [],
    gates: [{ id: "west", siteId: 1, name: "West", siteName: "Lease", latitude: 32, longitude: -102 }],
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <GateCoverageMap showGateSelector showActivityFooter={false} />
  </QueryClientProvider>);
  const activity = await screen.findByRole("region", { name: "Gate activity" });
  const map = screen.getByRole("region", { name: "Gate coverage map" });
  expect(map.contains(activity)).toBe(false);
  expect(map.compareDocumentPosition(activity)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole("link", { name: /recorded log/i })).toBeNull();
  expect(mocks.read.mock.calls.some(([path]) => String(path).startsWith("/movements"))).toBe(false);
});

it("offers directions from web map gestures and reserves gate placement for Drop Gate", async () => {
 vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: (success: PositionCallback) => success({
   coords: { latitude: 30.5, longitude: -101.5 }, timestamp: Date.now(),
 } as GeolocationPosition) } });
 const snapshot = { sites: [{id:1,name:"Synthetic site"}], at:new Date().toISOString(),staff:[],duties:[],gates:[] };
 let pins: Array<Record<string, unknown>> = [];
 mocks.read.mockImplementation(async (path, body) => {
   if (path === "/map-pins") {
     const pin = { ...body, createdAt:snapshot.at, createdById:1 };
     pins = [pin];
     return { pin };
   }
   if (path.endsWith("/removal")) pins = [];
   return { ...snapshot, pins };
 });
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector showGateSelectorCard /></QueryClientProvider>);
 const dropGate = await screen.findByRole("button", {name:"Drop Gate"});
 act(() => mocks.mapProps.onMapClick(32, -102));
 expect(mocks.mapProps.anchoredPopup.coordinates).toEqual({latitude:32,longitude:-102});
 expect(mocks.mapProps.anchoredPopup.closeButton).toBe(false);
 expect(screen.queryByText("Create Gate Here")).toBeNull();
 act(() => mocks.mapProps.onMapContext(31.5, -101.5));
 expect(mocks.mapProps.anchoredPopup.coordinates).toEqual({latitude:31.5,longitude:-101.5});
 const directions = render(mocks.mapProps.anchoredPopup.content);
 const directionsTitle = directions.getByRole("heading",{name:"Get Directions"});
 expect(directionsTitle.closest("details")).toBeNull();
 expect(directions.getByText("Lat 31.500000 · Long -101.500000")).toBeTruthy();
 expect(directions.getByText("Straight-line distance: 69.1 mi")).toBeTruthy();
 expect(directions.getByRole("link",{name:"Google Maps"}).getAttribute("href")).toContain("destination=31.5%2C-101.5");
 expect(directions.getByRole("link",{name:"Apple Maps"}).getAttribute("href")).toContain("daddr=31.5%2C-101.5");
 fireEvent.click(directions.getByRole("button", {name:"Save location"}));
 directions.unmount();
 const pinForm = await screen.findByLabelText("Label");
 expect(pinForm).toBe(document.activeElement);
 expect(screen.getByLabelText("Latitude")).toHaveProperty("value", "31.500000");
 expect(screen.getByLabelText("Longitude")).toHaveProperty("value", "-101.500000");
 fireEvent.change(pinForm, {target:{value:"Meeting point"}});
 fireEvent.click(screen.getByRole("button", {name:"Save Pin"}));
 await waitFor(() => expect(mocks.mapProps.anchoredPopup?.pointId).toMatch(/^pin:/));
 const pinId = mocks.mapProps.anchoredPopup.pointId.slice(4);
 expect(mocks.mapProps.anchoredPopup.closeButton).toBe(false);
 const savedPopup = render(<QueryClientProvider client={new QueryClient()}>{mocks.mapProps.anchoredPopup.content}</QueryClientProvider>);
 expect(savedPopup.getByRole("heading", {name:"Meeting point"})).toBeTruthy();
 expect(savedPopup.queryByRole("button", {name:"Save location"})).toBeNull();
 fireEvent.click(savedPopup.getByRole("button", {name:"Remove pin"}));
 await waitFor(() => expect(mocks.points.some(point => point.id === `pin:${pinId}`)).toBe(false));
 expect(mocks.read).toHaveBeenCalledWith(`/map-pins/${pinId}/removal`, {removed:true});
 savedPopup.unmount();
 fireEvent.click(dropGate);
 act(() => mocks.mapProps.onMapContext(32, -102));
 expect(screen.queryByText("Create Gate Here")).toBeNull();
 act(() => mocks.mapProps.onMapClick(32, -102));
 expect(await screen.findByText("Create Gate Here")).toBeTruthy();
});

it("requires Drop Gate on iOS and lets placement be cancelled without creating a gate", async () => {
 window.history.replaceState({}, "", "/mapping?gateDevice=ios");
 mocks.read.mockResolvedValue({ sites: [{id:1,name:"Synthetic site"}], at:new Date().toISOString(),staff:[],duties:[],gates:[] });
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap/></QueryClientProvider>);
 const button = await screen.findByRole("button", {name:"Drop Gate"});
 expect(mocks.mapProps.onMapContext).toBeUndefined();
 expect(mocks.mapProps.onMapClick).toBeUndefined();
 fireEvent.click(button);
 expect(button.getAttribute("aria-pressed")).toBe("true");
 expect(typeof mocks.mapProps.onMapClick).toBe("function");
 fireEvent.click(screen.getByRole("button",{name:"Cancel"}));
 expect(mocks.mapProps.onMapClick).toBeUndefined();
 expect(mocks.read.mock.calls.every(call => !call[1]?.method || call[1].method === "GET")).toBe(true);
 window.history.replaceState({}, "", "/");
});

it("maps active and inactive named site destinations without requiring secured gates", async () => {
  mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[{id:"main",siteId:10,siteName:"Test Site",name:"Main Gate",latitude:35,longitude:-97,topology:{kind:"independent",area:"",parentGateId:null,parallelGateId:null,destinations:[{id:"storage",name:"Storage",gateId:null,latitude:35.1,longitude:-97.1},{id:"old",name:"Old storage",gateId:null,latitude:35.2,longitude:-97.2,active:false}]}}],staff:[],duties:[]});
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap /></QueryClientProvider>);
  await waitFor(() => expect(mocks.points.find(point => point.id==="destination:10:storage")).toMatchObject({latitude:35.1,longitude:-97.1,title:"Storage"}));
  expect(mocks.points.find(point => point.id==="destination:10:old")).toMatchObject({title:"Old storage",color:"#9ca3af"});
});


it("does not invent stationary or duration facts for a device without motion metadata",async()=>{
 const fix={latitude:35.5,longitude:-97.5,capturedAt:new Date().toISOString()};
 mocks.read.mockResolvedValue({at:new Date().toISOString(),gates:[],duties:[],staff:[{userId:8,name:"Device worker",fresh:true,location:fix,locationReason:"current",assignment:"Office",deviceLocations:[{deviceId:"phone",deviceName:"iPhone",location:fix,fresh:true,locationReason:"current"}]}]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap showGateSelector showGateSelectorCard /></QueryClientProvider>);
 fireEvent.click(await screen.findByText("Device worker · iPhone"));
 await waitFor(()=>expect(mocks.points.some(point=>point.id==="staff:app:8:device:phone")).toBe(true));
 const label=mocks.points.find(point=>point.id==="staff:app:8:device:phone").fullLabel;
 expect(label).not.toContain("Stationary");
 expect(label).not.toContain("Time on location:");
 expect(label).toContain("Current location: 35.50000, -97.50000");
});

it("keeps map controls usable during a pending coverage refresh", async () => {
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 mocks.read.mockResolvedValue({gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={client}><GateCoverageMap /></QueryClientProvider>);
 await waitFor(()=>expect(client.isFetching()).toBe(0));
 let finish!:()=>void;
 mocks.read.mockImplementation(()=>new Promise(resolve=>{finish=()=>resolve({gates:[],staff:[],duties:[]});}));
 fireEvent.click(screen.getByRole("button",{name:"Refresh"}));
 await waitFor(()=>expect(client.isFetching()).toBeGreaterThan(0));
 expect((screen.getByRole("button",{name:"Refresh"}) as HTMLButtonElement).disabled).toBe(false);
 fireEvent.click(screen.getByRole("button",{name:"Map settings"}));
 expect(screen.getByRole("switch",{name:"Street / Satellite"})).toBeTruthy();
 await act(async()=>finish());
});

it("keeps an opened gate card through hover leave and repeat events without remounting",async()=>{
 mocks.read.mockResolvedValue({gates:[{id:"gate",siteId:1,name:"Main",siteName:"Site",latitude:35,longitude:-97}],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap embedded /></QueryClientProvider>);
 await waitFor(()=>expect(mocks.points.some(p=>p.id==="gate:gate")).toBe(true));
 act(()=>mocks.points.find(p=>p.id==="gate:gate").onHover());
 const first=mocks.mapProps.anchoredPopup.content.key;
 act(()=>mocks.points.find(p=>p.id==="gate:gate").onLeave());
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,350));});
 expect(mocks.mapProps.anchoredPopup.pointId).toBe("gate:gate");
 act(()=>mocks.points.find(p=>p.id==="gate:gate").onHover());
 expect(mocks.mapProps.anchoredPopup.content.key).toBe(first);
 expect(mocks.mapProps.anchoredPopup.content.props.action).toBeUndefined();
});

it("keeps the original Drop Gate control left of Center on Me without waiting for management data",async()=>{
 mocks.read.mockResolvedValue({sites:[],gates:[],staff:[],duties:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCoverageMap embedded showGateSelector/></QueryClientProvider>);
 const drop=await screen.findByRole("button",{name:"Drop Gate"});
 expect(drop.nextElementSibling).toBe(screen.getByRole("button",{name:"Center on Me"}));
 expect(screen.queryByRole("button",{name:"Create Gate"})).toBeNull();
 fireEvent.click(drop);
 act(()=>mocks.mapProps.onMapClick(35.2,-97.4));
 expect(await screen.findByText("Create Gate Here")).toBeTruthy();
});
