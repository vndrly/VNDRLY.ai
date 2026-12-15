import { clearGateSelections, readGateSelection, saveGateSelection } from "@/lib/gate-selection";
import React from "react";
import { beforeEach, afterEach, expect, it, onTestFinished, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
  act,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
const duty = vi.hoisted(() => ({ onShift: false, vendorRole: "office", managedSiteId:null as number|null }));
vi.mock("@/components/workday-controls", () => ({ default: ({watchControl,onShiftChange,showSelectors=true}: {watchControl?: React.ReactNode;onShiftChange?:(active:boolean)=>void;showSelectors?:boolean}) => {
  React.useEffect(()=>{onShiftChange?.(duty.onShift);},[onShiftChange]);
  return <section aria-label="Workday">{showSelectors && <><button type="button" role="switch" aria-label="Shift" aria-checked={duty.onShift} /><button type="button" role="switch" aria-label="On Call" aria-checked="false" /></>}{watchControl}</section>;
} }));
const api = vi.hoisted(() => vi.fn());
vi.mock("@/components/gate-task-hopper", () => ({ default: ({ stationId, collapsed }: { stationId?: string; collapsed?: boolean }) => collapsed
  ? <details><summary>Unassigned Tasks</summary></details>
  : <section aria-label="Unassigned Task Hopper" data-testid="shared-gate-hopper" data-station={stationId} /> }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: api }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { userId: 1, vendorRole: duty.vendorRole, ...(duty.managedSiteId?{managedSubcontractor:{siteGrants:[{siteId:duty.managedSiteId,role:"gatekeeper"}]}}:{}) } }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k, i18n: { language: "en" } }),
}));
vi.mock("@/hooks/use-brand", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/hooks/use-brand")>(),
  useBrand: () => ({ primary: "#0095a8", name: "MidCon Solutions" }),
}));
import { PILL_BRAND, PILL_IDLE } from "@/lib/pill-palette-assets";
import GateChangeOverPage, { ShiftSnapshotView } from "./gate-change-over";
import { GateActivityStations } from "@/components/gate-activity-stations";
import { scopedGateActivityStations } from "@workspace/gate-booth";
const snapshot = {
  generatedAt: "2026-10-22T12:00:00Z",
  startedAt: "2026-10-22T06:00:00Z",
  coverage: "recorded",
  revision: "a",
  metrics: {
    checkIns: 2,
    checkOuts: 1,
    onSiteVisitorRecords: 1,
    onSiteEmployeeRecords: 0,
    onSiteVehicles: 1,
    pendingAdmission: 0,
  },
  outstanding: [],
  exceptions: [],
  openItems: [],
  facts: [],
};
it("flashes only a changed live row, including after leaving and returning", () => {
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
  const view = (checkIns: number) => <ShiftSnapshotView snapshot={{ ...snapshot, metrics: { ...snapshot.metrics, checkIns } }} historyBaseHref="/gate/history?siteId=1" liveScope="pulse-test" />;
  try {
    const first = render(view(2));
    expect(animate).not.toHaveBeenCalled();
    first.unmount();
    const reopened = render(view(3));
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toBe(screen.getByTestId("dashboard-metric-checkIns").querySelector("summary"));
    reopened.rerender(view(3));
    expect(animate).toHaveBeenCalledTimes(1);
  } finally {
    if (original) Object.defineProperty(HTMLElement.prototype, "animate", original);
    else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  }
});
const state = () => ({
  station: { id: "gate", name: "Main gate", site_id: 1 },
  site: { id: 1, name: "Site" },
  supervisor: false,
  shift: {
    id: "watch-outgoing",
    operator_id: 1,
    operator_name: "Outgoing",
    started_at: "2026-10-22T06:00:00Z",
    preparation_id: "prep",
  },
  preparation: {
    id: "prep",
    created_at: "2026-10-22T12:01:00Z",
    snapshot,
    notes: "Barrier note",
    summary: { source: "structured_facts", facts: [] },
  },
  snapshot,
  stale: false,
  items: [],
});
it("lists only the selected gate and closes it with the default receiving gate", async () => {
  const gates = [
    { id: "inner", name: "Inner Circle", siteId: 1, active: true, version: 1 },
    { id: "outer", name: "Outer Circle", siteId: 1, active: true, version: 1 },
  ];
  const sites = [{ id: 1, name: "Synthetic site", supervisor: true }];
  api.mockImplementation(async (path: string) => path.endsWith("closure-options")
    ? { defaultGateId: "outer", gates: [gates[1]], watch: null }
    : { stationId: "inner", active: false, version: 2, endedWatchId: null, receivingGate: gates[1] });
  const view = (stationId: string) => <ShiftSnapshotView snapshot={snapshot} historyBaseHref="/gate/history?siteId=1"
    gateControls={<GateActivityStations key={stationId} gates={scopedGateActivityStations(gates, "", stationId)} sites={sites} admin scope={stationId} />} />;
  const { rerender } = render(view(""), {
    wrapper: ({ children }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>,
  });
  expect(screen.getByText("Inner Circle")).toBeTruthy();
  expect(screen.getByText("Outer Circle")).toBeTruthy();
  rerender(view("inner"));
  expect(screen.queryByText("Outer Circle")).toBeNull();
  fireEvent.click(screen.getByText("My gates"));
  fireEvent.click(screen.getByRole("button", { name: "Close gate" }));
  expect(await screen.findByRole("option", { name: "Automatic · Outer Circle" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close gate and end watch" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Coverage goes to Outer Circle"));
  const submitted = api.mock.calls.find(([path]) => path === "/inner/activity/status")?.[1];
  expect(submitted).toEqual({ active: false, expectedVersion: 1, operationId: expect.any(String), expectedReceivingGateId: "outer", expectedWatchId: null });
});
it("shows two-line counter records and links visitor and employee identities to exact Gate Log records", () => {
  const visitor = { id: "visit:88", kind: "visitor", name: "Taylor Reed", company: "Acme (fictional)", plate: "TX:ABC123", checkIn: "2026-10-22T08:00:00Z", checkOut: null, notes: null };
  const worker = { ...visitor, id: "checkin:42", kind: "employee", name: "Sam Ortiz", plate: null };
  const departed = { ...visitor, id: "visit:89", name: "Robin Lee", checkOut: "2026-10-22T10:00:00Z" };
  const pending = { ...visitor, id: "visit:90", name: "Alex Chen" };
  const detailed = { ...snapshot, records: [visitor, worker, departed, pending], outstanding: [visitor, worker], metricRecordIds: { checkIns: [visitor.id, worker.id, departed.id], checkOuts: [departed.id], pendingAdmission: [pending.id], onSiteEmployeeRecords: [worker.id], onSiteVehicles: [visitor.id] } };
  render(<ShiftSnapshotView snapshot={detailed} historyBaseHref="/gate/history?siteId=1&range=current_shift" />);
  const arrivals = screen.getByTestId("dashboard-metric-checkIns");
  fireEvent.click(arrivals.querySelector("summary")!);
  const record = within(arrivals).getByRole("link", { name: /Taylor Reed/ });
  expect(record.querySelectorAll("strong,small")).toHaveLength(2);
  expect(record.querySelector("small")?.textContent).toBe("Acme TX.ABC123 · On Site");
  expect(within(arrivals).getByRole("link", { name: /Robin Lee/ }).querySelector("small")?.textContent).toBe("Acme TX.ABC123 · Departed");
  const admissions = screen.getByTestId("dashboard-metric-pendingAdmission");
  fireEvent.click(admissions.querySelector("summary")!);
  expect(within(admissions).getByRole("link", { name: /Alex Chen/ }).querySelector("small")?.textContent).toBe("Acme TX.ABC123 · Awaiting Admission");
  expect(record.getAttribute("href")).toContain("recordType=check_ins&recordId=visit%3A88");
  expect(record.getAttribute("href")).toContain("&view=record");
  const employees = screen.getByTestId("dashboard-metric-onSiteEmployeeRecords");
  fireEvent.click(employees.querySelector("summary")!);
  expect(within(employees).getByRole("link", { name: /Sam Ortiz/ }).getAttribute("href")).toContain("recordType=employees_on_site&recordId=employee%3A42");
  expect(screen.getByTestId("dashboard-metric-exceptions").tagName).toBe("DETAILS");
  expect(screen.getByTestId("dashboard-metric-outstanding").tagName).toBe("DETAILS");
});
beforeEach(() => {
  clearGateSelections();saveGateSelection({userId:1},1,"gate");
  duty.onShift = false;
  duty.vendorRole = "office";
  duty.managedSiteId = null;
  api.mockReset();
  Object.defineProperty(navigator, "onLine", {
    value: true,
    configurable: true,
  });
  onlineManager.setOnline(true);
  api.mockImplementation(async (path: string) =>
    path === "/selector-options" ? { sites: [{ id: 1, name: "Site" }], gates: [{ id: "gate", siteId: 1, name: "Main gate" }] }
      : path === "/operating-context" ? { operatingGate: { siteId: 1, stationId: "gate", siteName: "Site", gateName: "Main gate" }, reason: null }
      : path.startsWith("/sites")
      ? { sites: [{ id: 1, name: "Site" }] }
      : path.startsWith("/stations")
        ? { stations: [{ id: "gate", name: "Main gate" }] }
        : path.includes("/notes?")
          ? { rows: [], actions: [] }
        : path.split("?")[0].endsWith("/state")
          ? state()
          : path.endsWith("/authenticate")
            ? { proof: "signed", incoming: { id: 2, displayName: "Incoming" } }
            : {},
  );
});
async function readyDashboardButton(name: string) { const button = await screen.findByRole("button", {name}); await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false)); return button; }
const caches: QueryClient[] = [];
afterEach(() => { clearGateSelections();
  cleanup();
  localStorage.removeItem("gate-dashboard-selection:1:::");
  for (const cache of caches.splice(0)) cache.clear();
});
it("restores the selected gate after reopening Dashboard without GPS and ignores an unavailable gate", async () => {
  const scrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  onTestFinished(() => {
    if (scrollIntoView) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scrollIntoView);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });
  const base = api.getMockImplementation()!;
  const otherGate = { id: "gate-2", name: "Gate 2", siteId: 1 };
  let active = true;
  api.mockImplementation(async (path: string) => {
    const gates = [{ id: "gate", name: "Main gate", siteId: 1 }, ...(active ? [otherGate] : [])];
    if (path === "/selector-options") return { sites: [{ id: 1, name: "Site 1" }, { id: 2, name: "Site 2" }], gates };
    if (path === "/map?includeInactive=true") return { gates };
    if (path.startsWith("/stations")) return { stations: gates };
    return base(path);
  });
  mount();
  const selector = await screen.findByRole("combobox", { name: "changeOver.site | changeOver.gate" });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/map?includeInactive=true"));
  const otherOption = await screen.findByRole<HTMLOptionElement>("option", { name: /Gate 2/ });
  fireEvent.change(selector, { target: { value: otherOption.value } });
  await waitFor(() => expect(api).toHaveBeenCalledWith("/gate-2/state?purpose=assume"));
  cleanup();
  api.mockClear();
  mount();
  await waitFor(() => expect(api).toHaveBeenCalledWith("/gate-2/state?purpose=assume"));
  cleanup();
  active = false;
  api.mockClear();
  mount();
  await waitFor(() => expect(api).toHaveBeenCalledWith("/selector-options"));
  await waitFor(()=>expect((screen.getByRole<HTMLSelectElement>("combobox", {name:"changeOver.site | changeOver.gate"})).value).toBe(""));
  expect(screen.queryByTestId("all-gates-dashboard")).toBeNull();
});
it("preserves the remembered gate despite a nearer GPS gate for a gatekeeper", async () => {
  duty.vendorRole = "gatekeeper";
  saveGateSelection({userId:1},1,"gate");
  const original = Object.getOwnPropertyDescriptor(navigator, "geolocation");
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: (receive: PositionCallback) => {
        receive({ coords: { latitude: 35, longitude: -98 } } as GeolocationPosition);
        return 1;
      },
      clearWatch: vi.fn(),
    },
  });
  const base = api.getMockImplementation()!;
  const gates = [
    { id: "gate", siteId: 1, name: "Gate 1", latitude: 35.01, longitude: -98 },
    { id: "gate-2", siteId: 2, name: "Gate 2", latitude: 35.0001, longitude: -98 },
    { id: "closed", siteId: 2, name: "Closed", latitude: 35, longitude: -98, active: false },
  ];
  api.mockImplementation(async (path: string) => {
    if (path === "/selector-options") return { sites: [{ id: 1, name: "Site 1" }, { id: 2, name: "Site 2" }], gates };
    if (path === "/map?includeInactive=true") return { gates };
    if (path === "/sites") return { sites: [{ id: 1, name: "Site 1" }, { id: 2, name: "Site 2" }] };
    if (path.startsWith("/stations")) return { stations: gates.filter(gate => gate.active !== false && path.endsWith(String(gate.siteId))) };
    return base(path);
  });
  try {
    mount();
    await waitFor(() => expect(api).toHaveBeenCalledWith("/gate/state?purpose=assume"));
    await waitFor(()=>expect(screen.getByRole("combobox", { name: "changeOver.site | changeOver.gate" }).textContent).toContain("Site 1 | Gate 1"));
    expect(api).not.toHaveBeenCalledWith("/closed/state");
    expect(api.mock.calls.every(([, body]) => body === undefined)).toBe(true);
  } finally {
    cleanup();
    if (original) Object.defineProperty(navigator, "geolocation", original);
    else Reflect.deleteProperty(navigator, "geolocation");
  }
});
it("opens an exact historical note independently of the date filter and marks only a visible note viewed", async () => {
  const oldUrl = window.location.href;
  const observe = vi.fn(), disconnect = vi.fn();
  let intersect: IntersectionObserverCallback = () => {};
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: IntersectionObserverCallback) { intersect = callback; }
    observe = observe; disconnect = disconnect;
  });
  window.history.replaceState({}, "", "/gate/shift-notes?siteId=1&stationId=gate&handoffId=old-note");
  const base = api.getMockImplementation()!;
  api.mockImplementation(async (path: string, body?: unknown) => path === "/gate/notes?handoffId=old-note" ? {
    rows: [{ id: "old-note", outgoing_name: "Past gatekeeper", incoming_name: "Relief", filed_at: "2026-08-01T10:00:00Z", acknowledged_at: "2026-08-02T10:00:00Z", notes: "Exact old shift note", summary: { facts: [] }, snapshot, viewed_at: null }], actions: [],
  } : path.endsWith("/viewed") ? { viewed: true } : base(path, body));
  try {
    mount(true);
    expect(await screen.findByText("Exact old shift note")).toBeTruthy();
    expect(api).toHaveBeenCalledWith("/gate/notes?handoffId=old-note");
    expect(screen.queryByLabelText("changeOver.range")).toBeNull();
    expect(screen.getByRole("link", { name: "changeOver.allShiftNotes" }).getAttribute("href")).toBe("/gate/shift-notes?siteId=1&stationId=gate");
    expect(document.getElementById("gate-shift-notes-page-header-native-slot")?.dataset.fallbackHref).toBe("/site-security?siteId=1&stationId=gate");
    expect(document.getElementById("gate-all-shift-notes-native-slot")?.getAttribute("href")).toBe("/gate/shift-notes?siteId=1&stationId=gate");
    expect(screen.queryByText("changeOver.older")).toBeNull();
    expect(api.mock.calls.some(([path]) => path.endsWith("/viewed"))).toBe(false);
    act(() => intersect([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/gate/notes/old-note/viewed", {}));
  } finally {
    window.history.replaceState({}, "", oldUrl);
    vi.unstubAllGlobals();
  }
});
it("marks linked Shift Note empty results for native status rendering", async () => {
  const oldUrl = window.location.href;
  window.history.replaceState({}, "", "/gate/shift-notes?siteId=1&stationId=gate&handoffId=missing-note");
  const base = api.getMockImplementation()!;
  api.mockImplementation(async (path: string, body?: unknown) => path === "/gate/notes?handoffId=missing-note" ? { rows: [], actions: [] } : base(path, body));
  try {
    mount(true);
    await waitFor(() => expect(document.querySelector('[data-gate-linked-status-native-slot="no-notes"]')?.textContent).toBe("changeOver.noNotes"));
    expect(screen.queryByText("changeOver.older")).toBeNull();
  } finally {
    window.history.replaceState({}, "", oldUrl);
  }
});
it.each([
  ["gatekeeper", true, true],
  ["gate_supervisor", true, true],
  ["gatekeeper", false, false],
  ["office", true, false],
])("limits Next Actions to on-duty gatekeepers (%s, %s)", async (vendorRole, onShift, visible) => {
  duty.vendorRole = vendorRole as string;
  duty.onShift = onShift as boolean;
  mountStation();
  await screen.findByRole("heading", { name: "Prepare Shift Handoff" });
  expect(Boolean(screen.queryByLabelText("handoffDesk.nextActions"))).toBe(visible);
});
it.each([[1,true],[2,false]])("shows on-duty guidance only at the managed worker's granted site (%s)",async(managedSiteId,visible)=>{
  duty.onShift=true;duty.vendorRole="field";duty.managedSiteId=managedSiteId as number;
  mountStation();await screen.findByRole("heading",{name:"Prepare Shift Handoff"});
  expect(Boolean(screen.queryByLabelText("handoffDesk.nextActions"))).toBe(visible);
});
it("keeps the coverage map off the Dashboard", () => {
  mount(false);
  expect(screen.queryByRole("region", { name: "Gate coverage map" })).toBeNull();
});
it("uses shared authorized discovery for historical gates without an extra discovery waterfall", async () => {
  mount(true);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/selector-options"));
  expect(api).toHaveBeenCalledWith("/selector-options");
});
function mount(history = false, station = false, controlsTarget?: HTMLElement) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  caches.push(cache);
  render(
    <QueryClientProvider client={cache}>
      <GateChangeOverPage history={history} stationPanel={station ? {siteId:1,stationId:"gate",onDuty:duty.onShift,controlsTarget} : undefined} />
    </QueryClientProvider>,
  );
  return cache;
}
function mountStation() { const previous=window.location.href; window.history.replaceState(null,"","?handoff=1"); const cache=mount(false,true); window.history.replaceState(null,"",previous); return cache; }
it("does not clear or overwrite shared gate selection from an embedded station panel", async () => {
  saveGateSelection({userId:1},2,"other-gate");
  mount(false,true);
  await waitFor(()=>expect(api).toHaveBeenCalledWith("/selector-options"));
  await act(async()=>{});
  expect(readGateSelection({userId:1})).toEqual({siteId:"2",stationId:"other-gate"});
});
it("places watch actions in the Check-ins footer while keeping the handoff desk outside it", async () => {
 const footer=document.createElement("div");document.body.append(footer);onTestFinished(()=>footer.remove());
 mount(false,true,footer);
 expect(within(footer).getByRole("button",{name:"Prepare Handoff"})).toBeTruthy();
 expect(footer.querySelectorAll("button")).toHaveLength(2);
 await waitFor(()=>expect((within(footer).getByRole("button",{name:"Prepare Handoff"}) as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(within(footer).getByRole("button",{name:"Prepare Handoff"}));
 const desk=await screen.findByRole("region",{name:"Prepare Shift Handoff"});
 expect(footer.contains(desk)).toBe(false);
 expect(screen.getByRole("button",{name:"Close handoff"})).toBeTruthy();
});
it("keeps the SiteCom watch control disabled until the selected gate state loads", async () => {
 const base=api.getMockImplementation()!; let resolveState!:(value:ReturnType<typeof state>)=>void;
 api.mockImplementation(path=>path==="/gate/state?purpose=assume"?new Promise(resolve=>{resolveState=resolve;}):base(path));
 mount(false,true);
 expect((screen.getByRole("button",{name:"Assume Watch"}) as HTMLButtonElement).disabled).toBe(true);
 await waitFor(()=>expect(api).toHaveBeenCalledWith("/gate/state?purpose=assume"));
 await act(async()=>resolveState(state()));
 await readyDashboardButton("Release Watch");
});
it("keeps the SiteCom handoff visible with a friendly state failure", async () => {
 const base=api.getMockImplementation()!;api.mockImplementation(path=>path==="/gate/state?purpose=assume"?Promise.reject(new Error("State unavailable")):base(path));
 mountStation();await screen.findByRole("region",{name:"Prepare Shift Handoff"});
 await screen.findByText("Gate watch could not be loaded. Please retry.");
 expect(screen.queryByText("State unavailable")).toBeNull();
 expect((screen.getByRole("button",{name:"Assume Watch"}) as HTMLButtonElement).disabled).toBe(true);
});
it("shows the standard back control and branded Dashboard icon", () => {
  mount();
  expect(screen.getByTestId("button-back")).not.toBeNull();
  expect(screen.getByTestId("gate-dashboard-header-icon").getAttribute("class")).not.toContain("card-icon-drop-shadow");
  expect(screen.getByRole("heading", { level: 1, name: "changeOver.gateDashboardTitle" })).not.toBeNull();
});
it("does not show refresh or a raw dashboard connection failure", async () => {
  const base = api.getMockImplementation()!;
  api.mockImplementation((path, body) => path === "/sites" ? Promise.reject(new Error("Unable to connect: internal failure")) : base(path, body));
  mount();
  await waitFor(() => expect(api).toHaveBeenCalledWith("/selector-options"));
  expect(screen.queryByText("Unable to connect: internal failure")).toBeNull();
  expect(screen.queryByRole("button", { name: "Refresh dashboard" })).toBeNull();
});
it("keeps Save handoff gray at rest and branded on hover without requiring notes", async () => {
  const base = api.getMockImplementation()!;
  api.mockImplementation((path, body) => path.split("?")[0].endsWith("/state")
    ? { ...state(), preparation: null }
    : base(path, body));
  mountStation();
  const button = await readyDashboardButton("Sign Handoff");
  expect((button as HTMLButtonElement).disabled).toBe(false);
  expect(button.className).toContain("vendor-mini-card-button");
});
it("does not render the retired task hopper in handoff preparation", async () => {
 mountStation();await screen.findByRole("heading",{name:"Prepare Shift Handoff"});
 expect(screen.queryByTestId("shared-gate-hopper")).toBeNull();
 expect(screen.queryByRole("tab",{name:"changeOver.openItems"})).toBeNull();
});
it("combines outgoing actions and notes in one handoff card with an optional saved preview", async () => {
  mountStation(); await waitFor(()=>expect(document.getElementById("gate-watch-native-slot")?.dataset.phase).toBe("ready"));
  const handoff = await screen.findByRole("region", { name: "Prepare Shift Handoff" });
  const actions = within(handoff).queryByRole("region", { name: "changeOver.carryForward" });
  const notesPanel = screen.getByRole("region", { name: "Add shift notes" });
  expect(actions).toBeNull();
  expect(handoff.contains(notesPanel)).toBe(true);
  expect(within(notesPanel).getByRole("heading", { level: 3, name: "Add Shift Notes" })).not.toBeNull();
  expect(within(notesPanel).getAllByRole("textbox")).toHaveLength(1);
  expect(within(notesPanel).getByRole("textbox", { name: "New shift note" }).getAttribute("rows")).toBe("2");
  expect(within(handoff).queryByText("handoffDesk.independent")).toBeNull();
  expect(within(handoff).getByText("handoffDesk.previewSaved").parentElement?.tagName).toBe("DETAILS");
  expect(screen.queryByRole("region", { name: "changeOver.review" })).toBeNull();
  expect(screen.getAllByRole("region", { name: "Prepare Shift Handoff" })).toHaveLength(1);
});
it("keeps handoff preparation separate from incoming watch assumption", async () => {
 duty.onShift=true;useIncoming();mountStation();
 await screen.findByRole("heading",{name:"Prepare Shift Handoff"});
 expect(screen.queryByTestId("shared-gate-hopper")).toBeNull();
 expect(screen.queryByRole("button",{name:"handoffDesk.assume"})).toBeNull();
 expect((screen.getByRole("button",{name:"Sign Handoff"}) as HTMLButtonElement).disabled).toBe(true);
});
it("expands each live snapshot counter in place and retains the matching Gate Log filter", async () => {
  render(<ShiftSnapshotView snapshot={snapshot} historyBaseHref="/gate/history?siteId=1&stationId=gate&range=current_shift" />);
  for (const metric of Object.keys(snapshot.metrics)) {
    const label = screen.getByText(`changeOver.${metric}`);
    const row = screen.getByTestId(`dashboard-metric-${metric}`);
    expect(row.contains(label)).toBe(true);
    expect(row.tagName).toBe("DETAILS");
    expect(row.hasAttribute("open")).toBe(false);
    fireEvent.click(row.querySelector("summary")!);
    expect(row.hasAttribute("open")).toBe(true);
    expect(within(row).getByRole("link", { name: "Open Gate Log" }).getAttribute("href")).toContain("range=current_shift");
  }
});
it("limits Shift Notes to one year and uses branded compact fields", async () => {
  mount(true);
  const card = screen.getByTestId("shift-notes-main-card");
  expect(screen.getByTestId("button-back")).not.toBeNull();
  expect(screen.getByTestId("shift-notes-header-icon").getAttribute("class")).not.toContain("card-icon-drop-shadow");
  expect(card.classList.contains("app-card-surface")).toBe(true);
  expect(card.contains(screen.getByRole("combobox", { name: "changeOver.site" }))).toBe(true);
  expect(card.contains(screen.getByRole("textbox", { name: "changeOver.search" }))).toBe(true);
  expect(card.contains(await screen.findByText("changeOver.noNotes"))).toBe(true);
  const range = screen.getByRole("combobox", { name: "changeOver.range" });
  expect(Array.from(range.querySelectorAll("option"), (option) => option.value)).toEqual([
    "7", "30", "90", "365",
  ]);
  for (const field of [
    screen.getByRole("combobox", { name: "changeOver.site" }),
    screen.getByRole("combobox", { name: "changeOver.gate" }),
    range,
    screen.getByRole("textbox", { name: "changeOver.search" }),
  ]) {
    expect(field.classList.contains("hub-branded-field")).toBe(true);
  }
});

function incomingState() { return { ...state(), shift: { ...state().shift, operator_id: 2 } }; }
function useIncoming() {
  const base = api.getMockImplementation()!;
  api.mockImplementation((path, body) => path.split('?')[0].endsWith('/state') ? incomingState() : base(path, body));
}
it('adds a shift note without assuming a watch or ending a paid shift', async () => {
  const base = api.getMockImplementation()!;
  api.mockImplementation((path, body) => path.split('?')[0].endsWith('/state') ? { ...state(), preparation: null } : base(path, body));
  mountStation();
  fireEvent.change(await screen.findByRole('textbox', { name: 'New shift note' }), { target: { value: 'Barrier inspection due before the next delivery.' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Add shift note' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/gate/notes/add', expect.objectContaining({text: 'Barrier inspection due before the next delivery.',expectedWatchId:'watch-outgoing',operationId:expect.any(String)})));
  expect(api.mock.calls.some(([path]) => /\/(watch\/assume|transfer|logout|start|end)$/.test(path))).toBe(false);
});
it('uses one explicit reviewed-assumption action bound to the saved handoff and current revision', async () => {
  useIncoming(); mount(false,true);
  const assume = await readyDashboardButton('Assume Watch');
  expect(screen.queryByRole('checkbox', { name: 'changeOver.acknowledge' })).toBeNull();
  expect(api.mock.calls.some(([path]) => path.endsWith('/watch/assume'))).toBe(false);
  fireEvent.click(assume);
  await confirmFlyout();
  await waitFor(() => expect(api).toHaveBeenCalledWith('/gate/watch/assume', expect.objectContaining({ source: 'web', preparationId: 'prep', reviewedRevision: 'a', acknowledged: true, operationId: expect.any(String) })));
});
it('opens review after watch activity changes without assuming immediately', async () => {
  useIncoming(); const cache = mount(false,true);
  await readyDashboardButton('Assume Watch');
  cache.setQueryData(['change-over-state', 1, undefined, undefined, undefined, 'gate'], { ...incomingState(), stale: true, snapshot: { ...snapshot, revision: 'b' } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Assume Watch', hidden:true }) as HTMLButtonElement).disabled).toBe(false));
  expect(api.mock.calls.some(([path]) => path.endsWith('/watch/assume'))).toBe(false);
});
it('assumes a reviewed watch using the signed-in account without credentials or a session switch', async () => {
  useIncoming(); mount(false,true);
  const review = await readyDashboardButton('Assume Watch');
  expect((review as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByLabelText('changeOver.password')).toBeNull();
  expect(screen.queryByRole('checkbox')).toBeNull();
  fireEvent.click(review);
  await confirmFlyout();
  await waitFor(() => expect(api).toHaveBeenCalledWith('/gate/watch/assume', expect.objectContaining({ source: 'web', preparationId: 'prep', reviewedRevision: 'a', acknowledged: true, operationId: expect.any(String) })));
  expect(api.mock.calls.some(([path]) => /\/(authenticate|transfer|start)$/.test(path))).toBe(false);
});
it('allows opening review when the saved and live revisions differ', async () => {
  useIncoming(); const cache = mount(false,true);
  await readyDashboardButton('Assume Watch');
  await act(async () => { cache.setQueryData(['change-over-state', 1, undefined, undefined, undefined, 'gate'], { ...incomingState(), snapshot: { ...snapshot, revision: 'b' } }); });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Assume Watch', hidden:true }) as HTMLButtonElement).disabled).toBe(false));
  expect(api.mock.calls.some(([path]) => path.endsWith('/watch/assume'))).toBe(false);
});
it('disables explicit reviewed watch assumption when offline', async () => {
  useIncoming(); mount(false,true);
  await readyDashboardButton('Assume Watch');
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  fireEvent(window, new Event('offline'));

  expect((screen.getByRole('button', { name: 'Assume Watch', hidden:true }) as HTMLButtonElement).disabled).toBe(true);
  expect(api.mock.calls.some(([path]) => path.endsWith('/watch/assume'))).toBe(false);
});
it('keeps the top Workday card limited to the Site | Gate selector', async () => {
  mount();
  const workday = await screen.findByRole('region', { name: 'Workday' });
  expect(within(workday).queryByRole('switch', { name: 'Shift' })).toBeNull();
  expect(within(workday).queryByRole('switch', { name: 'On Call' })).toBeNull();
  const select = within(workday).getByRole('combobox', { name: 'changeOver.site | changeOver.gate' });
  expect(select.className).toContain('gate-dashboard-location-select');
  expect(within(screen.getByTestId('gate-gps-indicator')).getByRole('combobox')).toBe(select);
  expect(within(workday).queryByRole('button', { name: 'watch.handover' })).toBeNull();
  expect(within(workday).queryByRole('button', { name: 'watch.assume' })).toBeNull();
  expect(screen.getAllByRole('combobox')).toHaveLength(1);
});

it('returns from the Dashboard to Work Hub through its back link', async () => {
  mount();
  expect((await screen.findByTestId('button-back')).getAttribute('href')).toBe('/work-hub');
});

it('does not duplicate the original watch command while canonical recovery is pending', async () => {
  const base=api.getMockImplementation()!;
  let current=incomingState(), attempts=0;
  api.mockImplementation(async (path,body) => {
    if(path.split('?')[0].endsWith('/state')) return current;
    if(path.includes('/watch/operations/')) return {receipt:null};
    if(path.endsWith('/watch/assume')) { attempts++; if(attempts===1) { current={...incomingState(),preparation:{...state().preparation,id:'later-prep'},snapshot:{...snapshot,revision:'later'}}; throw new Error('Lost response'); } return {id:'original'}; }
    return base(path,body);
  });
  const cache=mount(false,true);
  fireEvent.click(await readyDashboardButton('Assume Watch'));
  await confirmFlyout();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Lost response')).toBeNull();
  await cache.invalidateQueries({queryKey:['change-over-state']});
  expect(screen.getByRole('button',{name:'Check assumption'})).toBeTruthy();
  const writes=api.mock.calls.filter(([path])=>path.endsWith('/watch/assume'));
  expect(writes).toHaveLength(1);
});

it('retries the immutable original watch command only after an explicit null-receipt readback', async () => {
  const base = api.getMockImplementation()!;
  let current = incomingState();
  let attempts = 0;
  api.mockImplementation(async (path, body) => {
    if (path.split('?')[0].endsWith('/state')) return current;
    if (path.includes('/watch/operations/')) return { receipt: null };
    if (path.endsWith('/watch/assume')) {
      attempts++;
      if (attempts === 1) throw new Error('Lost original response');
      return { id: 'original-watch-receipt' };
    }
    return base(path, body);
  });
  const cache = mount(false,true);
  fireEvent.click(await readyDashboardButton('Assume Watch'));
  await confirmFlyout();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Lost original response')).toBeNull();
  const original = structuredClone(api.mock.calls.find(([path]) => path.endsWith('/watch/assume'))!);
  current = { ...incomingState(), preparation: { ...state().preparation, id: 'later-preparation', notes: 'Later notes' }, snapshot: { ...snapshot, revision: 'later-revision' }, stale: true };
  await act(async () => { await cache.invalidateQueries({ queryKey: ['change-over-state'] }); });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Assume Watch', hidden:true }) as HTMLButtonElement).disabled).toBe(true));
  expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(1);
  const beforeRetry = api.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Check assumption' }));
  await waitFor(() => expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(2));
  const retries = api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'));
  expect(retries[1]).toEqual(original);
  expect(retries[1][1]).toEqual(expect.objectContaining({ preparationId: 'prep', reviewedRevision: 'a', acknowledged: true }));
  expect(api.mock.calls.slice(beforeRetry)[0][0]).toBe(`/gate/watch/operations/${original[1].operationId}`);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Check assumption' })).toBeNull());
});

it('does not resend an uncertain watch command when canonical readback fails', async () => {
  const base = api.getMockImplementation()!;
  api.mockImplementation(async (path, body) => {
    if (path.split('?')[0].endsWith('/state')) return incomingState();
    if (path.includes('/watch/operations/')) throw new Error('Cannot read watch receipt');
    if (path.endsWith('/watch/assume')) throw new Error('Lost response');
    return base(path, body);
  });
  mount(false,true);
  fireEvent.click(await readyDashboardButton('Assume Watch'));
  await confirmFlyout();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Lost response')).toBeNull();
  const beforeCheck = api.mock.calls.filter(([path]) => path.includes('/watch/operations/')).length;
  fireEvent.click(screen.getByRole('button', { name: 'Check assumption' }));
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Cannot read watch receipt')).toBeNull();
  expect(api.mock.calls.filter(([path]) => path.includes('/watch/operations/')).length).toBeGreaterThan(beforeCheck);
  expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Check assumption' })).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Assume Watch', hidden:true }) as HTMLButtonElement).disabled).toBe(true);
});

it('keeps initial no-watch assumption disabled after a lost response and failed receipt readback', async () => {
  const base = api.getMockImplementation()!;
  api.mockImplementation(async (path, body) => {
    if (path.split('?')[0].endsWith('/state')) return { ...state(), shift: null, preparation: null, snapshot: null };
    if (path.includes('/watch/operations/')) throw new Error('Cannot verify initial watch request');
    if (path.endsWith('/watch/assume')) throw new Error('Lost initial watch response');
    return base(path, body);
  });
  mount(false,true);
  const assume = await readyDashboardButton('Assume Watch') as HTMLButtonElement;
  expect(assume.disabled).toBe(false);
  fireEvent.click(assume);
  await confirmFlyout();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Lost initial watch response')).toBeNull();
  await waitFor(() => expect(assume.disabled).toBe(true));
  const original = api.mock.calls.find(([path]) => path.endsWith('/watch/assume'))!;
  expect(original[1]).toMatchObject({ operationId: expect.any(String), source: 'web', expectedWatchId:null,allowUnprepared:true });
  fireEvent.click(assume);
  expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(1);

  const beforeCheck = api.mock.calls.filter(([path]) => path.includes('/watch/operations/')).length;
  fireEvent.click(screen.getByRole('button', { name: 'Check assumption' }));
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Cannot verify initial watch request')).toBeNull();
  expect(api.mock.calls.filter(([path]) => path.includes('/watch/operations/')).length).toBeGreaterThan(beforeCheck);
  expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(1);
  expect(assume.disabled).toBe(true);
  expect(screen.getByRole('button', { name: 'Check assumption' })).toBeTruthy();
});

it('accepts an existing canonical receipt without resending the watch command', async () => {
  const base = api.getMockImplementation()!;
  let receipt: { id: string } | null = null;
  api.mockImplementation(async (path, body) => {
    if (path.split('?')[0].endsWith('/state')) return incomingState();
    if (path.includes('/watch/operations/')) return { receipt };
    if (path.endsWith('/watch/assume')) throw new Error('Lost response');
    return base(path, body);
  });
  mount(false,true);
  fireEvent.click(await readyDashboardButton('Assume Watch'));
  await confirmFlyout();
  await waitFor(()=>expect((screen.getByRole('button',{name:'Check assumption'}) as HTMLButtonElement).disabled).toBe(false));expect(screen.queryByText('Lost response')).toBeNull();
  receipt = { id: 'saved-watch-receipt' };
  const beforeCheck = api.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Check assumption' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Check assumption' })).toBeNull());
  expect(api.mock.calls.slice(beforeCheck).some(([path]) => path.includes('/watch/operations/'))).toBe(true);
  expect(api.mock.calls.filter(([path]) => path.endsWith('/watch/assume'))).toHaveLength(1);
  expect(api.mock.calls.slice(beforeCheck).some(([path]) => path.split('?')[0].endsWith('/state'))).toBe(true);
});

it.each(["self", "22"])("uses the single Recover Shift action for dropdown choice %s", async (target) => {
  const base = api.getMockImplementation()!;
  const current = { ...state(), supervisor: true, shift: { ...state().shift, operator_id: 9 } };
  api.mockImplementation(async (path, body) => {
    if (path.split("?")[0].endsWith("/state")) return current;
    if (path.endsWith("/recovery-operators")) return { operators: [
      { userId: 9, membershipId: 99, name: "Outgoing", companyName: "Company" },
      { userId: 1, membershipId: 11, name: "Me", companyName: "Company" },
      { userId: 2, membershipId: 22, name: "Available", companyName: "Company" },
    ] };
    return base(path, body);
  });
  mount();
  const panel = await screen.findByRole("region", { name: "changeOver.supervisor" });
  const selector = within(panel).getByRole("combobox", { name: "changeOver.recoveryReplacement" });
  await within(selector).findByRole("option", { name: "Available · Company" });
  expect((selector as HTMLSelectElement).options[0].text).toBe("changeOver.recoverySelf");
  expect((selector as HTMLSelectElement).value).toBe("self");
  expect(within(panel).getAllByRole("button")).toHaveLength(1);
  fireEvent.change(within(panel).getByLabelText("changeOver.reason"), { target: { value: "Outgoing operator unavailable" } });
  fireEvent.change(selector, { target: { value: target } });
  fireEvent.click(within(panel).getByRole("button", { name: "changeOver.recover" }));
  await waitFor(() => expect(api.mock.calls.some(([path]) => path.endsWith("/recover"))).toBe(true));
  const command = api.mock.calls.find(([path]) => path.endsWith("/recover"))![1];
  expect(command).toEqual({ expectedShiftId: "watch-outgoing", reason: "Outgoing operator unavailable", acknowledged: true,
    ...(target === "self" ? {} : { targetMembershipId: 22 }),
  });
});

it("keeps watch, tasks, activity and handoff off the simplified Dashboard", async () => {
 mount();await waitFor(()=>expect(api).toHaveBeenCalledWith("/gate/state?purpose=assume"));
 for(const name of ["Gate activity","On site","Watch & handover","handoffDesk.title"])expect(screen.queryByRole("region",{name})).toBeNull();
 expect(screen.getByRole("region",{name:"Workday"})).toBeTruthy();
});

async function confirmFlyout(){const action=await screen.findByRole("button",{name:"ASSUME"});await waitFor(()=>expect((action as HTMLButtonElement).disabled).toBe(false));fireEvent.click(action);}

it("requires a signed handoff before release and signs the saved brief without opening review", async () => {
 const base=api.getMockImplementation()!;let signed=false;
 api.mockImplementation(async (path,body)=>{
   if(path==="/gate/handoff/sign") {signed=true;return {};}
   if(path==="/gate/state?purpose=assume") {const value=state();return signed?{...value,preparation:{...value.preparation,summary:{...value.preparation.summary,signature:{name:"Outgoing",signedAt:"2026-12-13T00:00:00Z"}}}}:value;}
   return base(path,body);
 });
 mount(false,true);
 fireEvent.click(await readyDashboardButton("Release Watch"));
 const sign=await readyDashboardButton("Sign Handoff");
 expect(sign.classList.contains("gate-handoff-sign-pulse")).toBe(true);
 expect(screen.queryByRole("region",{name:"Prepare Shift Handoff"})).toBeNull();
 expect(api.mock.calls.some(([path])=>path==="/gate/watch/release")).toBe(false);
 fireEvent.click(sign);
 await waitFor(()=>expect(api).toHaveBeenCalledWith("/gate/handoff/sign",expect.objectContaining({expectedWatchId:"watch-outgoing",expectedPreparationId:"prep",notes:"Barrier note",operationId:expect.any(String)})));
 await readyDashboardButton("Prepare Handoff");
 await waitFor(()=>expect(JSON.parse(document.getElementById("gate-watch-native-slot")!.dataset.current!).preparation.summary.signature).toBeTruthy());
 expect(api.mock.calls.some(([path])=>path==="/gate/watch/release")).toBe(false);
 fireEvent.click(await readyDashboardButton("Release Watch"));
 await waitFor(()=>expect(api.mock.calls.some(([path])=>path==="/gate/watch/release")).toBe(true));
});
it("uses the composer to save notes without a separate draft field or button",async()=>{
 mountStation();await screen.findByRole("button",{name:"Add shift note"});
 expect(screen.queryByRole("textbox",{name:"Handoff notes"})).toBeNull();
 expect(screen.queryByRole("button",{name:"Save draft"})).toBeNull();
 expect(api.mock.calls.some(([path])=>path==="/gate/handoff/sign")).toBe(false);
});
