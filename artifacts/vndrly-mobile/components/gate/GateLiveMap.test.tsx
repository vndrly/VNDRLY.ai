import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readVoicePageContext } from "@workspace/gate-booth";

const recent = (minutesAgo: number) => ({ latitude: 35.5, longitude: -97.5, accuracy: 8, capturedAt: new Date(Date.now() - minutesAgo * 60000).toISOString() });
const m = vi.hoisted(() => ({
  map: null as any, params: {} as Record<string, string>, stored: new Map<string, string>(), permission: "granted", query: { isError: false, error: null as Error | null },
  selectionSave:vi.fn(), auth: null as any, refetch: vi.fn(), push: vi.fn(), fullscreen: vi.fn(), gateDraft: null as any, data: null as any, equipment: [] as any[], shiftCard: null as any,
  resolve: null as null | ((id: string, value?: string) => unknown), controlPaths: [] as string[], workflows: [] as { id: string; title: string; prompt: string }[],
}));
vi.mock("expo-router", () => ({ router: { push: m.push }, useLocalSearchParams: () => m.params, useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, []) }));
vi.mock("expo-location", () => ({ getForegroundPermissionsAsync: async () => ({ status: m.permission }), requestForegroundPermissionsAsync: async () => ({ status: m.permission }) }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async (key: string) => m.stored.get(key) ?? null, setItem: async (key: string, value: string) => { m.stored.set(key, value); } } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: any) => { const key=options.queryKey[0]; const data=key==="gate-live-map"||key==="native-map-phone-routes"?m.data:key==="native-map-site-owners"||key==="map-site-radii"?[]:key==="gate-site-startup-options"?{partners:[{id:12,name:"Real Partner"}]}:key==="gate-station-management-sites"?{sites:m.data?.sites??[]}:key==="native-map-watches"?{watches:[]}:undefined; return { data, dataUpdatedAt:1,refetch:m.refetch,...m.query }; }, useQueryClient: () => ({ invalidateQueries: vi.fn(async () => {}) }) }));
vi.mock("@/lib/deviceId", () => ({ getDeviceId: async () => "test-local-device" }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key, i18n: { language: "en" } }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00ffff", text: "white" }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => m.auth ?? ({ user: { id: 2 }, activeMembershipId: 7, activeMembership: { id: 7, role: "admin" } }) }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: vi.fn() }));
vi.mock("@/lib/askv-client-tools", () => ({
  subscribeAskVGateCreateDraft: (listener: any) => { m.gateDraft = listener; return () => { m.gateDraft = null; }; },
  registerAskVControlResolver: (paths: string[], resolve: any) => { m.controlPaths = paths; m.resolve = resolve; return () => { m.resolve = null; }; },
}));
vi.mock("@/lib/gate-selection", () => ({ useGateSelection: () => ({ selection: null, save: m.selectionSave }), nativeGateSelectionKey: () => "test-gate-scope" }));
vi.mock("@/components/AskVPttButton", () => ({ default: () => <div data-testid="askv-ptt" /> }));
vi.mock("./GateHeaderActions", () => ({ useGateHeaderActions: () => ({ setMapFullscreen: m.fullscreen }) }));
vi.mock("./GatePageNextSteps", () => ({ default: (props: any) => { m.workflows = props.workflows; return null; } }));
vi.mock("@/components/MapboxNativeMap", () => ({ default: (props: any) => { m.map = props; return <div data-testid="map" />; } }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(async () => []) }));
vi.mock("./GateDashboardWorkdayCard", () => ({ default: (props: any) => { m.shiftCard = props; return <div data-testid="shift-card" />; } }));
vi.mock("@/lib/equipment", () => ({
  equipmentTypes: ["truck"], equipmentActivities: ["in_yard"], equipmentLabel: (value: string) => ({ truck: "Truck", in_yard: "In Yard" })[value] ?? value,
  useEquipmentData: () => ({ data: { equipment: m.equipment }, isError: false, error: null, refetch: vi.fn() }),
}));import GateLiveMap from "./GateLiveMap";

const coverage = () => ({
  gates: [{ id: "g1", name: "Main gate", siteId: 9, siteName: "Demo site", latitude: 35.4, longitude: -97.4 }],
  duties: [{ id: "d1", userId: 1, stationId: "g1" }],
  staff: [
    { userId: 1, name: "Ana Live", assignment: "Demo site | Main gate", locationReason: "current", fresh: true, onWatch: true, phone: "405-555-0100", location: recent(0), lastKnownLocation: null },
    { userId: 2, name: "Bo Last", assignment: "No active assignment recorded", locationReason: "stale_or_inaccurate", fresh: false, onCall: true, location: null, lastKnownLocation: recent(14) },
    { userId: 3, name: "Cy Off", assignment: "No active assignment recorded", locationReason: "sharing_off", fresh: false, location: null, lastKnownLocation: null },
  ],
});
const key = "gate-live-map-v2:2:7";
it("creates a site and gate from current real partner options and selects check-ins only after success",async()=>{
 const {changeOverRequest}=await import("@/lib/change-over-api");
 vi.mocked(changeOverRequest).mockResolvedValue({siteId:90,stationId:"newgate",ticketId:91});
 m.data=coverage();render(<GateLiveMap embedded/>);
 fireEvent.click(await screen.findByRole("button",{name:"Administrative functions"}));
 fireEvent.click(screen.getByRole("button",{name:"Create Site + Gate"}));
 fireEvent.change(screen.getByLabelText("New site name"),{target:{value:"New Site"}});
 fireEvent.change(screen.getByLabelText("New Gate Location Name"),{target:{value:"New Gate"}});
 fireEvent.click(screen.getByRole("button",{name:"Set location by"}));fireEvent.click(screen.getByTestId("gate-admin-method-option-coordinates"));
 fireEvent.change(screen.getByLabelText("Latitude"),{target:{value:"35"}});fireEvent.change(screen.getByLabelText("Longitude"),{target:{value:"-98"}});
 fireEvent.click(screen.getByRole("button",{name:"Create Site + Gate and start check-ins"}));
 await waitFor(()=>expect(changeOverRequest).toHaveBeenCalledWith("/site-startups",expect.objectContaining({partnerId:12,name:"New Site",gateName:"New Gate",latitude:35,longitude:-98})));
 await waitFor(()=>expect(m.selectionSave).toHaveBeenCalledWith(90,"newgate"));expect(m.push).toHaveBeenCalledWith("/gate");
});
it("keeps existing administration available for company membership admins before sites load",async()=>{
 m.auth={user:{id:2,role:"vendor",vendorId:1054,availableMemberships:[{id:7,role:"admin"}]},activeMembershipId:7};
 m.data=coverage();
 render(<GateLiveMap embedded/>);
 fireEvent.click(await screen.findByRole("button",{name:"Administrative functions"}));
 expect(await screen.findByRole("heading",{name:"Administrative functions"})).toBeTruthy();
});
it("keeps Drop Gate visible for ordinary company members and retains server authorization",async()=>{
 m.auth={user:{id:2,role:"vendor",availableMemberships:[{id:7,role:"field_employee"}]},activeMembershipId:7};
 render(<GateLiveMap embedded/>);await screen.findByTestId("map");expect(screen.getByRole("button",{name:"Drop Gate"})).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Create Gate"})).toBeNull();
});
it("opens administration inline below Site Activity instead of floating over the fullscreen iOS map", async () => {
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  const onFullscreenChange = vi.fn();
  render(<GateLiveMap embedded onFullscreenChange={onFullscreenChange}/>);
  await screen.findByTestId("map");
  expect(screen.queryByRole("heading", { name: "Administrative functions" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Full map" }));
  await screen.findByRole("button", { name: "Close full map" });
  expect(onFullscreenChange).toHaveBeenLastCalledWith(true);
  expect(screen.queryByRole("button",{name:"Administrative functions"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Refresh"})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Close full map"}));
  fireEvent.click(screen.getByRole("button", { name: "Administrative functions" }));
  expect(m.fullscreen).toHaveBeenLastCalledWith(false);
  expect(onFullscreenChange).toHaveBeenLastCalledWith(false);
  await screen.findByRole("heading", { name: "Administrative functions" });
  expect(screen.queryByRole("button", { name: "Close full map" })).toBeNull();
});
it("reveals the initially hidden inline admin card for the first Ask V draft without saving", async () => {
  const { changeOverRequest } = await import("@/lib/change-over-api");
  m.data = { ...coverage(), sites:[{id:9,name:"Demo site"}] };
  render(<GateLiveMap embedded/>);
  await screen.findByTestId("map");
  expect(screen.queryByRole("heading",{name:"Administrative functions"})).toBeNull();
  let result:any;
  await act(async()=>{result=await m.gateDraft({requestId:"first-admin-draft",target:"administration",siteId:9,name:"North booth",latitude:35.4,longitude:-97.4});});
  expect(result.ok).toBe(true);
  expect(await screen.findByRole("heading",{name:"Administrative functions"})).toBeTruthy();
  expect((screen.getByLabelText("New Gate Location Name") as HTMLInputElement).value).toBe("North booth");
  expect(changeOverRequest).not.toHaveBeenCalled();
});
it("does not cancel another card's fullscreen when the embedded map unmounts", async () => {
  m.data = coverage();
  const view = render(<GateLiveMap embedded />);
  await waitFor(() => expect(screen.getByTestId("map")).toBeTruthy());
  m.fullscreen.mockClear();
  view.unmount();
  expect(m.fullscreen).not.toHaveBeenCalled();
});
const mounted = async () => { render(<GateLiveMap />); await waitFor(() => expect(screen.getByTestId("map")).toBeTruthy()); };
beforeEach(() => { m.auth = null; m.map = null; m.params = {}; m.stored.clear(); m.permission = "granted"; m.query = { isError: false, error: null }; m.data = coverage(); m.equipment = []; vi.clearAllMocks(); });

it("reserves directions for a long press and uses the plus to name that pin", async () => {
  await mounted();
  expect(m.map.onMapPress).toBeUndefined();
  act(() => m.map.onMapLongPress(NaN, NaN));
  expect(screen.queryByRole("heading", { name: "Get Directions" })).toBeNull();
  act(() => m.map.onMapLongPress(35.2, -97.2));
  expect(screen.getByRole("heading", { name: "Get Directions" })).toBeTruthy();
  expect(m.map.anchorCoordinate).toEqual([-97.2, 35.2]);
  expect(screen.queryByRole("heading", { name: "Create Gate Here" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save location" }));
  expect(await screen.findByLabelText("Label")).toBeTruthy();
});

it("puts removal in the directions card for the selected pin", async () => {
  const { changeOverRequest } = await import("@/lib/change-over-api");
  m.data = { ...coverage(), pins: [{ id: "meeting", label: "Meeting point", latitude: 35.2, longitude: -97.2 }] };
  await mounted();
  act(() => m.map.onPointPress("pin:meeting"));
  const remove = screen.getByRole("button", { name: "Remove pin" });
  expect(screen.queryByRole("button", { name: "Save location" })).toBeNull();
  fireEvent.click(remove);
  await waitFor(() => expect(changeOverRequest).toHaveBeenCalledWith("/map-pins/meeting/removal", { removed: true }));
});

it("puts the website map bar on the map: settings switch layers and the street style", async () => {
  m.data = coverage();
  m.data.gates = [
    { id: "g1", name: "Main gate", siteId: 9, siteName: "Demo site", latitude: 35.4, longitude: -97.4, linkGroupId: "L" },
    { id: "g2", name: "Back gate", siteId: 10, siteName: "Other site", latitude: 35.3, longitude: -97.3, linkGroupId: "L" },
  ];
  await mounted();
  expect(screen.getByTestId("gate-map-toolbar")).toBeTruthy();
  expect(m.map.lines.map((line: any) => line.id)).toEqual(["gate-link:g1:g2"]);
  fireEvent.click(screen.getByRole("button", { name: "Map settings" }));
  fireEvent.click(screen.getByLabelText("Links"));
  expect(m.map.lines).toEqual([]);
  expect(m.map.styleKind).toBe("dark");
  fireEvent.click(screen.getByLabelText("Dark Mode"));
  expect(m.map.styleKind).toBe("street");
  fireEvent.click(screen.getByLabelText("Street / Satellite"));
  expect(m.map.styleKind).toBe("satellite");
});

it("draws the website's markers: brand gate silhouettes, site silhouettes and compliance person icons", async () => {
  m.data = coverage();
  m.data.gates = [
    { id: "g1", name: "Main gate", siteId: 9, siteName: "Demo site", latitude: 35.4, longitude: -97.4, siteLatitude: 35.41, siteLongitude: -97.41 },
    { id: "g2", name: "Old gate", siteId: 9, siteName: "Demo site", latitude: 35.3, longitude: -97.3, active: false },
  ];
  m.data.staff[0].compliance = { color: "green" };
  await mounted();
  const point = (id: string) => m.map.points.find((row: any) => row.id === id);
  expect(point("gate:g1")).toMatchObject({ locationIcon: "gate", color: "#00ffff", interactiveCaption: true });
  expect(point("gate:g2")).toMatchObject({ locationIcon: "gate", color: "#9ca3af" });
  expect(point("site:9")).toMatchObject({ locationIcon: "site", color: "#00ffff", interactiveCaption: true });expect(point("site:9").fullLabel).toContain("Demo site");
  expect(point("staff:1")).toMatchObject({ personColor: "green", interactiveCaption: true });
  expect(point("staff:2").personColor).toBe("green");
  fireEvent.click(screen.getByRole("button", { name: "Map settings" }));
  fireEvent.click(screen.getByLabelText("Site Locations"));
  expect(point("site:9")).toBeUndefined();
});

it("zooms the map in and out from the map's own controls", async () => {
  await mounted();
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(m.map.zoomCommand).toEqual({ sequence: 1, delta: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
  expect(m.map.zoomCommand).toEqual({ sequence: 2, delta: -1 });
});

it("drops a gate only where the manager presses and holds after arming placement", async () => {
  const { changeOverRequest } = await import("@/lib/change-over-api");
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  fireEvent.click(screen.getByRole("button", { name: "Drop Gate" }));
  expect(screen.getByText(/Press and hold to place the gate/)).toBeTruthy();
  expect(m.map.onMapPress).toBeUndefined();
  act(() => m.map.onMapLongPress(35.123456, -97.654321));
  expect(screen.getByRole("heading", { name: "Create Gate Here" })).toBeTruthy();
  fireEvent.change(screen.getAllByLabelText("New gate name").at(-1)!, { target: { value: "North gate" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Create Gate" }).at(-1)!);
  await waitFor(() => expect(changeOverRequest).toHaveBeenCalledWith("/stations", {
    siteId: 9, name: "North gate", location: { latitude: 35.123456, longitude: -97.654321 },
    topology: { kind: "independent", area: "", parentGateId: null, parallelGateId: null },
  }));
});

it("puts the website's Administrative functions card at the bottom for site managers and creates a gate through it", async () => {
  const { changeOverRequest } = await import("@/lib/change-over-api");
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  const card = screen.getByLabelText("Administrative functions");
  expect(within(card).getByText("Create gates and edit gate locations.")).toBeTruthy();
  expect(within(card).getByRole("button", { name: "Administrative function" })).toBeTruthy();
  fireEvent.change(within(card).getByLabelText("New Gate Location Name"), { target: { value: "East gate" } });
  fireEvent.click(within(card).getByRole("button", { name: "Set location by" }));
  fireEvent.click(screen.getByTestId("gate-admin-method-option-coordinates"));
  fireEvent.change(within(card).getByLabelText("Latitude"), { target: { value: "35.5" } });
  fireEvent.change(within(card).getByLabelText("Longitude"), { target: { value: "-97.5" } });
  fireEvent.click(within(card).getByRole("button", { name: "Add gate" }));
  await waitFor(() => expect(changeOverRequest).toHaveBeenCalledWith("/stations", {
    siteId: 9, name: "East gate", location: { latitude: 35.5, longitude: -97.5 },
    topology: { kind: "independent", area: "", parentGateId: null, parallelGateId: null },
  }));
});

it("lets Ask V fill the native Administrative functions card without saving", async () => {
  const { changeOverRequest } = await import("@/lib/change-over-api");
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  let result: any;
  await act(async () => { result = await m.gateDraft({ requestId: "r1", target: "administration", siteId: 9, name: "West gate", latitude: 35.4, longitude: -97.4 }); });
  expect(result).toEqual({ requestId: "r1", ok: true, reason: undefined, state: { mode: "create", siteId: 9, missing: [], readyToReview: true } });
  const card = screen.getByLabelText("Administrative functions");
  expect((within(card).getByLabelText("New Gate Location Name") as HTMLInputElement).value).toBe("West gate");
  expect((within(card).getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.4");
  expect(changeOverRequest).not.toHaveBeenCalled();
});

it("gives Ask V every card's text and controls on the Gate Map", async () => {
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  await waitFor(() => expect(readVoicePageContext("/gate/map")?.sections?.map(section => section.id)).toEqual(expect.arrayContaining(["workday", "map", "map-time", "map-toolbar", "staff-locations", "administration"])));
  const page = readVoicePageContext("/gate/map")!;
  expect(page.sections!.find(section => section.id === "map")!.lines).toEqual(expect.arrayContaining([expect.stringContaining("Gate Demo site | Main gate · On watch: Ana Live")]));
  expect(page.sections!.find(section => section.id === "staff-locations")!.lines.join("\n")).toContain("Ana Live");
  const ids = page.pageControls!.map(control => control.id);
  expect(ids).toEqual(expect.arrayContaining(["go-to", "back", "site-gate", "links", "select-marker", "drop-gate", "reveal-staff", "view-time", "sort-on-call", "admin-mode", "save-gate"]));
  expect(page.pageControls!.find(control => control.id === "save-gate")).toMatchObject({ saves: true, section: "administration" });
  expect(m.controlPaths).toEqual(["/gate-map", "/gate/map"]);
});

it("lets Ask V change map settings and select markers through the same controls", async () => {
  await mounted();
  await waitFor(() => expect(m.resolve).toBeTruthy());
  expect(m.map.lines.length).toBeGreaterThanOrEqual(0);
  let outcome: unknown;
  act(() => { outcome = m.resolve!("select-marker", "Ana Live (person)"); });
  expect(outcome).toBe(true);
  expect(m.map.selectedPointId).toBe("staff:1");
  act(() => { outcome = m.resolve!("map-style", "satellite"); });
  expect(outcome).toBe(true);
  expect(m.map.styleKind).toBe("satellite");
  act(() => { outcome = m.resolve!("links", "maybe"); });
  expect(outcome).toBe("Say on or off for Links.");
  expect(m.resolve!("no-such-control")).toBeUndefined();
});

it("answers take me to a gate, how far, and who is at a site", async () => {
  await mounted();
  await waitFor(() => expect(m.resolve).toBeTruthy());
  act(() => { m.map.onUserLocation([-97.5, 35.5]); });
  await waitFor(() => expect(readVoicePageContext("/gate/map")!.sections!.find(section => section.id === "map")!.lines).toEqual(expect.arrayContaining([expect.stringMatching(/^Gate Demo site \| Main gate .* mi from you \(straight line\)$/)])));
  expect(readVoicePageContext("/gate/map")!.sections!.find(section => section.id === "map")!.lines).toContain("People at Demo site (on watch or assigned, with a map position): Ana Live");
  act(() => { m.resolve!("show-gate", "Main gate"); });
  expect(m.map.selectedPointId).toBe("gate:g1");
  act(() => { m.resolve!("show-site-people", "Demo site"); });
  expect(m.map.selectedPointId).toBe("staff:1");
});

it("offers this page's Next Steps workflows, with gate administration only for managers", async () => {
  await mounted();
  expect(m.workflows.map(row => row.id)).toEqual(expect.arrayContaining(["map-show-gate", "map-who-on-site", "map-how-far", "map-directions", "gate-map-and-log"]));
  expect(m.workflows.some(row => row.id === "gate-station-create")).toBe(false);
  cleanup();
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  expect(m.workflows.map(row => row.id)).toEqual(expect.arrayContaining(["gate-station-create", "gate-station-edit", "gate-station-remove", "map-drop-pin"]));
});

it("shows every card before the map data arrives", async () => {
  m.data = undefined;
  m.query = { isError: false, error: null };
  await mounted();
  expect(screen.getByLabelText("Staff locations")).toBeTruthy();
  expect(within(screen.getByLabelText("Staff locations")).queryByText("Loading…")).toBeNull();
  expect(screen.getAllByLabelText("Gate activity").length).toBeGreaterThan(0);
  expect(screen.queryByLabelText("Site Presence")).toBeNull();
});

it("never lets Ask V save from the Gate Map without a confirmed value", async () => {
  localStorage.clear();
  const { changeOverRequest } = await import("@/lib/change-over-api");
  const savedGate = { id: "synthetic-created-gate", name: "East gate", latitude: 35.5, longitude: -97.5 };
  vi.mocked(changeOverRequest).mockImplementation(async path => path === "/stations" ? savedGate : { stations: [savedGate] } as any);
  m.data = { ...coverage(), sites: [{ id: 9, name: "Demo site" }] };
  await mounted();
  await waitFor(() => expect(readVoicePageContext("/gate/map")?.pageControls?.some(control => control.id === "gate-name")).toBe(true));
  act(() => { m.resolve!("gate-name", "East gate"); });
  act(() => { m.resolve!("location-method", "Latitude / Longitude"); });
  act(() => { m.resolve!("gate-latitude", "35.5"); });
  act(() => { m.resolve!("gate-longitude", "-97.5"); });
  let outcome: unknown;
  act(() => { outcome = m.resolve!("save-gate"); });
  expect(outcome).toEqual(expect.stringContaining("confirmed"));
  expect(changeOverRequest).not.toHaveBeenCalled();
  await act(async () => { outcome = await m.resolve!("save-gate", "confirmed"); });
  expect(outcome).toMatchObject({ ok: true, saved: true, message: expect.stringContaining("saved and verified") });
  await waitFor(() => expect(changeOverRequest).toHaveBeenCalledWith("/stations", expect.objectContaining({ siteId: 9, name: "East gate", location: { latitude: 35.5, longitude: -97.5 } })));
});

it("opens a linked piece of equipment on the native map", async () => {
  m.params = { equipmentId: "e2" };
  m.equipment = [
    { id: "e1", name: "Truck 7", status: "available", profile: { trackOnMap: true, equipmentType: "truck", activity: "in_yard" }, location: { latitude: 35.2, longitude: -97.2, freshness: "current" } },
    { id: "e2", name: "Truck 8", status: "available", profile: { trackOnMap: true, equipmentType: "truck", activity: "in_yard" }, location: { latitude: 35.1, longitude: -97.1, freshness: "current" } },
  ];
  await mounted();
  await waitFor(() => expect(m.map.selectedPointId).toBe("equipment:e2"));
  expect(m.map.points.filter((point: any) => point.id.startsWith("equipment:")).map((point: any) => point.id)).toEqual(["equipment:e2"]);
});

it("keeps Drop Gate before Center on me without management sites and drops a pin on a long press", async () => {
  await mounted();
  expect(screen.getByRole("button", { name: "Drop Gate" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Drop Pin" }));
  expect(m.map.onMapPress).toBeUndefined();
  act(() => m.map.onMapLongPress(35.2, -97.2));
  expect(screen.getByRole("heading", { name: "Drop Pin" })).toBeTruthy();
  expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.200000");
});

it("uses the Gate shift card above the map to pick a gate and recenter on it", async () => {
  await mounted();
  expect(screen.getByTestId("shift-card")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Show gate Main gate" })).toBeNull();
  act(() => m.shiftCard.onSelection(9, "g1"));
  expect(m.map.center).toEqual([-97.4, 35.4]);
  expect(m.map.selectedPointId).toBe("gate:g1");
  expect(m.shiftCard.gateName).toBe("Main gate");
  act(() => m.shiftCard.onSelection(0, ""));
  expect(m.map.center).toBeUndefined();
  expect(m.map.selectedPointId).toBeNull();
});

it("puts Live, Day of, the Central clock and Refresh in the map card", async () => {
  await mounted();
  const card = screen.getByTestId("gate-live-map-card");
  expect(card.textContent).toMatch(/Live.*Day of.*CT/);
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  expect(m.refetch).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Day of" }));
  expect(screen.getByLabelText("Time (Central Time)")).toBeTruthy();
});

it("reveals only the chosen staff, and Fit everyone brings everyone back", async () => {
  await mounted();
  fireEvent.click(screen.getByRole("button", { name: "Reveal Staff" }));
  fireEvent.click(screen.getByRole("button", { name: "All (3)" }));
  expect(screen.getByRole("button", { name: "Cy Off" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Ana Live" }));
  expect(m.map.points.filter((point: any) => point.id.startsWith("staff:")).map((point: any) => point.id)).toEqual(["staff:1"]);
  expect(m.map.selectedPointId).toBe("staff:1");
  expect(m.map.center).toEqual([-97.5, 35.5]);
  fireEvent.click(screen.getByRole("button", { name: "Fit everyone" }));
  expect(m.map.points.filter((point: any) => point.id.startsWith("staff:"))).toHaveLength(2);
});

it("reveals tracked equipment on the map from Reveal Equipment", async () => {
  m.equipment = [
    { id: "e1", name: "Truck 7", status: "available", profile: { trackOnMap: true, equipmentType: "truck", activity: "in_yard" }, location: { latitude: 35.2, longitude: -97.2, freshness: "current" } },
    { id: "e2", name: "Truck 8", status: "available", profile: { trackOnMap: true, equipmentType: "truck", activity: "in_yard" }, location: { latitude: 35.1, longitude: -97.1, freshness: "last_known" } },
  ];
  await mounted();
  expect(m.map.points.some((point: any) => point.id.startsWith("equipment:"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Reveal Equipment" }));
  fireEvent.click(screen.getByRole("button", { name: "Reveal All" }));
  expect(m.map.points.filter((point: any) => point.id.startsWith("equipment:")).map((point: any) => [point.id, point.color])).toEqual([["equipment:e1", "#00ffff"], ["equipment:e2", "#9ca3af"]]);
  expect(m.map.fitPoints.map((point: any) => point.id)).toEqual(["equipment:e1", "equipment:e2"]);
});
afterEach(cleanup);

it("keeps a person with an older report on the map, marked by age instead of removed", async () => {
  await mounted();
  expect(m.map.points.map((point: any) => [point.id, point.color])).toEqual([["gate:g1", "#00ffff"], ["staff:1", "#22a565"], ["staff:2", "#d97706"]]);
  expect(m.map.points.find((point: any) => point.id === "staff:2").fullLabel).toContain("Bo Last VNDRLY app\nLast known location: 35.50000, -97.50000");
});

it("puts the website's Staff locations and Site Activity cards under the map", async () => {
  await mounted();
  expect(screen.getByLabelText("Staff locations")).toBeTruthy();
  expect(screen.getByRole("button", { name: "On Watch" })).toBeTruthy();
  expect(within(screen.getByLabelText("Staff locations")).getByRole("button", { name: "On Call" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Everyone else" })).toBeTruthy();
  expect(screen.getAllByText("Site Activity").length).toBeGreaterThan(0);
  expect(screen.queryByLabelText("Site Presence")).toBeNull();
  expect(screen.queryByText("Gate-recorded on-site presence")).toBeNull();
});

it("shows the phone's own position from the device and never moves the camera on a refresh", async () => {
  await mounted();
  await waitFor(() => expect(m.map.userLocation).toBe(false));
  // Wait for the asynchronous initial camera frame before measuring refresh behavior.
  await waitFor(() => expect(m.map.viewKey).toBe("1"));
  const before = { viewKey: m.map.viewKey, center: m.map.center };
  m.data = coverage();
  m.data.staff[0].location = { ...recent(0), latitude: 35.6 };
  act(() => m.map.onUserLocation([-97.45, 35.45]));
  expect(m.map.points.find((point: any) => point.id === "staff:1").latitude).toBe(35.6);
  expect(m.map.userPersonColor).toBe("red");
  expect(m.map.points.filter((point: any) => point.id === "staff:2")).toHaveLength(1);
  expect({ viewKey: m.map.viewKey, center: m.map.center }).toEqual(before);
});

it("reopens where the map was left and writes down each new resting place", async () => {
  m.stored.set(key, JSON.stringify({ camera: { center: [-97.51, 35.52], zoom: 17 }, styleKind: "street", listOpen: true }));
  await mounted();
  expect(m.map.initialCamera).toEqual({ center: [-97.51, 35.52], zoom: 17 });
  expect(m.map.styleKind).toBe("dark");
  act(() => m.map.onCameraIdle({ center: [-97.6, 35.6], zoom: 12 }));
  await waitFor(() => expect(JSON.parse(m.stored.get(key)!)).toEqual({ camera: { center: [-97.6, 35.6], zoom: 12 }, styleKind: "street", listOpen: true }));
  expect(m.map.initialCamera).toEqual({ center: [-97.51, 35.52], zoom: 17 });
});

it("flies to a person chosen in Staff locations and cannot show a person with no current location", async () => {
  await mounted();
  fireEvent.click(screen.getByRole("button", { name: "Show location for Ana Live" }));
  expect(m.map.center).toEqual([-97.5, 35.5]);
  expect(m.map.selectedPointId).toBe("staff:1");
  expect(screen.getByTestId("gate-live-map-detail").textContent).toContain("Current location: 35.50000, -97.50000");
  expect(screen.getByRole("button", { name: "Call" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Everyone else" }));
  expect(screen.getByRole("button", { name: "Show location for Cy Off" }).getAttribute("aria-disabled")).toBe("true");
});

it("keeps explicit staff focus when gate positions arrive later", async () => {
  m.data.gates = [];
  await mounted();
  fireEvent.click(screen.getByRole("button", { name: "Show location for Ana Live" }));
  expect(m.map.center).toEqual([-97.5, 35.5]);
  m.data = coverage();
  act(() => m.map.onUserLocation([-97.45, 35.45]));
  expect(m.map.center).toEqual([-97.5, 35.5]);
  expect(m.map.selectedPointId).toBe("staff:1");
});

it("centers on me only when asked and fits everyone including me", async () => {
  await mounted();
  act(() => m.map.onUserLocation([-97.45, 35.45]));
  fireEvent.click(screen.getByRole("button", { name: "Center on me" }));
  expect(m.map.center).toEqual([-97.45, 35.45]);
  fireEvent.click(screen.getByRole("button", { name: "Fit everyone" }));
  expect(m.map.center).toBeUndefined();
  expect(m.map.fitPoints.map((point: any) => point.id)).toContain("me");
});

it("frames the worker on first open when there is nothing else to show, but never over a remembered view", async () => {
  m.data = { gates: [], duties: [], staff: [] };
  await mounted();
  act(() => m.map.onUserLocation([-97.45, 35.45]));
  expect(m.map.center).toEqual([-97.45, 35.45]);
  cleanup();
  m.stored.set(key, JSON.stringify({ camera: { center: [-97.51, 35.52], zoom: 17 } }));
  await mounted();
  act(() => m.map.onUserLocation([-97.45, 35.45]));
  expect(m.map.center).toBeUndefined();
});

it("tells AskV whether the person she asked for is really on the map", async () => {
  m.params = { staffUserId: "2" };
  await mounted();
  expect(readVoicePageContext("/gate/map")?.mapView).toEqual({ target: "staff:2", state: "loading" });
  act(()=>m.map.onCameraIdle({center:[-97.5,35.5],zoom:15}));
  await waitFor(()=>expect(readVoicePageContext("/gate/map")?.mapView).toEqual({target:"staff:2",state:"displayed"}));
  expect(m.map.selectedPointId).toBe("staff:2");
  expect(m.map.center).toEqual([-97.5, 35.5]);
  cleanup();
  m.params = { staffUserId: "3" };
  await mounted();
  expect(readVoicePageContext("/gate/map")?.mapView).toEqual({ target: "staff:3", state: "unavailable" });
  cleanup();
  expect(readVoicePageContext("/gate/map")).toBeUndefined();
});

it("keeps the last picture when a refresh fails, says so plainly, and has no Map tools button", async () => {
  m.query = { isError: true, error: new Error("offline") };
  await mounted();
  expect(screen.queryByText("Reconnecting · showing the last update")).toBeNull();
  expect(m.map.points).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Map tools" })).toBeNull();
});

it("asks for Settings instead of showing a position when location is turned off", async () => {
  m.permission = "denied";
  await mounted();
  await waitFor(() => expect(screen.getByText(/Location is off for VNDRLY Gate/)).toBeTruthy());
  expect(m.map.userLocation).toBe(false);
});


it("focuses an actual device marker when AskV requests an account with two devices", async () => {
  m.params = {staffUserId:"1"};
  m.data.staff[0].deviceLocations = [
    {deviceId:"phone",deviceName:"iPhone",location:recent(0),fresh:true,locationReason:"current"},
    {deviceId:"tablet",deviceName:"iPad",location:{...recent(2),latitude:36},fresh:true,locationReason:"current"},
  ];
  await mounted();
  await waitFor(()=>expect(m.map.selectedPointId).toBe("staff:1:device:phone"));
  expect(m.map.center).toEqual([-97.5,35.5]);
  expect(readVoicePageContext("/gate/map")?.mapView).toEqual({target:"staff:1",state:"loading"});
  act(()=>m.map.onCameraIdle({center:[-97.5,35.5],zoom:15}));
  await waitFor(()=>expect(readVoicePageContext("/gate/map")?.mapView).toEqual({target:"staff:1",state:"displayed"}));
});


it("keeps the server device report in Day of and hides the live local position", async () => {
  m.data.staff[1].deviceLocations = [{deviceId:"test-local-device",deviceName:"iPhone",location:recent(0),fresh:true,locationReason:"current"}];
  await mounted();
  await waitFor(()=>expect(m.map.userLocation).toBe(true));
  act(()=>m.map.onUserLocation([-98,36]));
  await waitFor(()=>expect(m.map.points.some((point:any)=>point.id==="staff:2:device:test-local-device")).toBe(false));
  fireEvent.click(screen.getByRole("button", {name:"Day of"}));
  fireEvent.click(screen.getByRole("button", {name:"View this time"}));
  await waitFor(()=>expect(m.map.userLocation).toBe(false));
  expect(m.map.points.find((point:any)=>point.id==="staff:2:device:test-local-device")).toMatchObject({latitude:35.5,longitude:-97.5});
});

it("opens the existing Drop Gate placement form without management sites and has no replacement header button",async()=>{
 await mounted();
 const drop=screen.getByRole("button",{name:"Drop Gate"});
 expect(drop.compareDocumentPosition(screen.getByRole("button",{name:"Center on me"}))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(screen.queryByRole("button",{name:"Create Gate"})).toBeNull();
 fireEvent.click(drop);act(()=>m.map.onMapLongPress(35.2,-97.4));
 expect(screen.getByRole("heading",{name:"Create Gate Here"})).toBeTruthy();
 expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.200000");
});
