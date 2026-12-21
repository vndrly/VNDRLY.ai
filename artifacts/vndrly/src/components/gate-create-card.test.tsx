import {applyAskVClientIntentVerified} from "@/lib/askv-client-intents";
import {clearGateSelections,readGateSelection} from "@/lib/gate-selection";
import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ request: vi.fn(), geocode: vi.fn(), gps: vi.fn() }));
const user = vi.hoisted(() => ({ userId: 7, role: "vendor", vendorId: 2, activeMembershipId: 3, vendorRole: "office", availableMemberships: [{ id: 3, role: "member" }] }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: mocks.request }));
vi.mock("@/lib/geocoding", () => ({ forwardGeocode: mocks.geocode }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" }, t: (key: string) => ({ "changeOver.site": "Site", "changeOver.newGate": "New gate name", "changeOver.addGate": "Add gate" } as Record<string,string>)[key] ?? key }) }));
import GateCreateCard from "./gate-create-card";
beforeEach(() => {
  vi.clearAllMocks();
  user.vendorId = 2; user.vendorRole = "office"; user.availableMemberships[0].role = "member";
  mocks.request.mockImplementation(async path => path === "/station-management/sites" ? { sites: user.vendorRole === "gatekeeper" && user.availableMemberships[0].role !== "admin" ? [] : [{ id: 10, name: "Site A" }, { id: 20, name: "Site B" }] } : { id: "new-gate" });
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: mocks.gps } });
});
async function mount() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateCreateCard /></QueryClientProvider>);
  await screen.findByRole("form", { name: "Add gate" });
  fireEvent.change(screen.getByLabelText("New Gate Location Name"), { target: { value: "West gate" } });
  await waitFor(()=>expect((screen.getByRole("button", {name:"Add destination"}) as HTMLButtonElement).disabled).toBe(false));
}
it("requires an actual location and does not request GPS on page load", async () => {
  await mount();
  expect((screen.getByRole("button", { name: "Add gate" }) as HTMLButtonElement).disabled).toBe(true);
  expect(mocks.gps).not.toHaveBeenCalled();
});
it("accepts an AskV gate draft and reports missing details without saving", async () => {
  await mount();
  const results: unknown[] = [];
  const receive = (event: Event) => results.push((event as CustomEvent).detail);
  window.addEventListener("askv:gate-create-draft-result", receive);
  try {
    act(() => window.dispatchEvent(new CustomEvent("askv:gate-create-draft", { detail: { requestId: "draft-1", siteId: 20, name: "North gate", latitude: 35.2 } })));
    expect((screen.getByLabelText("Partner Site Locations") as HTMLSelectElement).value).toBe("20");
    expect((screen.getByLabelText("New Gate Location Name") as HTMLInputElement).value).toBe("North gate");
    expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.2");
    expect(results).toContainEqual({ requestId: "draft-1", ok: true, reason: undefined, state: { mode: "create", siteId: 20, missing: ["gate location"], readyToReview: false } });
    act(() => window.dispatchEvent(new CustomEvent("askv:gate-create-draft", { detail: { requestId: "draft-2", longitude: -97.4 } })));
    expect(results).toContainEqual({ requestId: "draft-2", ok: true, reason: undefined, state: { mode: "create", siteId: 20, missing: [], readyToReview: true } });
    expect(mocks.request.mock.calls.some(([path]) => path === "/stations")).toBe(false);
  } finally {
    window.removeEventListener("askv:gate-create-draft-result", receive);
  }
});
it("rejects unavailable AskV sites and invalid coordinates without changing the form", async () => {
  await mount();
  const results: unknown[] = [];
  const receive = (event: Event) => results.push((event as CustomEvent).detail);
  window.addEventListener("askv:gate-create-draft-result", receive);
  try {
    act(() => window.dispatchEvent(new CustomEvent("askv:gate-create-draft", { detail: { requestId: "bad-site", siteId: 999, name: "Wrong" } })));
    act(() => window.dispatchEvent(new CustomEvent("askv:gate-create-draft", { detail: { requestId: "bad-coordinates", latitude: 95 } })));
    expect((screen.getByLabelText("Partner Site Locations") as HTMLSelectElement).value).toBe("10");
    expect((screen.getByLabelText("New Gate Location Name") as HTMLInputElement).value).toBe("West gate");
    expect(results).toEqual(expect.arrayContaining([expect.objectContaining({ requestId: "bad-site", ok: false }), expect.objectContaining({ requestId: "bad-coordinates", ok: false })]));
  } finally {
    window.removeEventListener("askv:gate-create-draft-result", receive);
  }
});
it("keeps the creation form visible when the server returns no management sites", async () => {
  user.vendorRole = "gatekeeper";
  render(<QueryClientProvider client={new QueryClient()}><GateCreateCard /></QueryClientProvider>);
  expect(screen.getByText("Administrative functions")).toBeTruthy();
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/station-management/sites"));
  await waitFor(() => expect(screen.getByRole("form", { name: "Add gate" })).toBeTruthy());
});
it("keeps administrators visible even when their employee role is gatekeeper", async () => {
  user.vendorRole = "gatekeeper"; user.availableMemberships[0].role = "admin";
  await mount();
  expect(screen.getByRole("combobox", { name: "Administrative function" })).toBeTruthy();
});
it("lets the native Gate Map card switch the existing authorized form mode", async () => {
  await mount();
  expect(screen.getByRole("form", { name: "Add gate" }).getAttribute("data-native-mode")).toBe("create");
  act(() => window.dispatchEvent(new CustomEvent("gate-native-admin-mode", { detail: { mode: "edit" } })));
  expect(screen.getByRole("form", { name: "Edit a Gate" }).getAttribute("data-native-mode")).toBe("edit");
  act(() => window.dispatchEvent(new CustomEvent("gate-native-admin-mode", { detail: { mode: "remove" } })));
  expect(screen.getByRole("form", { name: "Edit a Gate" }).getAttribute("data-native-mode")).toBe("edit");
  expect(mocks.request.mock.calls.some(([path]) => path === "/stations")).toBe(false);
});
it("prefills an existing gate and saves its location with its current version", async () => {
  const gate = { id: "gate-west", siteId: 10, name: "West gate", latitude: 35.1, longitude: -97.2, version: 4 };
  mocks.request.mockImplementation(async (path, body) => {
    if (path === "/station-management/sites") return { sites: [{ id: 10, name: "Site A" }, { id: 20, name: "Site B" }] };
    if (path.startsWith("/station-management/stations")) return { stations: [gate] };
    return { ...gate, latitude: body.location.latitude, version: 5 };
  });
  await mount();
  const modes = screen.getByRole("combobox", { name: "Administrative function" });
  expect([...modes.querySelectorAll("option")].map(option => option.textContent)).toEqual(["Create Gate", "Edit a Gate"]);
  fireEvent.change(modes, { target: { value: "edit" } });
  await within(screen.getByLabelText("Partner Site Locations")).findByRole("option", { name: "Site A" });
  fireEvent.change(screen.getByLabelText("Choose a gate"), { target: { value: "gate-west" } });
  expect((screen.getByLabelText("Gate name") as HTMLInputElement).value).toBe("West gate");
  expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.1");
  expect((screen.getByLabelText("Longitude") as HTMLInputElement).value).toBe("-97.2");
  const save = screen.getByRole("button", { name: "Save Gate Changes" });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "35.4" } });
  fireEvent.click(save);
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations/gate-west/location", { siteId: 10, name: "West gate", location: { latitude: 35.4, longitude: -97.2 }, expectedVersion: 4, operationId: expect.any(String) }));
  await waitFor(() => expect(document.querySelector("form[data-native-busy]")?.getAttribute("data-native-busy")).toBe("0"));expect(screen.queryByText("Gate location saved.")).toBeNull();
  expect((save as HTMLButtonElement).disabled).toBe(true);
});
it("uses Edit Gate for both names and locations without a separate Move mode", async () => {
  mocks.request.mockImplementation(async path => path === "/station-management/sites" ? { sites: [{ id: 10, name: "Site A" }] } : { stations: [{ id: "gate-west", siteId: 10, name: "West gate", latitude: 35.1, longitude: -97.2, version: 4 }] });
  await mount();
  fireEvent.change(screen.getByLabelText("Administrative function"), { target: { value: "edit" } });
  await within(screen.getByLabelText("Partner Site Locations")).findByRole("option", { name: "Site A" });
  fireEvent.change(screen.getByLabelText("Choose a gate"), { target: { value: "gate-west" } });
  expect((screen.getByLabelText("Gate name") as HTMLInputElement).readOnly).toBe(false);
  expect(screen.getByRole("button", { name: "Save Gate Changes" })).toBeTruthy();
  expect(screen.queryByRole("option", { name: "Move a Gate" })).toBeNull();
});
it("removes an existing gate without requiring invented coordinates", async () => {
  let removed = false;
  mocks.request.mockImplementation(async path => {
    if (path === "/station-management/sites") return { sites: [{ id: 10, name: "Site A" }] };
    if (path.endsWith("/retire")) { removed = true; return { active: false }; }
    return { stations: removed ? [] : [{ id: "gate-west", siteId: 10, name: "West gate", latitude: null, longitude: null, version: 4 }] };
  });
  await mount();
  fireEvent.change(screen.getByLabelText("Administrative function"), { target: { value: "edit" } });
  await within(screen.getByLabelText("Partner Site Locations")).findByRole("option", { name: "Site A" });
  fireEvent.change(screen.getByLabelText("Choose a gate"), { target: { value: "gate-west" } });
  fireEvent.click(screen.getByRole("button", { name: "Remove Gate" }));
  expect(mocks.request.mock.calls.some(([path]) => path.endsWith("/retire"))).toBe(false);
  expect(screen.getByText(/Remove West gate from active use/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Confirm Remove Gate" }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations/gate-west/retire", { siteId: 10, expectedVersion: 4, operationId: expect.any(String) }));
  await waitFor(() => expect(document.querySelector("form[data-native-busy]")?.getAttribute("data-native-busy")).toBe("0"));expect(screen.queryByText("Gate removed from active use. Its history is retained.")).toBeNull();
});
it("saves manually entered coordinates as numbers for the selected site", async () => {
  await mount();
  fireEvent.change(screen.getByLabelText("Set location by"), { target: { value: "coordinates" } });
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "35.12" } });
  expect((screen.getByRole("button", { name: "Add gate" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-97.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Add gate" }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations", { siteId: 10, name: "West gate", location: { latitude: 35.12, longitude: -97.25 }, topology: {kind:"independent",area:"",parentGateId:null,parallelGateId:null} }));
  await waitFor(() => expect(document.querySelector("form[data-native-busy]")?.getAttribute("data-native-busy")).toBe("0"));expect(screen.queryByText("Gate created: West gate")).toBeNull();
});
it("uses device GPS only after the user asks and sends the captured coordinates", async () => {
  mocks.gps.mockImplementation(success => success({ coords: { latitude: 35.7, longitude: -97.8 } }));
  await mount();
  fireEvent.click(screen.getByRole("button", { name: "Use my location" }));
  expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("35.7");
  expect((screen.getByLabelText("Longitude") as HTMLInputElement).value).toBe("-97.8");
  fireEvent.click(screen.getByRole("button", { name: "Add gate" }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations", expect.objectContaining({ location: { latitude: 35.7, longitude: -97.8 } })));
});
it("converts an address to coordinates before allowing creation", async () => {
  mocks.geocode.mockResolvedValue({ latitude: 35.4, longitude: -97.5, displayName: "Resolved gate address" });
  await mount();
  fireEvent.change(screen.getByLabelText("Set location by"), { target: { value: "address" } });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "123 Access Road, Oklahoma City" } });
  fireEvent.click(screen.getByRole("button", { name: "Find Location" }));
  expect(await screen.findByText("Resolved gate address")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add gate" }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations", expect.objectContaining({ location: { latitude: 35.4, longitude: -97.5 } })));
});
it("does not save failed address lookups as zero coordinates", async () => {
  mocks.geocode.mockResolvedValue(null);
  await mount();
  fireEvent.change(screen.getByLabelText("Set location by"), { target: { value: "address" } });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "Unresolved address" } });
  fireEvent.click(screen.getByRole("button", { name: "Find Location" }));
  await waitFor(() => expect((screen.getByRole("button", { name: "Find Location" }) as HTMLButtonElement).disabled).toBe(false));expect(mocks.geocode).toHaveBeenCalledOnce();
  expect(screen.getByRole("alert").textContent).toContain("Address not found. Refine the address or enter coordinates.");
  expect((screen.getByLabelText("Address") as HTMLInputElement).value).toBe("Unresolved address");
  expect(mocks.request).not.toHaveBeenCalledWith("/stations", expect.anything());
  expect((screen.getByRole("button", { name: "Add gate" }) as HTMLButtonElement).disabled).toBe(true);
});
it("discards a delayed address lookup after the site changes", async () => {
  let resolve!: (value: unknown) => void;
  mocks.geocode.mockReturnValue(new Promise(done => { resolve = done; }));
  await mount();
  fireEvent.change(screen.getByLabelText("Set location by"), { target: { value: "address" } });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "Old site address" } });
  fireEvent.click(screen.getByRole("button", { name: "Find Location" }));
  fireEvent.change(screen.getByLabelText("Partner Site Locations"), { target: { value: "20" } });
  await act(async () => resolve({ latitude: 35, longitude: -97, displayName: "Old site address" }));
  expect(screen.queryByText("Gate coordinates")).toBeNull();
  expect((screen.getByRole("button", { name: "Add gate" }) as HTMLButtonElement).disabled).toBe(true);
});

it("shows administration to a supervisor authorized by the server even when the legacy role is gatekeeper", async () => {
  user.vendorRole = "gatekeeper";
  mocks.request.mockResolvedValue({ sites: [{ id: 10, name: "Site A" }] });
  await mount();
  expect(screen.getByRole("combobox", { name: "Administrative function" })).toBeTruthy();
});

it("captures a destination location independently and includes it when saving the gate", async () => {
  await mount();
  fireEvent.change(screen.getByLabelText("Set location by"), { target: { value: "coordinates" } });
  fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "28" } });
  fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "-99" } });
  fireEvent.click(screen.getByRole("button", { name: "Add destination" }));
  fireEvent.change(screen.getByLabelText("Destination name"), { target: { value: "Office" } });
  expect(screen.queryByLabelText("Assigned gate")).toBeNull();
  mocks.gps.mockImplementationOnce(success => success({ coords: { latitude: 28.1, longitude: -99.1 } }));
  fireEvent.click(screen.getByRole("button", { name: "Use my Location" }));
  expect((screen.getAllByLabelText("Latitude").at(-1)! as HTMLInputElement).value).toBe("28.1");
  expect(screen.queryByRole("button", { name: "Delete destination" })).toBeNull();
  expect(screen.queryByLabelText("Default destination")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Add destination" }));
  expect(screen.queryByLabelText("Destination name")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Edit$/ }));
  expect(screen.getByRole("button", { name: "Delete destination" })).toBeTruthy();
  expect((screen.getByLabelText("Destination name") as HTMLInputElement).value).toBe("Office");
  expect((screen.getAllByLabelText("Latitude")[0] as HTMLInputElement).value).toBe("28");
  expect(mocks.request).not.toHaveBeenCalledWith("/stations", expect.anything());
  fireEvent.click(screen.getByRole("button", { name: "Add gate" }));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations", expect.objectContaining({
    location: { latitude: 28, longitude: -99 },
    topology: expect.objectContaining({ destinations: [expect.objectContaining({ name: "Office", gateId: null, latitude: 28.1, longitude: -99.1 })] }),
  })));
});
it("saves only the gate name and refreshes its selector without saving draft coordinates", async () => {
  let gate = { id:"gate-west", siteId:10, name:"West gate", latitude:35.1, longitude:-97.2, version:4 };
  mocks.request.mockImplementation(async (path, body) => {
    if (path === "/station-management/sites") return {sites:[{id:10,name:"Site A"}]};
    if (path === "/stations/gate-west/name") { gate = {...gate,name:body.name,version:5}; return gate; }
    return {stations:[gate]};
  });
  await mount();
  fireEvent.change(screen.getByLabelText("Administrative function"), {target:{value:"edit"}});
  await waitFor(() => expect(screen.getByLabelText("Choose a gate").querySelector('option[value="gate-west"]')).toBeTruthy());
  fireEvent.change(screen.getByLabelText("Choose a gate"), {target:{value:"gate-west"}});
  fireEvent.change(screen.getByLabelText("Gate name"), {target:{value:"My exact name"}});
  fireEvent.change(screen.getByLabelText("Latitude"), {target:{value:"36"}});
  fireEvent.click(screen.getByRole("button", {name:"Save"}));
  await waitFor(() => expect(document.querySelector("form[data-native-busy]")?.getAttribute("data-native-busy")).toBe("0"));expect(screen.queryByText("Gate name saved.")).toBeNull();
  expect(mocks.request).toHaveBeenCalledWith("/stations/gate-west/name", {siteId:10,name:"My exact name",expectedVersion:4,operationId:expect.any(String)});
  expect(await within(screen.getByLabelText("Choose a gate")).findByRole("option", {name:/My exact name/})).toBeTruthy();
  expect((screen.getByLabelText("Latitude") as HTMLInputElement).value).toBe("36");
  expect(gate.latitude).toBe(35.1);
});

it("saves an inactive destination without removing its location or record", async () => {
  const destination={id:"storage",name:"Storage",gateId:null,latitude:35.2,longitude:-97.3};
  const gate={id:"gate-west",siteId:10,name:"West gate",latitude:35.1,longitude:-97.2,active:true,version:4,topology:{kind:"independent",area:"",parentGateId:null,parallelGateId:null,destinations:[destination]}};
  mocks.request.mockImplementation(async (path,body) => {
    if(path==="/station-management/sites") return {sites:[{id:10,name:"Site A"}]};
    if(path.startsWith("/station-management/stations")) return {stations:[gate]};
    if(path==="/stations/gate-west/topology") return {...gate,topology:body.topology,version:5};
    return {};
  });
  await mount();
  await screen.findByRole("button",{name:"Manage"});
  fireEvent.click(screen.getByRole("button",{name:"Manage"}));
  fireEvent.click(await screen.findByRole("button",{name:/^Edit$/}));
  fireEvent.click(screen.getByRole("button",{name:"Mark inactive"}));
  fireEvent.click(screen.getByRole("button",{name:"Save destinations"}));
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/stations/gate-west/topology",expect.objectContaining({expectedVersion:4,topology:expect.objectContaining({destinations:[{...destination,active:false}]})})));
  await waitFor(() => expect(document.querySelector("form[data-native-busy]")?.getAttribute("data-native-busy")).toBe("0"));expect(screen.queryByText("Destinations and gate relationship saved.")).toBeNull();
  expect(screen.getByText("Inactive")).toBeTruthy();
});

it("adds a site destination without creating another gate", async () => {
  const gate={id:"gate-west",siteId:10,name:"West gate",latitude:35.1,longitude:-97.2,active:true,version:4,topology:{kind:"independent",area:"",parentGateId:null,parallelGateId:null}};
  mocks.request.mockImplementation(async (path,body) => {
    if(path==="/station-management/sites") return {sites:[{id:10,name:"Site A"}]};
    if(path.startsWith("/station-management/stations")) return {stations:[gate]};
    if(path==="/stations/gate-west/topology") return {...gate,topology:body.topology,version:5};
    return {};
  });
  await mount();
  const addDestination=screen.getByRole("button",{name:"Add destination"});await waitFor(()=>expect((addDestination as HTMLButtonElement).disabled).toBe(false));fireEvent.click(addDestination);
  fireEvent.change(await screen.findByLabelText("Destination name"),{target:{value:"Canteen"}});
  fireEvent.change(screen.getAllByLabelText("Latitude").at(-1)!,{target:{value:"35.2"}});
  fireEvent.change(screen.getAllByLabelText("Longitude").at(-1)!,{target:{value:"-97.3"}});
  fireEvent.click(screen.getByRole("button",{name:"Add destination"}));
  fireEvent.click(screen.getByRole("button",{name:"Save destinations"}));
  await waitFor(()=>expect(mocks.request).toHaveBeenCalledWith("/stations/gate-west/topology",expect.objectContaining({topology:expect.objectContaining({destinations:[expect.objectContaining({name:"Canteen",latitude:35.2,longitude:-97.3,gateId:null})]})})));
  expect(mocks.request).not.toHaveBeenCalledWith("/stations",expect.anything());
});

it("keeps every server-authorized site available for MidCon administration", async () => {
  user.vendorId=1054;
  mocks.request.mockImplementation(async path=>path==="/station-management/sites"?{sites:[{id:10,name:"Cactus 152"},{id:20,name:"Longhorn Superior 420"},{id:30,name:"Another authorized site"}]}:{stations:[]});
  await mount();
  const options=within(screen.getByLabelText("Partner Site Locations")).getAllByRole("option");
  expect(options.map(option=>(option as HTMLOptionElement).value)).toEqual(["10","20","30"]);
});

it("shows authorized-site loading failure without exposing the technical error", async () => {
  mocks.request.mockRejectedValue(new Error("HTTP 500"));
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateCreateCard /></QueryClientProvider>);
  expect((await screen.findByRole("alert")).textContent).toContain("Authorized sites could not be loaded. Please try again.");
  expect(screen.queryByText("HTTP 500")).toBeNull();
  expect((screen.getByRole("button",{name:"Add gate"}) as HTMLButtonElement).disabled).toBe(true);
  mocks.request.mockResolvedValue({sites:[{id:10,name:"Recovered site"}]});
  fireEvent.click(screen.getByRole("button",{name:"Retry"}));
  await waitFor(()=>expect(screen.queryByRole("alert")).toBeNull());
});
it("shows existing-gate lookup failure while preserving the chosen edit mode", async () => {
  const base=mocks.request.getMockImplementation()!;
  mocks.request.mockImplementation((path,...args)=>String(path).startsWith("/station-management/stations") ? Promise.reject(new Error("HTTP 500")) : base(path,...args));
  await mount();
  act(()=>window.dispatchEvent(new CustomEvent("gate-native-admin-mode",{detail:{mode:"edit"}})));
  expect((await screen.findByRole("alert")).textContent).toBe("Gates could not be loaded. Please try again.");
  expect(screen.queryByText("HTTP 500")).toBeNull();
  expect(screen.getByRole("form",{name:"Edit a Gate"})).toBeTruthy();
  expect((screen.getByRole("button",{name:"Save Gate Changes"}) as HTMLButtonElement).disabled).toBe(true);
});

it("creates a site and gate from the explicit voice action and selects it for check-ins",async()=>{
 clearGateSelections();
 mocks.request.mockImplementation(async(path:string)=>path==="/station-management/sites"?{sites:[]}:path==="/site-startups/options"?{partners:[{id:30,name:"Partner A"}]}:path==="/site-startups"?{siteId:77,stationId:"new-station",ticketId:88}:{stations:[]});
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><GateCreateCard/></QueryClientProvider>);
 await screen.findByRole("form",{name:"Add gate"});
 act(()=>window.dispatchEvent(new CustomEvent("askv:gate-create-draft",{detail:{requestId:"startup",createSite:true,partnerId:30,siteName:"New Field",name:"Main Gate",address:"100 Field Road",latitude:35.2,longitude:-97.4}})));
 await screen.findByRole("option",{name:"Partner A"});
 const button=document.getElementById("create-site-and-start-checkins")!;
 await waitFor(()=>expect((button as HTMLButtonElement).disabled).toBe(false));
 let result:any;await act(async()=>{result=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:button.id,value:"create-and-start-checkins"}});});
 expect(result).toMatchObject({ok:true,verified:true});
 expect(mocks.request).toHaveBeenCalledWith("/site-startups",expect.objectContaining({partnerId:30,name:"New Field",gateName:"Main Gate",address:"100 Field Road",latitude:35.2,longitude:-97.4,operationId:expect.any(String)}));
 expect(readGateSelection(user)).toEqual({siteId:"77",stationId:"new-station"});
 expect(screen.getByRole("link",{name:"Start check-ins"}).getAttribute("href")).toBe("/site-security");
});
