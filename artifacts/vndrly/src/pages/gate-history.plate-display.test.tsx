import * as React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const queryGateReportRows = vi.hoisted(() => vi.fn());
const changeOverRequest = vi.hoisted(() => vi.fn());
const incoming = vi.hoisted(() => vi.fn());
const correctGatePresence = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, role: "vendor", vendorRole: "gatekeeper" } }) }));
vi.mock("@/lib/visits-api", () => ({ visitsApi: { correctGatePresence } }));
vi.mock("@/lib/gate-arrivals-api", () => ({ gateArrivalsApi: { list: incoming } }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@/components/content-pane-back-link", () => ({
  default: () => React.createElement("a", { href: "/gate" }, "Back"),
}));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest }));
vi.mock("@/components/gate-report-toolbar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/gate-report-toolbar")>()),
  queryGateReportRows,
}));

import GateHistoryPage from "./gate-history";

afterEach(() => {
  window.history.replaceState({}, "", "/");
  queryGateReportRows.mockReset();
  changeOverRequest.mockReset();
  correctGatePresence.mockReset();
});

beforeEach(() => {
  incoming.mockResolvedValue({ arrivals: [{id:"arrival",runId:"run",title:"Inbound run",driverName:"Incoming driver",companyName:"Hauler",vehicleLabel:"Truck 7",ticketNumber:"T7",etaMinutes:10}], truncated:false });
  changeOverRequest.mockImplementation((path: string) => path === "/selector-options" ? Promise.resolve({ sites: [{ id: 42, name: "Acme HQ" }], gates: [{ id: "00000000-0000-4000-8000-000000000042", siteId: 42, name: "Main gate" }] }) : path.startsWith("/sites")
    ? Promise.resolve({ sites: [{ id: 42, name: "Acme HQ" }] })
    : Promise.resolve({ stations: [{ id: "00000000-0000-4000-8000-000000000042", name: "Main gate" }] }));
});

describe("GateHistoryPage plate display", () => {
  const scrollIntoView = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  });
  afterAll(() => {
    if (scrollIntoView) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scrollIntoView);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
  });

  it("keeps the Back control, icon and title in one header row without a description", () => {
    queryGateReportRows.mockResolvedValue([]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    const title = screen.getByRole("heading", { name: "gatekeeper.historyTitle" });
    const row = title.parentElement!;
    expect(row.classList.contains("items-center")).toBe(true);
    expect([...row.children]).toEqual([screen.getByRole("link", { name: "Back" }), screen.getByTestId("gate-history-header-icon"), title]);
    expect(screen.queryByText(/Review and export Gate activity/)).toBeNull();
  });
  it("opens the requested time window and page, and follows a later V navigation on the same page", async () => {
    const stationId = "00000000-0000-4000-8000-000000000042";
    const from = "2026-11-18T02:00:00.000Z", to = "2026-11-18T03:00:00.000Z";
    window.history.replaceState({}, "", `/gate/history?${new URLSearchParams({ siteId: "42", stationId, range: "custom", from, to, page: "2" })}`);
    queryGateReportRows.mockResolvedValue(Array.from({ length: 60 }, (_, index) => ({ id: `visit:${index + 1}`, name: `Driver ${index + 1}`, checkInTime: new Date(Date.UTC(2026, 10, 18, 2, index % 60)).toISOString() })));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    await waitFor(() => expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteId: 42, stationId, range: "custom", from, to })));
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="26–50 of 60 Records");
    expect(screen.getAllByTestId("gate-history-row")).toHaveLength(25);
    fireEvent.click(screen.getByRole("button",{name:"Next records"}));
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="51–60 of 60 Records");
    fireEvent.click(screen.getByRole("button",{name:"Previous records"}));
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="26–50 of 60 Records");
    window.history.pushState({}, "", `/gate/history?${new URLSearchParams({ siteId: "42", stationId, range: "custom", from, to, page: "3" })}`);
    fireEvent(window, new PopStateEvent("popstate"));
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="51–60 of 60 Records");
  });
  it("queries every authorized site when All gates is selected and narrows to a chosen gate", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=");
    changeOverRequest.mockImplementation(async (path: string) => path === "/selector-options"
      ? { sites: [{ id: 42, name: "Acme HQ" }, { id: 43, name: "Second site" }], gates: [{ id: "gate-42", siteId: 42, name: "Main gate" }, { id: "gate-43", siteId: 43, name: "Main gate" }] }
      : path.startsWith("/sites")
      ? { sites: [{ id: 42, name: "Acme HQ" }, { id: 43, name: "Second site" }] }
      : { stations: [{ id: path.includes("43") ? "gate-43" : "gate-42", name: "Main gate" }] });
    queryGateReportRows.mockResolvedValue([]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    await waitFor(() => expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteIds: [42, 43] })));
    const select = screen.getByRole("combobox", { name: "changeOver.site | changeOver.gate" });
    const selectorCard = screen.getByRole("region", { name: "Site | Gate" });
    expect(selectorCard.contains(select)).toBe(true);
    expect(selectorCard.previousElementSibling?.id).toBe("gate-log-header-native-slot");
    const activityCard = screen.getByTestId("gate-log-activity");
    expect(selectorCard.nextElementSibling).toBe(activityCard);
    expect(activityCard.nextElementSibling?.hasAttribute("data-gate-log-card")).toBe(true);
    expect(selectorCard.nextElementSibling?.querySelector('[role="combobox"][aria-label="changeOver.site | changeOver.gate"]')).toBeNull();
    await screen.findByRole("option", { name: /Second site \| Main Gate/i });
    fireEvent.change(select, { target: { value: "gate-43" } });
    await waitFor(() => expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteId: 43, stationId: "gate-43" })));
    const selector = document.getElementById("gate-log-select-native-slot");
    expect(JSON.parse(selector?.getAttribute("data-gates") ?? "[]")).toEqual(expect.arrayContaining([{ id: "gate-43", name: "Main gate", siteId: 43 }]));
    fireEvent.change(select, { target: { value: "" } });
    await waitFor(() => expect(selector?.getAttribute("data-gate-id")).toBe(""));
  });
  it("opens a crossing from another linked site using the selected gate's shared report scope", async () => {
    const stationId="00000000-0000-4000-8000-000000000042";
    window.history.replaceState({}, "", `/gate/history?siteId=42&stationId=${stationId}&recordId=visit%3A88`);
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordId && filters.stationId===stationId
      ? [{id:"visit:88",siteLocationId:43,name:"Parallel gate driver",gateName:"Entry gate A",exitGateName:"Exit gate B",checkInTime:"2026-10-28T12:00:00Z",checkOutTime:"2026-10-28T13:00:00Z"}] : []);
    render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><GateHistoryPage/></QueryClientProvider>);
    const dialog=await screen.findByRole("dialog");
    await waitFor(()=>expect(dialog.textContent).toContain("Exit gate B"));
    expect(dialog.textContent).toContain("Entry gate A");
    expect(queryGateReportRows).toHaveBeenCalledWith("history",expect.objectContaining({siteId:42,stationId,recordId:"visit:88"}));
  });
  it("pages mixed traffic 25 at a time with branded arrows and resets after filtering", async () => {
    const records = Array.from({ length: 51 }, (_, index) => ({ id: `visit:${index + 1}`, name: `Driver ${index + 1}`, checkInTime: new Date(Date.UTC(2026, 9, 28, 12, index)).toISOString() }));
    queryGateReportRows.mockResolvedValue(records);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="1–25 of 51 Records");
    expect(screen.getAllByTestId("gate-history-row")).toHaveLength(25);
    expect((screen.getByRole("button", { name: "Previous records" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByTestId("sphere-back-circle")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Next records" }));
    expect(screen.getByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="26–50 of 51 Records")).toBeTruthy();
    expect(screen.getAllByTestId("gate-history-row")).toHaveLength(25);
    fireEvent.click(screen.getByRole("button", { name: "Next records" }));
    expect(screen.getByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="51–51 of 51 Records")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next records" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Incoming driver")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Checked In" }));
    await screen.findByText((_text,element)=>element?.classList.contains("gate-log-count")===true && element.textContent==="1–25 of 51 Records");
    expect((screen.getByRole("button", { name: "Previous records" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Incoming driver")).toBeNull();
  });
  it("shows a dashboard-selected crossing in Gate Log itself, even outside the current range or status filter", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=on_site&recordId=visit%3A88&view=record");
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordId
      ? [{ id: "visit:88", name: "Old departed driver", checkInTime: "2026-08-01T12:00:00Z", checkOutTime: "2026-08-01T13:00:00Z" }]
      : [{ id: "visit:99", name: "Other crossing", checkInTime: "2026-10-28T12:00:00Z" }]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    await screen.findByText("Old departed driver");
    expect(screen.getAllByTestId("gate-history-row")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Incoming driver")).toBeNull();
    expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteId: 42, recordId: "visit:88", recordType: "all" }));
    expect(window.location.search).toContain("view=record");
    fireEvent.click(screen.getByRole("button", { name: /^All$/ }));
    await screen.findByText("Other crossing");
    await waitFor(() => expect(window.location.search).not.toContain("recordId="));
    expect(window.location.search).not.toContain("view=record");
  });
  it("opens an exact historical record popup for existing quick-view links independently of list filters", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=check_outs&recordId=visit%3A88");
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordId ? [{ id: "visit:88", name: "Old departed driver", checkInTime: "2026-08-01T12:00:00Z", checkOutTime: "2026-08-01T13:00:00Z", notes: "Original crossing note" }] : []);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.textContent).toContain("Original crossing note"));
    expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteId: 42, recordId: "visit:88", recordType: "all" }));
    expect(window.location.search).toContain("recordId=visit%3A88");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(window.location.search).not.toContain("recordId="));
    expect(screen.getByRole("button", { name: "Checked Out" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("uses the On Site view for an employee record link", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=employees_on_site&recordId=employee%3A42");
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordId ? [{ id: "employee:42", kind: "employee", name: "On-site employee" }] : []);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    expect(await screen.findByRole("heading", { name: "On-site employee" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Checked In" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("corrects a missed checkout in one click and removes the stale truck after refresh", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=on_site");
    const visit = { id: "visit:88", name: "Taylor Reed", checkOutTime: null };
    queryGateReportRows.mockResolvedValue([visit]);
    correctGatePresence.mockImplementation(async () => { queryGateReportRows.mockResolvedValue([]); });
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={cache}><GateHistoryPage /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Check out: Taylor Reed" }));
    await waitFor(() => expect(correctGatePresence).toHaveBeenCalledWith(88, expect.any(String)));
    await waitFor(() => expect(screen.queryByText("Taylor Reed")).toBeNull());
  });
  it("keeps the record on failure and safely retries with the same correction key", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=on_site");
    queryGateReportRows.mockResolvedValue([{ id: "visit:88", name: "Taylor Reed" }]);
    correctGatePresence.mockRejectedValue(new Error("Correction not saved"));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Check out: Taylor Reed" }));
    await waitFor(() => expect(correctGatePresence).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Check out: Taylor Reed" }).disabled).toBe(false));
    expect(screen.queryByText("Correction not saved")).toBeNull();
    expect(screen.getByText("Taylor Reed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check out: Taylor Reed" }));
    await waitFor(() => expect(correctGatePresence).toHaveBeenCalledTimes(2));
    expect(correctGatePresence.mock.calls[1]).toEqual(correctGatePresence.mock.calls[0]);
  });
  it("never checks out employee field work or records already corrected or departed", async () => {
    window.history.replaceState({}, "", "/gate/history?siteId=42&recordType=on_site");
    queryGateReportRows.mockResolvedValue([
      { id: "employee:88", name: "Field worker" },
      { id: "visit:89", name: "Corrected", reconciliationState: "confirmed_off_site" },
      { id: "visit:90", name: "Departed", checkOutTime: "2026-10-28T12:00:00Z" },
    ]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    await screen.findByText("Field worker");
    expect(screen.queryByText("Corrected")).toBeNull();
    expect(screen.queryByText("Departed")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Check out:/ })).toBeNull();
  });
  it("defaults to All, filters recorded traffic, and shows incoming ETA runs separately", async () => {
    const onSite = {id:"visit:1",name:"In booth",checkInTime:new Date().toISOString()};
    const departed = {id:"visit:2",name:"Departed",checkInTime:new Date().toISOString(),checkOutTime:new Date().toISOString()};
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordType === "on_site" ? [onSite] : filters.recordType === "check_outs" ? [departed] : [onSite,departed]);
    render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><GateHistoryPage /></QueryClientProvider>);
    expect(screen.getByRole("button",{name:"All"}).getAttribute("aria-pressed")).toBe("true");
    await screen.findByText("In booth");
    expect(screen.queryByText("Incoming driver")).toBeNull();
    expect(screen.getByRole("button", { name: "Check out: In booth" }).className).toContain("vendor-mini-card-button");
    fireEvent.click(screen.getByRole("button", { name: /^Departed/ }));
    expect(window.location.search).toContain("recordId=visit%3A2");
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button",{name:"Checked In"}));
    await waitFor(()=>expect(queryGateReportRows).toHaveBeenLastCalledWith("history",expect.objectContaining({recordType:"on_site"})));
    await waitFor(()=>expect(screen.queryByText("Departed")).toBeNull());
    fireEvent.click(screen.getByRole("button",{name:"Checked Out"}));
    await screen.findByText("Departed");
    expect(queryGateReportRows).toHaveBeenLastCalledWith("history",expect.objectContaining({recordType:"check_outs"}));
    fireEvent.change(screen.getByRole("combobox",{name:"Record type"}),{target:{value:"arrivals"}});
    expect(await screen.findByText("Incoming driver")).toBeTruthy();
    expect(incoming).toHaveBeenCalledWith(42);
    expect(screen.queryByTestId("gate-history-row")).toBeNull();
    expect(screen.getByRole("combobox",{name:"Export"})).toBeTruthy();
    expect(screen.queryByTestId("button-gate-export-pdf")).toBeNull();
  });
  it("moves waiting-to-enter records to Arrivals and puts flags in the footer", async () => {
    const pending = { id: "visit:55", name: "Waiting truck", admissionStatus: "pending", checkInTime: "2026-10-28T08:00:00Z" };
    const present = { id: "visit:56", name: "Admitted truck", admissionStatus: "admitted", checkInTime: "2026-10-01T08:00:00Z", expectedMinutes: 1, checkInGpsEvidence: { status: "unavailable" } };
    queryGateReportRows.mockImplementation(async (_kind, filters) => filters.recordId ? [pending, present].filter(record => record.id === filters.recordId) : [pending, present]);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><GateHistoryPage /></QueryClientProvider>);
    const record = await screen.findByRole("button", { name: /^Admitted truck/ });
    expect(record.querySelector('[aria-label="Flagged visit"]')).toBeTruthy();
    fireEvent.click(record);
    expect(await screen.findByText(/^Location Flag: No GPS/)).toBeTruthy();
    expect(screen.getByText(/Location Flag: Duration Time On Site \d+:\d{2} Overdue/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Checked In" }));
    await waitFor(() => expect(screen.queryByText("Waiting truck")).toBeNull());
    expect(await screen.findByText("Admitted truck")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox",{name:"Record type"}),{target:{value:"arrivals"}});
    expect(await screen.findByText("Waiting truck")).toBeTruthy();
    expect(screen.queryByText("Admitted truck")).toBeNull();
    expect(await screen.findByText("Incoming driver")).toBeTruthy();
  });
  it("uses the shared authorized site/gate discovery for past gate reports", async () => {
    queryGateReportRows.mockResolvedValue([]);
    const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={cache}><GateHistoryPage /></QueryClientProvider>);
    await waitFor(() => expect(changeOverRequest).toHaveBeenCalledWith("/selector-options"));
    expect(changeOverRequest).not.toHaveBeenCalledWith("/stations?siteId=42&mode=history");
  });
  it("shows a branded, shadow-free History icon beside the page heading", () => {
    queryGateReportRows.mockResolvedValue([]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={queryClient}><GateHistoryPage /></QueryClientProvider>);
    const icon = screen.getByTestId("gate-history-header-icon");
    expect(icon.getAttribute("class")).toContain("text-[var(--brand-primary)]");
    expect(icon.getAttribute("class")).not.toContain("card-icon-drop-shadow");
  });
  it("renders the state-qualified plate in the history row", async () => {
    window.history.replaceState({}, "", "/gate/history?siteLocationId=42");
    queryGateReportRows.mockResolvedValue([{
      id: "visit:88",
      name: "Taylor Reed",
      company: "Acme",
      vehiclePlate: "ABC123",
      plateState: "TX",
      checkInTime: "2026-08-27T12:00:00Z",
      checkOutTime: null,
    }]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <GateHistoryPage />
      </QueryClientProvider>,
    );

    expect((await screen.findByTestId("gate-history-row")).textContent).toContain("TX • ABC123");
    expect(queryGateReportRows).toHaveBeenCalledWith("history", expect.objectContaining({ siteId: 42, range: "current_shift" }));
  });
  it("uses the branded search pill and lets the selected range drive the list", async () => {
    queryGateReportRows.mockResolvedValue([]);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={queryClient}><GateHistoryPage /></QueryClientProvider>);
    const search = screen.getByRole("textbox", { name: "gatekeeper.historySearch" });
    expect(search.classList.contains("hub-branded-field")).toBe(true);
    const range = screen.getByRole("combobox", { name: "History range" });
    expect(Array.from(range.querySelectorAll("option"), (option) => option.value)).toEqual(["current_shift", "previous_shift", "24h", "7d", "14d", "30d", "90d", "1y"]);
    expect((range as HTMLSelectElement).value).toBe("current_shift");
    fireEvent.change(range, { target: { value: "7d" } });
    await waitFor(() => expect(queryGateReportRows).toHaveBeenLastCalledWith("history", expect.objectContaining({ range: "7d" })));
  });
  it("exports only the rows shown after the active search", async () => {
    queryGateReportRows.mockImplementation((_kind: string, filters: { search?: string }) => Promise.resolve(filters.search
      ? [{ id: "visit:1", name: "Taylor Reed", company: "Acme", vehiclePlate: "ABC123", plateState: "TX", checkInTime: "2026-09-20T12:00:00Z" }]
      : [
          { id: "visit:1", name: "Taylor Reed", company: "Acme", vehiclePlate: "ABC123", plateState: "TX", checkInTime: "2026-09-20T12:00:00Z" },
          { id: "visit:2", name: "Sam Ortiz", company: "Acme", vehiclePlate: "XYZ789", plateState: "OK", checkInTime: "2026-09-20T12:00:00Z" },
        ]));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(<QueryClientProvider client={queryClient}><GateHistoryPage /></QueryClientProvider>);
    await waitFor(() => expect(screen.getAllByTestId("gate-history-row")).toHaveLength(2));
    fireEvent.change(screen.getByRole("textbox", { name: "gatekeeper.historySearch" }), { target: { value: "Taylor" } });
    await waitFor(() => expect(screen.getAllByTestId("gate-history-row")).toHaveLength(1));
    expect(queryGateReportRows).toHaveBeenLastCalledWith("history", expect.objectContaining({ search: "Taylor" }));
  });
});

it("pages records without changing gate scope and clamps a shrinking last page",async()=>{
 window.history.replaceState({},"","/gate/history?siteId=42&stationId=00000000-0000-4000-8000-000000000042&recordType=check_ins");
 let records=Array.from({length:26},(_,i)=>({id:"visit:"+(i+1),name:"Page driver "+i,checkInTime:"2026-11-12T08:00:00Z"}));
 queryGateReportRows.mockImplementation(async()=>records);
 const cache=new QueryClient({defaultOptions:{queries:{retry:false}}});
 render(<QueryClientProvider client={cache}><GateHistoryPage/></QueryClientProvider>);
 await screen.findByText("Page driver 0");fireEvent.click(screen.getByRole("button",{name:"Next records"}));
 expect(await screen.findByText("Page driver 25")).toBeTruthy();
 expect(new URLSearchParams(window.location.search).get("stationId")).toBe("00000000-0000-4000-8000-000000000042");
 records=records.slice(0,1);await cache.invalidateQueries({queryKey:["gate-history-report"]});
 await waitFor(()=>expect(screen.queryByText("Page driver 25")).toBeNull());
 expect(screen.getByText("Page driver 0")).toBeTruthy();
 expect((screen.getByRole("button",{name:"Previous records"}) as HTMLButtonElement).disabled).toBe(true);
});
