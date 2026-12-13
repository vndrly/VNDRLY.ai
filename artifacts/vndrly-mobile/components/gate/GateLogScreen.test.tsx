import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readVoicePageContext } from "@workspace/gate-booth";

const m = vi.hoisted(() => ({
  params: {} as Record<string, string>, data: {} as Record<string, unknown>, setParams: vi.fn(), apiFetch: vi.fn(async (..._args: unknown[]) => ({})), save: vi.fn(),
  resolve: null as null | ((id: string, value?: string) => unknown), controlPaths: [] as string[], workflows: [] as { id: string }[],
  exportFilters: null as unknown, recordId: null as string | null, role: "admin",
}));
vi.mock("expo-router", () => ({ router: { setParams: m.setParams, push: vi.fn() }, useLocalSearchParams: () => m.params, useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, []) }));
vi.mock("@tanstack/react-query", () => ({
  queryOptions: (options: unknown) => options,
  useQuery: (options: { queryKey: unknown[]; enabled?: boolean }) => {
    const data = options.enabled === false ? undefined : m.data[String(options.queryKey[0])];
    return { data, isSuccess: data !== undefined, isPending: data === undefined, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() };
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn(async () => {}) }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00ffff", text: "white" }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 2, role: m.role }, activeMembershipId: 7 }) }));
vi.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => m.apiFetch(...args) }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: vi.fn() }));
vi.mock("@/lib/gate-arrivals-api", () => ({ gateArrivalsApi: { list: vi.fn() } }));
vi.mock("@/lib/gate-selection", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/gate-selection")>(), useGateSelection: () => ({ selection: null, save: m.save }) }));
vi.mock("@/lib/page-back", () => ({ pageBack: vi.fn() }));
vi.mock("@/lib/askv-client-tools", () => ({ registerAskVControlResolver: (paths: string[], resolve: any) => { m.controlPaths = paths; m.resolve = resolve; return () => { m.resolve = null; }; } }));
vi.mock("./GatePageNextSteps", () => ({ default: (props: any) => { m.workflows = props.workflows; return null; } }));
vi.mock("./GateMapToolbar", () => ({ thinDarkScrollbar: {} }));
vi.mock("@/components/AskVPttButton", () => ({ default: () => <div data-testid="askv-ptt" /> }));
vi.mock("@/components/SphereBackButton", () => ({ default: (props: any) => <button data-testid={props.testID} aria-label={props.accessibilityLabel} onClick={props.onPress} /> }));
vi.mock("@/components/GateSiteGateSelect", () => ({ default: () => <div data-testid="site-gate" /> }));
vi.mock("./GateLogExportNative", () => ({ default: (props: any) => { m.exportFilters = props.filters; return <div data-testid="export" />; } }));
vi.mock("./GateLogQueryNative", () => ({ default: () => <div data-testid="query" /> }));
vi.mock("./GateLogRecordDetailsNative", () => ({ default: (props: any) => { m.recordId = props.recordId; return null; } }));
vi.mock("./GateLogArrivalDetailsNative", () => ({ default: () => null }));
import GateLogScreen from "./GateLogScreen";

const hour = 3_600_000;
const rows = () => [
  { id: "visit:11", name: "Ana Onsite", company: "Acme", checkInTime: new Date(Date.now() - hour).toISOString(), checkOutTime: null, admissionStatus: "admitted", checkInGpsEvidence: { status: "mismatch" } },
  { id: "visit:12", name: "Bo Gone", checkInTime: new Date(Date.now() - 3 * hour).toISOString(), checkOutTime: new Date(Date.now() - 2 * hour).toISOString() },
];
const context = () => readVoicePageContext("/gate-history")!;
beforeEach(() => {
  m.params = {}; m.role = "admin"; m.recordId = null; m.exportFilters = null; vi.clearAllMocks();
  m.data = {
    "native-gate-selector-options-v1": {sites:[{ id: 9, name: "Demo site" }, { id: 10, name: "North site" }],gates:[{ id: "g1", name: "Main gate", siteId: 9, siteName: "Demo site" }, { id: "g2", name: "Back gate", siteId: 10, siteName: "North site" }]},
    "gate-history-stations": { stations: [{ id: "g1", name: "Main gate" }] },
    "gate-log-report": rows(),
  };
});
afterEach(cleanup);

it("uses the Gate page header with no description and renders the card before records load", () => {
  m.data = {};
  render(<GateLogScreen />);
  expect(screen.getByRole("heading", { name: "gatekeeper.historyTitle" })).toBeTruthy();
  expect(screen.queryByText(/Review and export Gate activity/)).toBeNull();
  expect(screen.getByTestId("gate-history-card")).toBeTruthy();
  expect(screen.queryByText(/Current site movements/)).toBeNull();
});

it("gives Ask V the displayed records, the route parameters and the records view she waits on", async () => {
  m.params = { siteId: "9", stationId: "g1", range: "24h" };
  render(<GateLogScreen />);
  await waitFor(() => expect(context()?.recordsView?.total).toBe(2));
  const page = context();
  expect(m.controlPaths).toEqual(["/gate-history", "/gate/history"]);
  expect(page.parameters).toMatchObject({ siteId: "9", stationId: "g1", range: "24h", recordType: "all" });
  const lines = page.sections!.find(section => section.id === "gate-log")!.lines;
  expect(lines).toContain("Site | Gate: Demo site | Main gate.");
  expect(lines.some(line => line.startsWith("Ana Onsite · gatekeeper.onSiteTab · Acme") && line.includes("Location Flag: Outside geofence") && line.includes("Check out available"))).toBe(true);
  expect(page.pageControls!.map(control => control.id)).toEqual(expect.arrayContaining(["site-gate", "traffic-view", "search", "range", "record-type", "open-record", "check-out-visit:11", "next-page", "page", "back"]));
});

it("switches gates, views and filters when Ask V asks", async () => {
  m.params = { siteId: "9", stationId: "g1" };
  render(<GateLogScreen />);
  await waitFor(() => expect(m.resolve).toBeTruthy());
  act(() => { expect(m.resolve!("site-gate", "Back gate")).toBe(true); });
  await waitFor(() => expect(context().parameters).toMatchObject({ siteId: "10", stationId: "g2" }));
  expect(m.save).toHaveBeenCalledWith(10, "g2");
  act(() => { expect(m.resolve!("traffic-view", "Checked In")).toBe(true); });
  await waitFor(() => expect(context().parameters?.recordType).toBe("on_site"));
  act(() => { expect(m.resolve!("record-type", "Flagged")).toBe(true); });
  await waitFor(() => expect(context().parameters?.recordType).toBe("flagged"));
  expect(m.exportFilters).toMatchObject({ siteId: 10, stationId: "g2", recordType: "flagged" });
  act(() => { expect(m.resolve!("search", "Acme")).toBe(true); });
  await waitFor(() => expect(context().parameters?.search).toBe("Acme"));
  expect(m.resolve!("range", "fortnight")).toMatch(/^Choose one of/);
});

it("checks a record out only after confirmation, and opens records", async () => {
  m.params = { siteId: "9", stationId: "g1" };
  render(<GateLogScreen />);
  await waitFor(() => expect(m.resolve).toBeTruthy());
  expect(m.resolve!("check-out-visit:11")).toMatch(/explicit confirmation/);
  expect(m.apiFetch).not.toHaveBeenCalledWith(expect.stringContaining("resolve-stale"), expect.anything());
  await act(async () => { expect(m.resolve!("check-out-visit:11", "confirmed")).toBe(true); });
  expect(m.apiFetch).toHaveBeenCalledWith("/api/visits/gate/11/resolve-stale", expect.objectContaining({ method: "POST" }));
  act(() => { expect(m.resolve!("open-record", "Bo Gone")).toBe(true); });
  await waitFor(() => expect(m.recordId).toBe("visit:12"));
});

it("keeps fullscreen in the header and export just left of the next-page button", () => {
  const standalone = render(<GateLogScreen />);
  expect(screen.queryByTestId("gate-site-log-fullscreen")).toBeNull();
  standalone.unmount();
  render(<GateLogScreen embedded />);
  const expand = screen.getByTestId("gate-site-log-fullscreen");
  const exportButton = screen.getByTestId("export");
  expect(expand.compareDocumentPosition(exportButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Site Log" })).toBeTruthy();
  expect(exportButton.parentElement?.getAttribute("class")).toBeTruthy();
});

it("offers checkout correction only to people allowed to correct presence", async () => {
  m.role = "field_employee";
  m.params = { siteId: "9", stationId: "g1" };
  render(<GateLogScreen />);
  await waitFor(() => expect(context()?.recordsView?.total).toBe(2));
  expect(context().pageControls!.some(control => control.id.startsWith("check-out-"))).toBe(false);
  expect(m.workflows.map(workflow => workflow.id)).toEqual(expect.arrayContaining(["gate-log-review", "gate-log-export"]));
  expect(m.workflows.some(workflow => workflow.id === "gate-log-checkout")).toBe(false);
});

it("binds embedded Site Log to the master gate instead of route parameters", async () => {
 m.params = { siteId: "9", stationId: "g1" };
 const view = render(<GateLogScreen embedded masterSelection={{siteId:10,stationId:"g2"}} />);
 await waitFor(() => expect(m.exportFilters).toMatchObject({siteId:10,stationId:"g2"}));
 expect(screen.queryByTestId("site-gate")).toBeNull();
 expect(m.save).not.toHaveBeenCalled();
 view.rerender(<GateLogScreen embedded masterSelection={{siteId:9,stationId:"g1"}} />);
 await waitFor(() => expect(m.exportFilters).toMatchObject({siteId:9,stationId:"g1"}));
});
it("does not query all gates when the master selector has no gate", () => {
 render(<GateLogScreen embedded masterSelection={{siteId:0,stationId:""}} />);
 expect(m.exportFilters).toBeNull();
 expect(screen.getByText("Please select a gate above.")).toBeTruthy();
});

it("scrolls only embedded results and keeps filters, export and pagination outside", () => {
 m.params = {siteId:"9", stationId:"g1"};
 render(<GateLogScreen embedded masterSelection={{siteId:9,stationId:"g1"}} minHeight={530} />);
 const results = screen.getByTestId("gate-site-log-scroll");
 expect(results.contains(screen.getByTestId("query"))).toBe(false);
 expect(results.contains(screen.getByTestId("export"))).toBe(false);
 expect(results.contains(screen.getByRole("button",{name:"Previous records"}))).toBe(false);
 expect(results.contains(screen.getByRole("button",{name:"Next records"}))).toBe(false);
 expect(results.textContent).toContain("Ana Onsite");
});

it("shows only Checked In, Checked Out and All and opens the compact card", async()=>{
 m.params={siteId:"9",stationId:"g1"};
 render(<GateLogScreen/>);
 expect(screen.queryByRole("button",{name:"Arrivals"})).toBeNull();
 expect(screen.getByRole("button",{name:"Checked In"})).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Checked In"}));
 expect(screen.queryByRole("button",{name:"Bo Gone"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Checked Out"}));
 expect(screen.queryByRole("button",{name:"Ana Onsite"})).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Bo Gone"}));
 await waitFor(()=>expect(m.recordId).toBe("visit:12"));
 fireEvent.click(screen.getByRole("button",{name:"All"}));
 expect(screen.getByRole("button",{name:"Ana Onsite"})).toBeTruthy();
});
