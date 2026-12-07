import { gateArrivalsApi } from "@/lib/gate-arrivals-api";
vi.mock("@/lib/gate-recognition-photo", () => ({ normalizeGatePhoto: vi.fn(async (file: File) => file) }));
import React from "react";
import { confirmGateCheckIn, createSilentGateCheckIn, gateCheckInReview, readGateVoiceDraft, fillGateVoiceDraft, waitForGateCapture } from "@workspace/gate-booth";
import { normalizePlateState, parseSpokenPlateState } from "@workspace/plate-state";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ASKV_NATURAL_VOICE_FLAG } from "@/lib/askv-natural-voice";
import { applyAskVClientIntentVerified } from "@/lib/askv-client-intents";

const api = vi.hoisted(() => ({
  gateCheckIn: vi.fn(),
  gateCheckOut: vi.fn(),
  getSiteContext: vi.fn(),
  list: vi.fn(),
  listAllVisits: vi.fn(),
  listAssignedGateSites: vi.fn(),
  listPreferredPlateStates: vi.fn(),
  readPlate: vi.fn(),
  gateAdmit: vi.fn(),
  get: vi.fn(),
}));
vi.mock("@/lib/gate-arrivals-api", () => ({ gateArrivalsApi: {
  list: vi.fn(async () => ({ arrivals: [], truncated: false, generatedAt: "now" })),
  visitLinks: vi.fn(async () => ({ runs: [] })),
} }));
const liveMonitor = vi.hoisted(() => ({
  flash: null as Record<string, unknown> | null,
}));
const locale = vi.hoisted(() => ({ spanish: false }));
const coaching = vi.hoisted(() => ({ value: null as any }));
vi.mock("@/components/next-steps", () => ({ usePageWorkflows: vi.fn(), useNextSteps: () => coaching.value }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n:{language:locale.spanish?'es':'en'},
    t: (key: string, options?: Record<string, unknown>) => {
      const strings: Record<string, string> = {
        "plateStatePicker.label": "Plate state",
        "plateStatePicker.issuingState": "Select Issuing State",
        "plateStatePicker.statePlaceholder": "State",
        "plateStatePicker.select": "Select plate state",
        "plateStatePicker.selected":
          "Selected plate state: {{state}} ({{code}})",
        "plateStatePicker.search": "Search states",
        "plateStatePicker.noResults": "No states found.",
        "plateStatePicker.preferred": "Preferred states",
        "plateStatePicker.all": "All states",
        "gatekeeper.plateStateSuggested": "Suggested state: {{state}}",
        "gatekeeper.plateStateCorrected": "State corrected: {{state}}",
        "gatekeeper.selectCompany": locale.spanish ? "Seleccionar empresa" : "Select company",
        "gatekeeper.selectSite": locale.spanish ? "Seleccione el sitio asignado" : "Select assigned site",
        "changeOver.site": locale.spanish ? "Sitio" : "Site",
        "changeOver.gate": locale.spanish ? "Acceso" : "Gate",
      };
      const template = strings[key] ?? key;
      return template.replace(/\{\{(\w+)\}\}/g, (_, name) =>
        String(options?.[name] ?? ""),
      );
    },
  }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { role: "vendor", vendorRole: "gatekeeper", vendorId: 1054 },
  }),
}));

vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({ isOrgBranded: false, primary: "#f59e0b" }),
  brandStyleVars: () => ({}),
}));

vi.mock("@/hooks/use-gate-live-monitor", () => ({
  useGateLiveMonitor: () => ({ flash: liveMonitor.flash, liveStatus: "live" }),
}));

vi.mock("@/components/live-connection-pill", () => ({
  LiveConnectionPill: () =>
    React.createElement("span", { "data-testid": "live-pill" }),
}));

vi.mock("@/lib/gatekeeper-log-export", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/gatekeeper-log-export")>();
  return {
    ...actual,
    exportExcel: vi.fn(),
    exportPdf: vi.fn(),
    exportWord: vi.fn(),
    toGateLogRows: () => [],
  };
});

const offlineStore = vi.hoisted(() => ({ entries: [] as any[], fail: false, kept: {} as Record<string, unknown> }));
vi.mock("@/lib/gate-offline-store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gate-offline-store")>()),
  gateReadWithOfflineFallback: async (_user: unknown, subject: string, read: () => Promise<unknown>) => {
    try { return await read(); } catch (error) { if (subject in offlineStore.kept) return offlineStore.kept[subject]; throw error; }
  },
  gateOfflineMayHold: () => offlineStore.entries.length > 0,
  listGateOfflineEntries: async () => [...offlineStore.entries],
  saveGateOfflineEntry: async (_user: unknown, input: object) => {
    if (offlineStore.fail) throw new Error("This browser cannot store it");
    const entry = { ...input, operationId: `op-${offlineStore.entries.length + 1}`, capturedAt: new Date().toISOString(), state: "pending" };
    offlineStore.entries.push(entry);
    window.dispatchEvent(new Event("vndrly:gate-offline-changed"));
    return entry;
  },
}));
vi.mock("@/lib/gate-offline-shell", () => ({ provisionGateOfflineShell: vi.fn(async () => ({ ready: false, reason: "test" })) }));
vi.mock("@/lib/visits-api", () => ({
  listAllVisits: (...args: unknown[]) => api.listAllVisits(...args),
  visitsApi: api,
}));

Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
  configurable: true,
  value: vi.fn(),
});
const resize = { update: () => {} };
vi.stubGlobal(
  "ResizeObserver",
  class {
    constructor(update: () => void) { resize.update = update; }
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: query.includes("max-width") && window.innerWidth < 768,
  media: query,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(() => true),
}));

import GatekeeperPage from "./gatekeeper";

const ASSIGNED_SITE = {
  id: 42,
  name: "Acme HQ",
  address: "123 Main St",
  siteCode: "ACME-HQ",
  latitude: 37.7,
  longitude: -122.4,
  assignmentId: 9,
};

const SITE_CONTEXT = {
  site: {
    id: 42,
    name: "Acme HQ",
    address: "123 Main St",
    latitude: 37.7,
    longitude: -122.4,
    siteRadiusMeters: 100,
    siteCode: "ACME-HQ",
  },
  partner: { id: 7, name: "Acme Partner" },
  vendors: [{ id: 11, name: "Bolt Vendor" }],
};

let geolocationMock: ReturnType<typeof vi.fn>;

function renderPage(traffic?: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  {
    const supplied=traffic as {gates?:any[]}|undefined;
    const gate=supplied?.gates?.[0]??{id:'11111111-1111-4111-8111-111111111111',siteId:42,name:'Main Gate',active:true,topology:null};
    const scopedTraffic={gates:[gate],visits:[],...(traffic as object??{}),...(!supplied?.gates?.length?{gates:[gate]}:{})};
    const key = ["gate-area-traffic", undefined, undefined, 42,gate.id];
    queryClient.setQueryDefaults(key, { staleTime: Infinity, gcTime: Infinity });
    queryClient.setQueryData(key, scopedTraffic);
    if (gate) {
      const stations = ["gate-visit-locations", 1054, 42];
      queryClient.setQueryDefaults(stations, { staleTime: Infinity, gcTime: Infinity });
      queryClient.setQueryData(stations, { stations: [gate] });
    }
  }
  return { queryClient, ...render(
    <QueryClientProvider client={queryClient}>
      <GatekeeperPage />
    </QueryClientProvider>,
  ) };
}

function recentVisit(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    firstName: "Oklahoma",
    lastName: "Visitor",
    company: "Sooner Services",
    phone: null,
    email: null,
    vehiclePlate: "4412",
    plateState: "OK",
    platePhotoUrl: null,
    vehiclePhotoUrl: null,
    purpose: "Delivery",
    expectedDurationMinutes: 30,
    hostType: "partner",
    hostPartnerId: 7,
    hostVendorId: null,
    hostPartnerName: "Acme Partner",
    hostVendorName: null,
    siteLocationId: 42,
    siteName: "Acme HQ",
    checkInTime: "2026-08-23T10:00:00Z",
    checkOutTime: "2026-08-23T10:30:00Z",
    autoCheckedOut: false,
    checkInLatitude: 35.4,
    checkInLongitude: -97.5,
    ...overrides,
  };
}

function stateSelect() {
  return screen.getByTestId("plate-state-picker-trigger") as HTMLSelectElement;
}

async function selectState(name: string) {
  await userEvent.setup().selectOptions(stateSelect(), screen.getByRole("option", { name }));
}

beforeEach(() => {
  for(const key of Object.keys(localStorage))if(key.startsWith("vndrly:gate-check-in-attempt:"))localStorage.removeItem(key);
  window.history.replaceState({}, "", "/");
  URL.createObjectURL = vi.fn(() => "blob:test-photo");
  URL.revokeObjectURL = vi.fn();
  coaching.value = null;
  offlineStore.entries = [];
  offlineStore.fail = false;
  offlineStore.kept = {};
  vi.clearAllMocks();
  window.localStorage.setItem(ASKV_NATURAL_VOICE_FLAG, "0");
  liveMonitor.flash = null;
  locale.spanish = false;
  api.list.mockResolvedValue([]);
  api.get.mockImplementation(async (id: number) => recentVisit({ id, ...(api.gateCheckIn.mock.calls.at(-1)?.[0] ?? {}), checkInGateStationId:api.gateCheckIn.mock.calls.at(-1)?.[0]?.gateStationId, checkOutTime: null }));
  api.listAllVisits.mockResolvedValue([]);
  api.listAssignedGateSites.mockResolvedValue({
    sites: [ASSIGNED_SITE],
    defaultSite: ASSIGNED_SITE,
  });
  api.getSiteContext.mockResolvedValue(SITE_CONTEXT);
  api.listPreferredPlateStates.mockResolvedValue({
    preferred: ["CA", "TX", "NY", "FL", "OH"],
  });
  api.readPlate.mockResolvedValue({
    plate: null,
    state: null,
    plateConfidence: null,
    stateConfidence: null,
  });
  api.gateCheckIn.mockReset().mockResolvedValue({ id: 88 });
  geolocationMock = vi.fn(
    (
      success: (position: {
        coords: { latitude: number; longitude: number };
      }) => void,
    ) => {
      success({ coords: { latitude: 37.7, longitude: -122.4 } });
    },
  );
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: geolocationMock,
      watchPosition: (
        success: (position: {
          coords: { latitude: number; longitude: number };
        }) => void,
      ) => {
        success({ coords: { latitude: 37.7, longitude: -122.4 } });
        return 1;
      },
      clearWatch: vi.fn(),
    },
  });
});

describe("GatekeeperPage plate state", () => {
  it("pulses each minicard for unread new records, acknowledges that view, and pulses again", async () => {
    const { queryClient } = renderPage({ gates: [], visits: [] });
    await waitFor(() => expect(screen.getByTestId("gate-count-active").textContent).toBe("0"));
    await waitFor(() => expect(screen.getByTestId("gate-count-departures").textContent).toBe("0"));
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    const active = screen.getByRole("button", { name: "gatekeeper.checkedInTab" });
    const departures = screen.getByRole("button", { name: "gatekeeper.checkedOutTab" });
    fireEvent.click(departures);
    act(() => queryClient.setQueriesData({queryKey:["gatekeeper-visits"]}, [recentVisit({ id: 91, checkOutTime: null })]));
    await waitFor(() => expect(active.getAttribute("data-unread")).toBe("true"));
    expect(active.classList.contains("gate-arrivals-alert")).toBe(true);
    fireEvent.click(active);
    await waitFor(() => expect(active.hasAttribute("data-unread")).toBe(false));
    fireEvent.click(departures);
    act(() => queryClient.setQueriesData({queryKey:["gatekeeper-visits"]}, [recentVisit({ id: 92, checkOutTime: null })]));
    await waitFor(() => expect(active.getAttribute("data-unread")).toBe("true"));
    expect(screen.getByTestId("gate-count-active").textContent).toBe("1");
    fireEvent.click(active);
    act(() => queryClient.setQueriesData({ queryKey: ["gatekeeper-departures"] }, [recentVisit({ id: 93 })]));
    await waitFor(() => expect(departures.getAttribute("data-unread")).toBe("true"));
    fireEvent.click(departures);
    await waitFor(() => expect(departures.hasAttribute("data-unread")).toBe(false));
    expect(active.hasAttribute("data-unread")).toBe(false);
  });

  it("counts only checked-in and checked-out records", async () => {
    api.list.mockResolvedValue([
      recentVisit({ id: 1, checkOutTime: null, admissionStatus: "pending" }),
      recentVisit({ id: 2, checkOutTime: null, admissionStatus: "admitted" }),
      recentVisit({ id: 3, siteLocationId: 999, checkOutTime: null }),
      recentVisit({ id: 4, checkOutTime: null, reconciliationState: "confirmed_off_site" }),
    ]);
    api.listAllVisits.mockResolvedValue([
      recentVisit({ id: 5 }),
      recentVisit({ id: 6, siteLocationId: 999 }),
    ]);
    vi.mocked(gateArrivalsApi.list).mockResolvedValueOnce({ arrivals: [{
      id: "arrival-count", runId: "arrival-count", ticketId: 1, ticketNumber: "1", title: "Delivery",
      driverName: "Incoming Driver", companyName: "Test", vehicleLabel: "Truck", status: "in_progress",
      phase: null, etaMinutes: 5, etaUnavailableReason: null, observedAt: null, destinationName: "Acme HQ",
      siteLocationId: 42, physicalProofVerified: false,
    }], truncated: false, generatedAt: "now" });
    renderPage({ gates: [], visits: [] });
    await waitFor(() => expect(screen.getByTestId("gate-count-active").textContent).toBe("1"));
    expect(screen.queryByTestId("gate-pending-visitors")).toBeNull();
    expect(screen.queryByTestId("gate-count-arrivals")).toBeNull();
    expect(screen.getByTestId("gate-count-active").textContent).toBe("1");
    await waitFor(() => expect(screen.getByTestId("gate-count-departures").textContent).toBe("1"));
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    for (const label of ["checkedInTab", "checkedOutTab"]) {
      const button = screen.getByRole("button", { name: `gatekeeper.${label}` });
      expect(button.className).toContain("vendor-mini-card-button");
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    }
  });

  it("shows zero for loaded empty activity and an unavailable count on request failure", async () => {
    api.listAllVisits.mockRejectedValue(new Error("Departures unavailable"));
    renderPage({ gates: [], visits: [] });
    await waitFor(() => expect(screen.getByTestId("gate-count-active").textContent).toBe("0"));
    expect(screen.getByTestId("gate-count-departures").textContent).toBe("—");
    expect(screen.getByTestId("gate-count-departures").title).toBe("Count unavailable");
  });

  it.each(["", "?gateDevice=ios"])("swaps mounted cards without losing the entry draft or reloading visits %s", async (query) => {
    window.history.replaceState({}, "", "/" + query);
    renderPage();
    const input = await screen.findByTestId("input-gate-first-name");
    fireEvent.change(input, { target: { value: "Draft driver" } });
    const entry = screen.getByTestId("gate-new-entry-card").parentElement!;
    const activity = screen.getByTestId("gate-on-site-card").parentElement!;
    expect(entry.hidden).toBe(false);
    expect(entry.hasAttribute("inert")).toBe(false);
    expect(activity.hidden).toBe(true);
    expect(within(screen.getByTestId("gate-new-entry-card")).getByRole("button", { name: "Show gate activity" })).toBe(screen.getByTestId("gate-card-switch"));
    const reads = api.list.mock.calls.length;
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    expect(entry.hidden).toBe(Boolean(query));
    expect(entry.hasAttribute("inert")).toBe(!query);
    expect(entry.getAttribute("aria-hidden")).toBe(query ? null : "true");
    expect(activity.hidden).toBe(false);
    expect(within(screen.getByTestId("gate-on-site-card")).getByRole("button", { name: "Show check in / out" })).toBe(screen.getByTestId("gate-card-switch"));
    expect(within(screen.getByTestId("gate-on-site-card")).getByText("Gate log")).toBeTruthy();
    for (const tab of ["checkedInTab", "checkedOutTab"]) {
      const button = screen.getByRole("button", { name: `gatekeeper.${tab}` });
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    }
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    expect(entry.hidden).toBe(false);
    expect(entry.hasAttribute("inert")).toBe(false);
    expect(activity.hidden).toBe(true);
    expect(screen.getByTestId("input-gate-first-name")).toBe(input);
    expect((input as HTMLInputElement).value).toBe("Draft driver");
    expect(api.list).toHaveBeenCalledTimes(reads);
  });

  it("opens Checked Out for an approaching site exit", async () => {
    renderPage({
      gates: [
        { id: "main", siteId: 42, name: "Main Gate", active: true, topology: null },
        { id: "inner", siteId: 42, name: "Inner Gate", active: true, topology: { area: "Yard", parentGateId: "main" } },
      ],
      visits: [{
        ...recentVisit({ id: 77, checkOutTime: null }), entryGateId: "main",
        movements: [{ kind: "leave", gateId: "inner", area: "Yard", destination: "site_exit" }],
        presence: { expectedSiteExit: true, lastConfirmedGateId: "inner" },
      }],
    });
    const toggle = screen.getByTestId("gate-card-switch");
    await waitFor(() => expect(toggle.classList.contains("gate-arrivals-alert")).toBe(true));
    expect(toggle.textContent).toContain("1 departure(s) approaching");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "gatekeeper.checkedOutTab" }).getAttribute("aria-pressed")).toBe("true");
    expect(toggle.classList.contains("gate-arrivals-alert")).toBe(false);
    await waitFor(() => expect(screen.getByTestId("gate-count-departures").textContent).toBe("0"));
  });

  it("pulses a ready departure without adding it to the completed checkout count", async () => {
    const waiting = recentVisit({ id: 71, firstName: "Waiting", checkOutTime: null });
    const completed = recentVisit({ id: 72, firstName: "Completed" });
    renderPage({
      gates: [{ id: "main", siteId: 42, name: "Main Gate", active: true, topology: { destinations: [{ id: "yard", name: "Yard" }] } }],
      visits: [waiting, completed].map(visit => ({
        ...visit, entryGateId: "main", movements: [{ kind: "leave", gateId: "inner", area: "Yard", destination: "site_exit" }],
        presence: { currentGateId: "main", lastConfirmedGateId: "inner", expectedSiteExit: !visit.checkOutTime, label: visit.checkOutTime ? "Off site" : "On site" },
      })),
    });
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    fireEvent.click(screen.getByRole("button", { name: "gatekeeper.checkedOutTab" }));
    expect((await screen.findByText("Ready to check out")).closest("[data-ready-checkout=true]")).toBeTruthy();
    expect(await screen.findByText("Completed Visitor")).toBeTruthy();
    expect(screen.getByTestId("gate-count-active").textContent).toBe("0");
    expect(screen.getByTestId("gate-count-departures").textContent).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "gatekeeper.checkedInTab" }));
    expect(screen.queryByText("Waiting Visitor")).toBeNull();
    expect(screen.queryByText("Completed Visitor")).toBeNull();
  });

  it.each(["inner", "other", "outer"])("shows a routed check-in as pending only at its assigned inner gate (%s)", async selected => {
    const outer = { id: "outer", siteId: 42, name: "Outer", active: true, topology: null };
    const inner = { id: "inner", siteId: 42, name: "Inner", active: true, topology: { kind: "series", area: "Yard", parentGateId: "outer" } };
    const other = { id: "other", siteId: 42, name: "Other", active: true, topology: { kind: "series", area: "Office", parentGateId: "outer" } };
    const gates = [outer, inner, other];
    renderPage({
      gates: [gates.find(gate => gate.id === selected), ...gates.filter(gate => gate.id !== selected)],
      visits: [{
        ...recentVisit({ checkOutTime: null }), entryGateId: "outer",
        movements: [{ kind: "route", gateId: "outer", area: "", destinationGateId: "inner" }],
        presence: { currentGateId: "outer", expectedGateId: "inner", label: "On site" },
      }],
    });
    await waitFor(() => expect(screen.getByTestId("gate-count-active").textContent).toBe(selected === "other" ? "0" : "1"));
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    if (selected === "inner") expect(await screen.findByText("Pending arrival")).toBeTruthy();
    else expect(screen.queryByText("Pending arrival")).toBeNull();
  });

  it("defaults to On Site and marks only visits beyond their estimated duration as overdue", async () => {
    api.list.mockResolvedValue([
      recentVisit({ id: 1, firstName: "Overdue", checkOutTime: null, checkInTime: new Date(Date.now() - 61 * 60_000).toISOString(), expectedDurationMinutes: 60 }),
      recentVisit({ id: 2, firstName: "Within", checkOutTime: null, checkInTime: new Date(Date.now() - 10 * 60_000).toISOString(), expectedDurationMinutes: 60 }),
      recentVisit({ id: 3, firstName: "Unestimated", checkOutTime: null, checkInTime: new Date(Date.now() - 120 * 60_000).toISOString(), expectedDurationMinutes: null }),
    ]);
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = await screen.findByTestId("gate-on-site-entries");
    expect(screen.getByRole("button", { name: "gatekeeper.checkedInTab" }).getAttribute("aria-pressed")).toBe("true");
    expect((await within(list).findByRole("button", { name: /^Overdue/ })).parentElement?.dataset.overdue).toBe("true");
    expect(within(list).getByRole("button", { name: /^Within/ }).parentElement?.dataset.overdue).toBe("false");
    expect(within(list).getByRole("button", { name: /^Unestimated/ }).parentElement?.dataset.overdue).toBe("false");
  });

  it("opens an on-site record without checking it out", async () => {
    api.list.mockResolvedValue([recentVisit({ id: 28, checkOutTime: null, admissionStatus: "admitted" })]);
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    const card = await screen.findByTestId("gate-on-site-card");
    fireEvent.click(await within(card).findByRole("button", { name: /Oklahoma Visitor/ }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(28));
    expect(api.gateCheckOut).not.toHaveBeenCalled();
    expect(api.gateCheckIn).not.toHaveBeenCalled();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("keeps the web On Site list free of spinners while visits load", async () => {
    let resolveVisits!: (visits: unknown[]) => void;
    api.list.mockReturnValue(new Promise(resolve => { resolveVisits = resolve; }));
    renderPage();
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    await waitFor(() => expect(api.list).toHaveBeenCalled());
    const list = screen.getByTestId("gate-on-site-entries");
    expect(list.querySelector(".animate-spin")).toBeNull();
    resolveVisits([recentVisit({ checkOutTime: null })]);
    expect(await within(list).findByText("Oklahoma Visitor")).toBeTruthy();
  });

  it.each([false, true])("filters on-site visitors locally with secure areas=%s", async (secureAreas) => {
    const visits = [
      recentVisit({ id: 1, firstName: "Ada", lastName: "Brooks", company: "North Drilling", vehiclePlate: "TXP-492", checkOutTime: null }),
      recentVisit({ id: 2, firstName: "Owen", lastName: "Holt", company: "Stone Hauling", vehiclePlate: "PLT-301", checkOutTime: null }),
    ];
    api.list.mockResolvedValue(visits);
    renderPage(secureAreas ? {
      gates: [{ id: "main", siteId: 42, name: "Main Gate", active: true, topology: { destinations: [{ id: "yard", name: "Yard" }] } }],
      visits: visits.map(visit => ({ ...visit, entryGateId: "main", movements: [], presence: { currentGateId: "main", label: "On site" } })),
    } : undefined);
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = within(await screen.findByTestId("gate-on-site-entries"));
    const searchToggle = screen.getByRole("button", { name: "Search by name, company, or plate" });
    expect(screen.queryByRole("searchbox")).toBeNull();
    fireEvent.click(searchToggle);
    const search = screen.getByRole("searchbox", { name: "Search by name, company, or plate" });
    await list.findByText("Ada Brooks");
    await list.findByText("Owen Holt");
    const reads = api.list.mock.calls.length;

    const onSiteTab = screen.getByRole("button", { name: "gatekeeper.checkedInTab" });
    fireEvent.click(screen.getByRole("button", { name: "gatekeeper.checkedOutTab" }));
    expect(screen.getByRole("searchbox", { name: "Search by name, company, or plate" })).toBe(search);
    expect(onSiteTab.getAttribute("aria-pressed")).toBe("false");
    fireEvent.change(search, { target: { value: "a bro" } });
    expect(onSiteTab.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(onSiteTab);
    for (const query of ["a bro", "north dri", "xp49"]) {
      fireEvent.change(search, { target: { value: query } });
      expect(onSiteTab.getAttribute("aria-pressed")).toBe("true");
      expect(list.getByText("Ada Brooks")).toBeTruthy();
      expect(list.queryByText("Owen Holt")).toBeNull();
    }
    fireEvent.change(search, { target: { value: "no-such-visit" } });
    expect(list.getByText("No matching visits.")).toBeTruthy();
    fireEvent.pointerDown(screen.getByTestId("gate-on-site-entries"));
    expect(screen.queryByRole("searchbox")).toBeNull();
    fireEvent.click(searchToggle);
    const reopenedSearch = screen.getByRole("searchbox");
    expect((reopenedSearch as HTMLInputElement).value).toBe("no-such-visit");
    fireEvent.change(reopenedSearch, { target: { value: "" } });
    expect(list.getByText("Owen Holt")).toBeTruthy();
    expect(api.list).toHaveBeenCalledTimes(reads);
  });

  it("shows departures newest first with check-in, check-out and dwell time", async () => {
    api.listAllVisits.mockResolvedValue([
      recentVisit({ id: 1, firstName: "Earlier", checkInTime: "2026-10-22T10:00:00Z", checkOutTime: "2026-10-22T10:30:00Z" }),
      recentVisit({ id: 2, firstName: "Latest", checkInTime: "2026-10-22T11:00:00Z", checkOutTime: "2026-10-22T12:00:00Z" }),
    ]);
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    fireEvent.click(screen.getByRole("button", { name: "gatekeeper.checkedOutTab" }));
    const records = await screen.findAllByTestId("gate-recent-departure");
    expect(records[0].textContent).toContain("Latest");
    expect(records[0].textContent).toContain("gatekeeper.historyCheckedIn");
    expect(records[0].textContent).toContain("gatekeeper.historyCheckedOut");
    expect(records[0].textContent).toContain("Time On Site: 01:00");
    expect(records[0].parentElement?.querySelector("a")?.getAttribute("href")).toContain("recordId=visit%3A2");
    expect(records[1].textContent).toContain("Earlier");
  });

  it("submits a gate entry when GPS is unavailable", async () => {
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
    renderPage();
    await screen.findByTestId("input-gate-plate");
    fireEvent.change(screen.getByTestId("input-gate-first-name"), { target: { value: "Jordan" } });
    fireEvent.change(screen.getByTestId("input-gate-last-name"), { target: { value: "Hale" } });
    fireEvent.change(screen.getByTestId("input-gate-plate"), { target: { value: "4412" } });
    const button = screen.getByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(1));
    expect(api.gateCheckIn.mock.calls[0][0].latitude).toBeUndefined();
    expect(api.gateCheckIn.mock.calls[0][0].longitude).toBeUndefined();
  });

  it("resets the unsaved entry beside the check-in action and keeps the active site", async () => {
    renderPage();
    const reset = await screen.findByTestId("button-gate-reset-entry");
    const checkIn = screen.getByTestId("button-gate-check-in");
    await waitFor(() => expect(readGateVoiceDraft()?.siteLocationId).toBe(42));
    expect(reset.parentElement).toBe(checkIn.parentElement);
    expect(reset.getAttribute("aria-label")).toBe("Reset form");
    expect(reset.nextElementSibling?.getAttribute("aria-label")).toBe("Full screen");
    fireEvent.change(screen.getByTestId("input-gate-first-name"), { target: { value: "Tara" } });
    fireEvent.change(screen.getByTestId("input-gate-last-name"), { target: { value: "Vega" } });
    fireEvent.change(screen.getByTestId("input-gate-company"), { target: { value: "Demo Hauling" } });
    fireEvent.change(screen.getByTestId("input-gate-plate"), { target: { value: "ABC123" } });
    await selectState("Oklahoma (OK)");
    fireEvent.change(screen.getByTestId("input-gate-notes"), { target: { value: "Unsaved note" } });
    fireEvent.change(screen.getByTestId("input-gate-duration"), { target: { value: "600" } });
    const revision = Number(readGateVoiceDraft()?.entryRevision);

    fireEvent.click(reset);

    expect(readGateVoiceDraft()).toMatchObject({
      siteLocationId: 42,
      entryRevision: revision + 1,
      firstName: "", lastName: "", company: "", vehiclePlate: "", plateState: null, notes: "", expectedDuration: "240",
    });
    expect(api.gateCheckIn).not.toHaveBeenCalled();
  });
  it("saves an entry with nothing filled in instead of refusing it, and leaves the flagging to the server", async () => {
    renderPage();
    const checkIn = await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(() => expect(readGateVoiceDraft()?.siteLocationId).toBe(42));
    await waitFor(() => expect(checkIn.disabled).toBe(false));
    fireEvent.click(checkIn);
    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(1));
    expect(api.gateCheckIn.mock.calls[0][0]).toMatchObject({ firstName: "", lastName: "", siteLocationId: 42 });
  });
  it("dictates two separate visitors, with exactly one form-button save for each", async () => {
    renderPage();
    const button = await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    const capture = createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState });
    const hear = (transcript: string) => act(() => {
      capture.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, transcript);
    });

    hear("Check in.");
    hear("First name Tara. Last name Vega. Tag Alpha Bravo Charlie 123. State Oklahoma. Company Red Rock Hauling. I am here to drop off equipment.");
    hear("Submit");
    expect(api.gateCheckIn).not.toHaveBeenCalled();
    expect(screen.queryByTestId("gate-voice-checkin-confirmation")).toBeNull();
    expect(readGateVoiceDraft()).toMatchObject({ firstName: "Tara", lastName: "Vega", vehiclePlate: "ABC123", plateState: "OK", company: "Red Rock Hauling", purpose: "" });
    fireEvent.click(button);
    await waitFor(() => expect(readGateVoiceDraft()?.firstName).toBe(""));
    expect(api.gateCheckIn).toHaveBeenNthCalledWith(1, expect.objectContaining({ firstName: "Tara", lastName: "Vega", vehiclePlate: "ABC123", plateState: "OK", company: "Red Rock Hauling" }), expect.any(AbortSignal));

    hear("First name Old, last name Visitor");
    expect(readGateVoiceDraft()?.firstName).toBe("");
    hear("Check in Sam Reed, tag ZYX456, state Texas. Company New Company Freight.");
    expect(api.gateCheckIn).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(2));
    expect(api.gateCheckIn).toHaveBeenNthCalledWith(2, expect.objectContaining({ firstName: "Sam", lastName: "Reed", vehiclePlate: "ZYX456", plateState: "TX", company: "New Company Freight" }), expect.any(AbortSignal));
  });
  it.each(["session", "destination", "offline session"])("does not dispatch check-in when %s changes during preflight", async change => {
    window.history.replaceState(null,"","/gate");
    renderPage({gates:[
      {id:"gate",name:"Outer Gate",siteId:42,active:true},
      {id:"secure",name:"Wildcat Booth",siteId:42,active:true,topology:{kind:"series",area:"Wildcat 1",parentGateId:"gate"}},
    ],visits:[]});
    const button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    const focus=createSilentGateCheckIn({normalizePlateState,parseSpokenPlateState});
    act(()=>{focus.hear({path:"/gate",gateDraft:readGateVoiceDraft()},"V, check in Ana Reed, Fixture Hauling, Oklahoma tag ABC 123.");});
    let release!:(value:any)=>void;
    let rejectPreflight!:(error:Error)=>void;
    api.list.mockImplementationOnce(()=>new Promise((resolve,reject)=>{release=resolve;rejectPreflight=reject;}));
    const review=gateCheckInReview(readGateVoiceDraft())!;
    let result:Promise<unknown>;
    await act(async()=>{result=confirmGateCheckIn(review.key).then(()=>null,error=>error);});
    await waitFor(()=>expect(release).toBeTypeOf("function"));
    if(change!=="destination")localStorage.setItem("vndrly:v-win:session-change","changed-during-preflight");
    else fireEvent.change(screen.getByLabelText("Expected destination"),{target:{value:"secure"}});
    await act(async()=>{if(change==="offline session")rejectPreflight(new TypeError("Failed to fetch"));else release([]);});
    expect(await result!).toBeInstanceOf(Error);
    expect(api.gateCheckIn).not.toHaveBeenCalled();
    expect(offlineStore.entries).toHaveLength(0);
    localStorage.removeItem("vndrly:v-win:session-change");
  });
  it("awaits canonical readback after a button-started spoken check-in before confirming success", async () => {
    window.history.replaceState(null,"","/gate");
    renderPage();
    const button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    const focus=createSilentGateCheckIn({normalizePlateState,parseSpokenPlateState});
    act(()=>{focus.hear({path:"/gate",gateDraft:readGateVoiceDraft()},"V, check in Ana Reed, Fixture Hauling, Oklahoma tag ABC 123.");});
    let complete!:(value:any)=>void;
    api.get.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve;}));
    const presented=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:"review"}});
    expect(presented.ok).toBe(true);
    const confirmation=presented.message.match(/confirm:[a-f0-9-]+/)![0];
    let settled=false;let saved:Promise<any>;
    await act(async()=>{saved=applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:confirmation}}).then(result=>{settled=true;return result;});});
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
    expect(api.get).toHaveBeenCalledWith(88,expect.any(AbortSignal));
    expect(settled).toBe(false);
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Ana");
    await act(async()=>{complete({id:88,...api.gateCheckIn.mock.calls[0][0],checkInGateStationId:api.gateCheckIn.mock.calls[0][0].gateStationId,checkOutTime:null});});
    expect(await saved!).toMatchObject({ok:true});
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
  });
  it("fills the actual mounted check-in through the desktop intent and returns its review without saving", async () => {
    window.history.replaceState(null,"","/gate");
    renderPage();
    const button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    let result:any;
    await act(async()=>{result=await window.__vndrlyAskVClientIntent!({name:"prefill_gate_visit",arguments:{mode:"check-in",values:{firstName:"Ana",lastName:"Reed",company:"Fixture Hauling",vehiclePlate:"ABC123",plateState:"OK"},missing:[]}});});
    expect(result).toMatchObject({ok:true,message:expect.stringContaining("Ana Reed")});
    expect(result.message).toMatch(/confirm:[a-f0-9-]+/);
    expect(readGateVoiceDraft()).toMatchObject({firstName:"Ana",lastName:"Reed",vehiclePlate:"ABC123",silentCheckIn:true});
    expect(api.gateCheckIn).not.toHaveBeenCalled();
  });
  it("does not queue or repost a check-in when its POST response is lost", async () => {
    renderPage();const button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    api.gateCheckIn.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    fireEvent.click(button);await waitFor(()=>expect(api.gateCheckIn).toHaveBeenCalledOnce());
    await waitFor(()=>expect(button.disabled).toBe(false));
    expect(offlineStore.entries).toHaveLength(0);
    fireEvent.click(button);await new Promise(resolve=>setTimeout(resolve,0));
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
  });
  it.each([undefined,408,429])("does not repost an unknown check-in after the Gate page remounts (%s)", async status => {
    const first=renderPage();
    let button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    fireEvent.change(screen.getByTestId("input-gate-first-name"),{target:{value:"Durable"}});
    api.gateCheckIn.mockImplementationOnce(async()=>{
      const keys=Object.keys(localStorage).filter(key=>key.startsWith("vndrly:gate-check-in-attempt:"));
      expect(keys).toHaveLength(1);expect(keys[0]).toMatch(/:[a-f0-9]{64}$/);
      expect(JSON.parse(localStorage.getItem(keys[0])!)).toEqual({state:"pending"});
      throw status ? Object.assign(new Error("Unknown outcome"),{status}) : new TypeError("Failed to fetch");
    });
    fireEvent.click(button);
    await waitFor(()=>expect(api.gateCheckIn).toHaveBeenCalledOnce());
    await waitFor(()=>expect(button.disabled).toBe(false));
    first.unmount();renderPage();
    button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    fireEvent.change(screen.getByTestId("input-gate-first-name"),{target:{value:"Durable"}});
    fireEvent.click(button);
    await waitFor(()=>expect(button.disabled).toBe(false));
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
    expect(offlineStore.entries).toHaveLength(0);
  });
  it("recovers a returned check-in ID after remount using readback without another POST", async () => {
    window.history.replaceState(null,"","/gate");
    const first=renderPage();
    let button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    const values={firstName:"Recovered",lastName:"Visitor",company:"Fixture Hauling",vehiclePlate:"ZZZ123",plateState:"OK"};
    let review:any;
    await act(async()=>{review=await applyAskVClientIntentVerified({name:"prefill_gate_visit",arguments:{mode:"check-in",values}});});
    api.get.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    let failed:any;
    await act(async()=>{failed=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:review.message.match(/confirm:[a-f0-9-]+/)![0]}});});
    expect(failed.ok).toBe(false);expect(api.gateCheckIn).toHaveBeenCalledOnce();
    first.unmount();renderPage();
    button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    await act(async()=>{review=await applyAskVClientIntentVerified({name:"prefill_gate_visit",arguments:{mode:"check-in",values}});});
    let recovered:any;
    await act(async()=>{recovered=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:review.message.match(/confirm:[a-f0-9-]+/)![0]}});});
    expect(recovered.ok).toBe(true);
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
    expect(api.get).toHaveBeenCalledWith(88,expect.any(AbortSignal));
  });
  it("does not confirm success when the saved record belongs to a different gate", async () => {
    window.history.replaceState(null,"","/gate");renderPage();
    const button=await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(()=>expect(button.disabled).toBe(false));
    const focus=createSilentGateCheckIn({normalizePlateState,parseSpokenPlateState});
    act(()=>{focus.hear({path:"/gate",gateDraft:readGateVoiceDraft()},"V, check in Ana Reed, Fixture Hauling, Oklahoma tag ABC 123.");});
    api.get.mockImplementationOnce(async()=>({id:88,...api.gateCheckIn.mock.calls[0][0],checkInGateStationId:"different-gate",checkOutTime:null}));
    const review=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:"review"}});
    let result:any;
    await act(async()=>{result=await applyAskVClientIntentVerified({name:"focus_control",arguments:{controlId:"save-check-in",value:review.message.match(/confirm:[a-f0-9-]+/)![0]}});});
    expect(result).toMatchObject({ok:false,message:expect.stringContaining("could not be verified")});
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
  });
  it("saves the exact reviewed draft through the normal Gate save and rejects an old review", async () => {
    renderPage();
    const button = await screen.findByTestId("button-gate-check-in") as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    const focus = createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState });
    act(() => {
      focus.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, "V, check in John Elleryk, John's Trucking, Oklahoma tag ABC 123.");
    });
    const review = gateCheckInReview(readGateVoiceDraft())!;
    expect(review.ready).toBe(true);
    expect(api.gateCheckIn).not.toHaveBeenCalled();
    await act(async () => confirmGateCheckIn(review.key));
    expect(api.gateCheckIn).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      firstName: "John", lastName: "Elleryk", company: "John's Trucking", vehiclePlate: "ABC123", plateState: "OK",
    }), expect.any(AbortSignal));
    await expect(confirmGateCheckIn(review.key)).rejects.toThrow("check-in changed");
    expect(api.gateCheckIn).toHaveBeenCalledOnce();
  });
  it("leaves a sole inner destination blank, then saves a spoken destination and note through Confirm", async () => {
    renderPage({ gates: [
      { id: "gate", name: "Outer Gate", siteId: 42, active: true },
      { id: "secure", name: "Wildcat Booth", siteId: 42, active: true, topology: { kind: "series", area: "Wildcat 1", parentGateId: "gate" } },
    ], visits: [] });
    const destination = await screen.findByLabelText("Expected destination") as HTMLSelectElement;
    expect(destination.value).toBe("");
    const focus = createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState });
    const hear = (text: string) => act(() => focus.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, text));
    hear("V, check in Bob Smith with Bob's Trucking, Oklahoma plate, ABC 1 2 3 and his destination is, uh, Wildcat One, and this truck looks like it has been in an accident.");
    const firstReview = gateCheckInReview(readGateVoiceDraft())!;
    expect(firstReview).toMatchObject({
      firstName: "Bob", lastName: "Smith", company: "Bob's Trucking", vehiclePlate: "ABC123", plateState: "OK",
      destinationName: "Wildcat 1", details: ["this truck looks like it has been in an accident."], ready: true,
    });
    expect(destination.value).toBe("secure");
    hear("Add note, driver's door sticks.");
    const review = gateCheckInReview(readGateVoiceDraft())!;
    await expect(confirmGateCheckIn(firstReview.key)).rejects.toThrow("check-in changed");
    expect(api.gateCheckIn).not.toHaveBeenCalled();
    await act(async () => confirmGateCheckIn(review.key));
    expect(api.gateCheckIn).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      destinationId: "secure", notes: "this truck looks like it has been in an accident.\ndriver's door sticks.",
    }), expect.any(AbortSignal));
    expect(destination.value).toBe("");

    hear("Check in Sam Reed with New Company Freight, Texas tag ZYX 456. He's going to the office.");
    const officeReview = gateCheckInReview(readGateVoiceDraft())!;
    expect(officeReview).toMatchObject({ destinationNeedsReview: true, ready: true });
    await act(async () => confirmGateCheckIn(officeReview.key));
    expect(api.gateCheckIn).toHaveBeenNthCalledWith(2, expect.objectContaining({
      destinationId: undefined, notes: "Destination stated: the office.",
    }), expect.any(AbortSignal));
  });
  it("uses the gatekeeper's real check-in controls and records only the returned saved visit proof", async () => {
    coaching.value={enabled:true,selected:{id:"gate-vehicle-check-in",context:{siteId:42}},startHelper:vi.fn(),recordCompletion:vi.fn().mockResolvedValue(true)};
    let complete!:(value:any)=>void;api.gateCheckIn.mockImplementationOnce(()=>new Promise(resolve=>{complete=resolve;}));
    renderPage();await screen.findByTestId("input-gate-plate");
    expect(screen.getByTestId("input-gate-plate").getAttribute("data-guidance-id")).toBe("plate");
    fireEvent.change(screen.getByTestId("input-gate-first-name"),{target:{value:"Jordan"}});fireEvent.change(screen.getByTestId("input-gate-last-name"),{target:{value:"Hale"}});fireEvent.change(screen.getByTestId("input-gate-plate"),{target:{value:"4412"}});
    await waitFor(()=>expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("button-gate-check-in"));await waitFor(()=>expect(api.gateCheckIn).toHaveBeenCalledTimes(1));expect(coaching.value.recordCompletion).not.toHaveBeenCalled();
    complete({id:88,siteLocationId:42});await waitFor(()=>expect(coaching.value.recordCompletion).toHaveBeenCalledWith("gate-vehicle-check-in",{recordType:"gate-visit",recordId:88,siteId:42}));
  });
  it("keeps a failed check-in from completing its guide", async () => {
    coaching.value={enabled:true,selected:{id:"gate-vehicle-check-in",context:{siteId:42}},startHelper:vi.fn(),recordCompletion:vi.fn()};api.gateCheckIn.mockRejectedValueOnce(new Error("Visit was not saved"));
    renderPage();await screen.findByTestId("input-gate-plate");fireEvent.change(screen.getByTestId("input-gate-first-name"),{target:{value:"Jordan"}});fireEvent.change(screen.getByTestId("input-gate-last-name"),{target:{value:"Hale"}});fireEvent.change(screen.getByTestId("input-gate-plate"),{target:{value:"4412"}});await waitFor(()=>expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByTestId("button-gate-check-in"));
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false)); expect(api.gateCheckIn).toHaveBeenCalledTimes(1); expect((await screen.findByRole("alert")).textContent).toBe("Visit was not saved");expect(coaching.value.recordCompletion).not.toHaveBeenCalled();
  });
  it("shows a sanitized check-in failure and retains the draft for retry", async () => {
    api.gateCheckIn.mockRejectedValueOnce(new Error("HTTP 500"));
    renderPage();await screen.findByTestId("input-gate-plate");fireEvent.change(screen.getByTestId("input-gate-first-name"),{target:{value:"Jordan"}});fireEvent.change(screen.getByTestId("input-gate-last-name"),{target:{value:"Hale"}});fireEvent.change(screen.getByTestId("input-gate-plate"),{target:{value:"4412"}});await waitFor(()=>expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByTestId("button-gate-check-in"));
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false)); expect(api.gateCheckIn).toHaveBeenCalledTimes(1); const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("We hit a snag on our end. Please try again in a moment.");
    expect(alert.hasAttribute("data-native-entry-error")).toBe(true);
    expect(alert.closest('[hidden], [inert], [aria-hidden="true"]')).toBeNull();
    expect(screen.queryByText("HTTP 500")).toBeNull();
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Jordan");
    expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("4412");
  });
  it("locks the GPS-determined company and localizes the current-location selector", async () => {
    locale.spanish = true;
    renderPage();
    expect(screen.queryByTestId("gate-locked-partner")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Seleccionar empresa" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Sitio | Acceso" })).toBeTruthy();
  });
  it("associates Gate entry labels and required state with every field", async () => {
    renderPage();
    const plate = await screen.findByRole("combobox", { name: /gatekeeper\.vehiclePlate/ });
    expect(plate.getAttribute("aria-required")).toBe("true");
    const plateLabel = document.querySelector('label[for="gate-vehicle-plate"]')!;
    expect(screen.getByTestId("button-gate-read-plate").compareDocumentPosition(plateLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Select Issuing State *" })).toBe(stateSelect());
    expect(stateSelect().selectedOptions[0]?.textContent).toBe("State");
    expect(screen.queryByText("gatekeeper.compactPlateHint")).toBeNull();
    expect(screen.getByRole("combobox", { name: /gatekeeper\.firstName/ }).getAttribute("aria-required")).toBe("true");
    expect(screen.getByRole("combobox", { name: /gatekeeper\.lastName/ }).getAttribute("aria-required")).toBe("true");
    expect(screen.getByRole("combobox", { name: "gatekeeper.company" })).toBeTruthy();
    expect(screen.queryByTestId("gate-locked-partner")).toBeNull();
    expect(screen.queryByRole("combobox", { name: /gatekeeper\.host/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: "gatekeeper.visitReason" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "gatekeeper.notes" })).toBeTruthy();
  });
  it("renders state-qualified plates from both the live event and active gate rows", async () => {
    api.list.mockResolvedValue([
      recentVisit({
        id: 87,
        vehiclePlate: "4412",
        plateState: "OK",
        checkOutTime: null,
      }),
    ]);
    liveMonitor.flash = {
      kind: "checked_in",
      visitId: 88,
      firstName: "Taylor",
      lastName: "Reed",
      company: "Acme",
      vehiclePlate: "ABC123",
      plateState: "TX",
      platePhotoUrl: null,
      siteName: "Acme HQ",
      at: "2026-08-27T12:00:00Z",
    };

    const view = renderPage();

    expect(
      (await screen.findByTestId("gate-live-flash")).textContent,
    ).toContain("TX • ABC123");
    await waitFor(() =>
      expect(view.container.textContent).toContain("OK • 4412"),
    );
  });

  it("waits for the authorized site id and renders its preferred states immediately before the plate input", async () => {
    let resolveSite!: (value: typeof SITE_CONTEXT) => void;
    api.getSiteContext.mockReturnValue(
      new Promise((resolve) => {
        resolveSite = resolve;
      }),
    );
    api.listPreferredPlateStates.mockResolvedValue({ preferred: ["TX"] });

    renderPage();
    await waitFor(() =>
      expect(api.getSiteContext).toHaveBeenCalledWith("ACME-HQ"),
    );
    expect(api.listPreferredPlateStates).not.toHaveBeenCalled();

    resolveSite(SITE_CONTEXT);
    await waitFor(() =>
      expect(api.listPreferredPlateStates).toHaveBeenCalledWith(42, "ACME-HQ"),
    );
    const trigger = screen.getByTestId("plate-state-picker-trigger");
    const plateInput = screen.getByTestId("input-gate-plate");
    expect(
      plateInput.compareDocumentPosition(trigger) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await waitFor(() => {
      const preferred = Array.from(stateSelect().options).slice(1, 4);
      expect(preferred.map((option) => option.textContent)).toEqual(["Oklahoma (OK)", "Texas (TX)", "Alabama (AL)"]);
    });
  });

  it("uses the national state fallback when site preferences fail", async () => {
    api.listPreferredPlateStates.mockRejectedValue(new Error("unavailable"));
    renderPage();

    await waitFor(() =>
      expect(api.listPreferredPlateStates).toHaveBeenCalledWith(42, "ACME-HQ"),
    );
    expect(Array.from(stateSelect().options).slice(1, 4).map((option) => option.textContent)).toEqual(["Oklahoma (OK)", "California (CA)", "Texas (TX)"]);
  });

  it("allows a plate-only check-in when state is unknown and GPS is inside the fence", async () => {
    renderPage();
    await screen.findByTestId("input-gate-plate");
    fireEvent.change(screen.getByTestId("input-gate-first-name"), {
      target: { value: "Jordan" },
    });
    fireEvent.change(screen.getByTestId("input-gate-last-name"), {
      target: { value: "Hale" },
    });
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    expect(document.getElementById("gate-entry-category")).toBeNull();
    await waitFor(() => {
      expect(
        (
          screen.getByRole("button", {
            name: "gatekeeper.checkInVisitor",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });

    fireEvent.click(
      screen.getByRole("button", { name: "gatekeeper.checkInVisitor" }),
    );

    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(1));
    expect(api.gateCheckIn.mock.calls[0][0]).toMatchObject({
      vehiclePlate: "4412",
      entryCategory: null,
    });
    expect(api.gateCheckIn.mock.calls[0][0].plateState).toBeUndefined();
  });

  it("uses the OCR confidence threshold, preserves manual correction, sends state, and resets it", async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("request-url")) {
          return {
            ok: true,
            json: async () => ({
              uploadURL: "/upload",
              objectPath: "/objects/plate.jpg",
            }),
          };
        }
        if (url.includes("finalize") || init?.method === "PUT")
          return { ok: true };
        return { ok: true };
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    api.readPlate
      .mockResolvedValueOnce({
        plate: "4412",
        state: "TX",
        plateConfidence: 0.97,
        stateConfidence: 0.79,
      })
      .mockResolvedValueOnce({
        plate: "4412",
        state: "tx",
        plateConfidence: 0.97,
        stateConfidence: 0.8,
      });
    const { container } = renderPage();
    await screen.findByTestId("input-gate-plate");

    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    await selectState("Oklahoma (OK)");
    const plateInput = container.querySelector<HTMLInputElement>(
      'input[type="file"][capture="environment"]',
    )!;
    const file = new File(["plate"], "plate.jpg", { type: "image/jpeg" });
    fireEvent.change(plateInput, { target: { files: [file] } });
    await waitFor(() => expect(api.readPlate).toHaveBeenCalled());
    await waitFor(() => {
      expect(stateSelect().selectedOptions[0]?.textContent).toBe("Oklahoma (OK)");
      expect(
        (screen.getByTestId("input-gate-plate") as HTMLInputElement).value,
      ).toBe("4412");
    });

    fireEvent.change(plateInput, { target: { files: [file] } });
    await waitFor(() => expect(api.readPlate).toHaveBeenCalled());
    await waitFor(() => {
      expect(stateSelect().selectedOptions[0]?.textContent).toBe("Texas (TX)");
      expect(screen.queryByText("Suggested state: TX")).toBeNull();
      expect(readGateVoiceDraft()).toMatchObject({ voiceMode: "check-in", vehiclePlate: "4412", plateState: "TX" });
    });
    act(() => fillGateVoiceDraft({ firstName: "Bob", lastName: "Smith", company: "Bob's Trucking" }));
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Bob");
    expect(readGateVoiceDraft()).toMatchObject({ firstName: "Bob", company: "Bob's Trucking", vehiclePlate: "4412", plateState: "TX" });
    await selectState("Oklahoma (OK)");
    expect(screen.queryByText("State corrected: OK")).toBeNull();
    fireEvent.change(screen.getByTestId("input-gate-first-name"), {
      target: { value: "Jordan" },
    });
    fireEvent.change(screen.getByTestId("input-gate-last-name"), {
      target: { value: "Hale" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "gatekeeper.checkInVisitor" }),
    );

    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(1));
    expect(api.gateCheckIn.mock.calls[0][0]).toMatchObject({
      plateState: "OK",
      vehiclePlate: "4412",
    });
    await waitFor(() => {
      expect(stateSelect().selectedOptions[0]?.textContent).toBe("State");
      expect(screen.queryByText("State corrected: OK")).toBeNull();
    });
  });

  it("clears stale state across sequential voice plates and replaces both when voice supplies state", async () => {
    const recognitions: Array<{
      onresult: ((event: any) => void) | null;
      onend: (() => void) | null;
    }> = [];
    class FakeRecognition {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult: ((event: any) => void) | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start = vi.fn(() => this.onstart?.());
      stop = vi.fn(() => this.onend?.());

      constructor() {
        recognitions.push(this);
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: FakeRecognition,
    });
    const speak = async (transcript: string) => {
      if (!recognitions.at(-1)?.onresult) {
        window.dispatchEvent(new Event("vndrly:gate-voice"));
      }
      await waitFor(() => expect(recognitions.at(-1)?.onresult).toBeTypeOf("function"));
      const recognition = recognitions.at(-1)!;
      recognition.onresult?.({
        results: { 0: { 0: { transcript } }, length: 1 },
      });
      recognition.onend?.();
    };

    try {
      renderPage();
      await screen.findByTestId("input-gate-plate");

      await speak("state OK plate OLD 123 driver Jane Doe");
      await waitFor(() => {
        expect(
          (screen.getByTestId("input-gate-plate") as HTMLInputElement).value,
        ).toBe("OLD123");
        expect(stateSelect().selectedOptions[0]?.textContent).toBe("Oklahoma (OK)");
      });

      // Model a slower render/assertion cycle where continuous recognition has
      // already restarted. Feeding the live recognizer must not toggle it off.
      await waitFor(() => expect(recognitions.at(-1)?.onresult).toBeTypeOf("function"));
      await speak("plate NEW 456 driver Jane Doe");
      await waitFor(() => {
        expect(
          (screen.getByTestId("input-gate-plate") as HTMLInputElement).value,
        ).toBe("NEW456");
        expect(stateSelect().selectedOptions[0]?.textContent).toBe("State");
      });
      fireEvent.click(
        screen.getByRole("button", { name: "gatekeeper.checkInVisitor" }),
      );
      await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalled());

      await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));
      await speak("check in state TX plate FINAL 9 driver Jane Doe");
      await waitFor(() => {
        expect(
          (screen.getByTestId("input-gate-plate") as HTMLInputElement).value,
        ).toBe("FINAL9");
        expect(stateSelect().selectedOptions[0]?.textContent).toBe("Texas (TX)");
      });
    } finally {
      delete (window as typeof window & { SpeechRecognition?: unknown })
        .SpeechRecognition;
    }
  });

  it("replaces prior composite auto-fill after switching to a state with a different exact match and preserves manual edits", async () => {
    api.listAllVisits.mockResolvedValue([
      recentVisit(),
      recentVisit({
        id: 2,
        firstName: "Texas",
        lastName: "Driver",
        company: "Lone Star Services",
        plateState: "TX",
        purpose: "Inspection",
        expectedDurationMinutes: 45,
        checkInTime: "2026-08-22T10:00:00Z",
      }),
    ]);
    renderPage();
    await screen.findByTestId("input-gate-plate");

    await selectState("Oklahoma (OK)");
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-first-name") as HTMLInputElement).value,
      ).toBe("Oklahoma");
      expect(
        (screen.getByTestId("input-gate-company") as HTMLInputElement).value,
      ).toBe("Sooner Services");
    });

    fireEvent.change(screen.getByTestId("input-gate-company"), {
      target: { value: "Manual Company" },
    });
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    await selectState("Texas (TX)");

    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-first-name") as HTMLInputElement).value,
      ).toBe("Texas");
      expect(
        (screen.getByTestId("input-gate-last-name") as HTMLInputElement).value,
      ).toBe("Driver");
      expect(
        (screen.getByTestId("input-gate-company") as HTMLInputElement).value,
      ).toBe("Manual Company");
    });

    fireEvent.click(
      screen.getByRole("button", { name: "gatekeeper.checkInVisitor" }),
    );
    await waitFor(() => expect(api.gateCheckIn).toHaveBeenCalledTimes(1));
    expect(api.gateCheckIn.mock.calls[0][0]).toMatchObject({
      firstName: "Texas",
      lastName: "Driver",
      company: "Manual Company",
      plateState: "TX",
      vehiclePlate: "4412",
    });
  });

  it("clears prior composite auto-fill after switching to a state with no match and preserves manual edits", async () => {
    api.listAllVisits.mockResolvedValue([recentVisit()]);
    renderPage();
    await screen.findByTestId("input-gate-plate");

    await selectState("Oklahoma (OK)");
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-last-name") as HTMLInputElement).value,
      ).toBe("Visitor");
    });

    fireEvent.change(screen.getByTestId("input-gate-first-name"), {
      target: { value: "Manual" },
    });
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });
    await selectState("Texas (TX)");

    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-first-name") as HTMLInputElement).value,
      ).toBe("Manual");
      expect(
        (screen.getByTestId("input-gate-last-name") as HTMLInputElement).value,
      ).toBe("");
      expect(
        (screen.getByTestId("input-gate-company") as HTMLInputElement).value,
      ).toBe("");
    });
  });

  it("does not show or prefill previous-visit details before a plate state is selected", async () => {
    api.list.mockResolvedValue([recentVisit()]);
    renderPage();
    await screen.findByTestId("input-gate-plate");

    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-first-name") as HTMLInputElement).value,
      ).toBe("");
      expect(screen.queryByText("gatekeeper.previousVisit")).toBeNull();
      expect(screen.queryByTestId("gate-last-driver-hint")).toBeNull();
    });
  });

  it("uses the selected state for same-number previous-visit behavior", async () => {
    api.listAllVisits.mockResolvedValue([
      recentVisit(),
      recentVisit({
        id: 2,
        firstName: "Texas",
        lastName: "Driver",
        company: "Lone Star Services",
        plateState: "TX",
        checkInTime: "2026-08-20T10:00:00Z",
      }),
    ]);
    renderPage();
    await screen.findByTestId("input-gate-plate");

    await selectState("Texas (TX)");
    fireEvent.change(screen.getByTestId("input-gate-plate"), {
      target: { value: "4412" },
    });

    await waitFor(() => {
      expect(
        (screen.getByTestId("input-gate-first-name") as HTMLInputElement).value,
      ).toBe("Texas");
      expect(
        (screen.getByTestId("input-gate-last-name") as HTMLInputElement).value,
      ).toBe("Driver");
      expect(screen.getByTestId("gate-last-driver-hint")).toBeTruthy();
    });
  });
});

describe("GatekeeperPage compact branded workspace", () => {
  it("shows the standard back control and a shadow-free branded Gate icon", () => {
    renderPage();
    expect(screen.getByTestId("button-back").getAttribute("href")).toBe("/gate/change-over");
    const icon = screen.getByTestId("gate-header-icon");
    expect(icon.getAttribute("class")).toContain("text-[var(--brand-primary)]");
    expect(icon.getAttribute("class")).not.toContain("card-icon-drop-shadow");
    expect(screen.queryByTestId("gate-watch-header")).toBeNull();
  });
  it("uses the top selectors and a GPS gauge without a selected-location card", async () => {
    renderPage();
    expect(await screen.findByTestId("select-gate-current-location")).toBeTruthy();
    expect(screen.getByTestId("gate-gps-indicator")).toBeTruthy();
    expect(screen.queryByTestId("gate-selected-location")).toBeNull();
    expect(screen.queryByText("123 Main St")).toBeNull();
  });

  it("fills the form before storage finishes and retains evidence for spoken submit", async () => {
    let finishUpload!: () => void;
    const upload = new Promise<void>(resolve => { finishUpload = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("request-url")) return { ok: true, json: async () => ({ uploadURL: "/upload", objectPath: "/objects/plate.jpg" }) };
      if (url.includes("finalize")) await upload;
      return { ok: true };
    }));
    api.readPlate.mockResolvedValue({ plate: "ABC123", state: null, plateConfidence: 0.7, stateConfidence: null, provider: "fastalpr" });
    const { container } = renderPage();
    await screen.findByTestId("input-gate-plate");
    fireEvent.change(container.querySelector('input[type="file"][capture="environment"]')!, { target: { files: [new File(["plate"], "plate.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("ABC123"));
    expect(api.readPlate).toHaveBeenCalledWith(expect.objectContaining({ imageBase64: expect.any(String), mimeType: "image/jpeg" }));
    expect(readGateVoiceDraft()?.capturePending).toBe(true);
    let submitted = false;
    const ready = waitForGateCapture().then(() => { submitted = true; });
    await Promise.resolve(); expect(submitted).toBe(false);
    await act(async () => { finishUpload(); });
    await ready;
    expect(readGateVoiceDraft()?.platePhotoUrl).toBe("/objects/plate.jpg");
    expect(readGateVoiceDraft()?.gateCapture).toMatchObject({ images: [expect.objectContaining({ objectPath: "/objects/plate.jpg" })] });
    expect(api.gateCheckIn).not.toHaveBeenCalled();
  });

  it("uses successful plate and state OCR to fill the newest exact authorized history match", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("request-url")) return {
        ok: true,
        json: async () => ({ uploadURL: "/upload", objectPath: "/objects/plate.jpg" }),
      };
      if (url.includes("finalize") || init?.method === "PUT") return { ok: true };
      return { ok: true };
    }));
    api.listAllVisits.mockResolvedValue([
      recentVisit({ checkInTime: "2026-08-20T10:00:00Z" }),
      recentVisit({
        id: 2,
        firstName: "Latest",
        lastName: "Driver",
        company: "Current Hauling",
        purpose: "Fresh delivery",
        expectedDurationMinutes: 120,
        checkInTime: "2026-08-25T10:00:00Z",
      }),
    ]);
    api.readPlate.mockResolvedValue({
      plate: "44-12",
      state: "OK",
      plateConfidence: 0.98,
      stateConfidence: 0.95,
    });
    const { container } = renderPage();
    await screen.findByTestId("input-gate-plate");
    const plateInput = container.querySelector<HTMLInputElement>('input[type="file"][capture="environment"]')!;
    fireEvent.change(plateInput, {
      target: { files: [new File(["plate"], "plate.jpg", { type: "image/jpeg" })] },
    });
    expect(screen.queryByTestId("gate-confirm-recognition")).toBeNull();

    await waitFor(() => {
      expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Latest");
      expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("Driver");
      expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("Current Hauling");
      expect((screen.getByTestId("input-gate-purpose") as HTMLTextAreaElement).value).toBe("Fresh delivery");
      expect((screen.getByTestId("input-gate-duration") as HTMLInputElement).value).toBe("240");
    });

    fireEvent.change(screen.getByTestId("input-gate-company"), { target: { value: "Manual Company" } });
    await waitFor(() => expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("Manual Company"));
    expect(api.listAllVisits).toHaveBeenCalledWith({gateStationId:'11111111-1111-4111-8111-111111111111'});
  });

  it("does not guess identity from low-confidence or state-free OCR", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("request-url")) return {
        ok: true,
        json: async () => ({ uploadURL: "/upload", objectPath: "/objects/plate.jpg" }),
      };
      if (url.includes("finalize") || init?.method === "PUT") return { ok: true };
      return { ok: true };
    }));
    api.listAllVisits.mockResolvedValue([recentVisit()]);
    api.readPlate.mockResolvedValue({
      plate: "4412",
      state: "OK",
      plateConfidence: 0.98,
      stateConfidence: 0.79,
    });
    const { container } = renderPage();
    await screen.findByTestId("input-gate-plate");
    const plateInput = container.querySelector<HTMLInputElement>('input[type="file"][capture="environment"]')!;
    fireEvent.change(plateInput, {
      target: { files: [new File(["plate"], "plate.jpg", { type: "image/jpeg" })] },
    });
    expect(screen.queryByTestId("gate-confirm-recognition")).toBeNull();

    await waitFor(() => expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("4412"));
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("");
    expect(stateSelect().selectedOptions[0]?.textContent).toBe("State");
  });

  it("fills a low-confidence plate for gatekeeper correction without a confirmation click", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("request-url")) return {
        ok: true,
        json: async () => ({ uploadURL: "/upload", objectPath: "/objects/plate.jpg" }),
      };
      if (url.includes("finalize") || init?.method === "PUT") return { ok: true };
      return { ok: true };
    }));
    api.listAllVisits.mockResolvedValue([recentVisit()]);
    api.readPlate.mockResolvedValue({
      plate: "4412",
      state: "OK",
      plateConfidence: 0.79,
      stateConfidence: 0.95,
    });
    const { container } = renderPage();
    await screen.findByTestId("input-gate-plate");
    const plateInput = container.querySelector<HTMLInputElement>('input[type="file"][capture="environment"]')!;
    fireEvent.change(plateInput, {
      target: { files: [new File(["plate"], "plate.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("4412"));
    expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("4412");


    expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("4412");
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("");
  });

  it("gives on-site entries the scrollable card area without checkout notes", async () => {
    renderPage();

    const card = await screen.findByTestId("gate-on-site-card");
    expect(card.getAttribute("data-brand-outline")).toBe("true");
    expect(card.style.height).toBe("");

    const entries = within(card).getByTestId("gate-on-site-entries");
    expect(entries.className).toContain("flex-1");
    expect(entries.className).toContain("overflow-y-auto");
    expect(entries.nextElementSibling).toBeNull();
    expect(within(card).queryByTestId("gate-checkout-notes-region")).toBeNull();
  });

  it("uses mini-card buttons for web Gate actions without a history footer", async () => {
    renderPage();
    const card = await screen.findByTestId("gate-on-site-card");

    await waitFor(() => expect(api.list).toHaveBeenCalled());
    expect(within(card).queryByTestId("button-gate-full-history")).toBeNull();

    const refresh = screen.getByTestId("button-gate-refresh");
    expect(refresh.querySelector("img")).toBeNull();
    expect(refresh.querySelector("svg")).toBeTruthy();
    const actionIds = [
      "button-gate-read-plate",
      "button-gate-vehicle-photo",
      "button-gate-check-in",
    ];
    for (const id of actionIds) {
      expect(screen.getByTestId(id).querySelector("img")).toBeNull();
      expect(screen.getByTestId(id).className).toContain("gate-history-filter");
    }
    expect(screen.getByTestId("gate-new-entry-card").getAttribute("data-brand-outline")).toBe("true");
  });

  it("uses the compact branded form-control standard for a new gate entry", async () => {
    renderPage();

    for (const id of [
      "input-gate-plate",
      "input-gate-first-name",
      "input-gate-last-name",
      "input-gate-company",
      "input-gate-duration",
    ]) {
      const control = await screen.findByTestId(id);
      expect(control.classList.contains("hub-branded-field")).toBe(true);
    }

    for (const id of ["select-gate-current-location"]) {
      const control = await screen.findByTestId(id);
      expect(control.classList.contains("hub-branded-field")).toBe(true);
      expect(control.className).not.toContain("h-14");
      expect(control.className).not.toContain("text-lg");
    }

    expect(screen.queryByTestId("gate-locked-partner")).toBeNull();

    for (const id of ["input-gate-notes"]) {
      const control = await screen.findByTestId(id);
      expect(control.className).toContain("rounded-xl");
      expect(control.className).toContain("border-2");
      expect(control.className).toContain("border-[color:var(--brand-primary)]");
      expect(control.className).toContain("bg-[#303236]");
      expect(control.className).not.toContain("rounded-full");
    }

    expect(screen.getByTestId("input-gate-duration").tagName).toBe("SELECT");
    expect(screen.getByTestId("input-gate-purpose").tagName).toBe("SELECT");
    expect(screen.getByTestId("input-gate-notes").getAttribute("rows")).toBe("3");
  });

  it("renders web Visit reason while site context resolves without a spinner or history footer", async () => {
    let resolveSite!: (site: typeof SITE_CONTEXT) => void;
    api.getSiteContext.mockReturnValue(new Promise((resolve) => {
      resolveSite = resolve;
    }));

    const { queryClient } = renderPage();
    const card = await screen.findByTestId("gate-on-site-card");
    await waitFor(() => expect(api.getSiteContext).toHaveBeenCalledWith("ACME-HQ"));
    const entry = screen.getByTestId("gate-new-entry-card");
    expect(within(entry).getByTestId("input-gate-purpose")).toBeTruthy();
    expect(entry.querySelector("[data-native-entry-site-loading]")).toBeNull();
    expect(within(card).queryByTestId("button-gate-full-history")).toBeNull();

    resolveSite(SITE_CONTEXT);
    await waitFor(() => expect(queryClient.getQueryData(["gatekeeper-site-context", "ACME-HQ"])).toEqual(SITE_CONTEXT));
    expect(within(card).queryByTestId("button-gate-full-history")).toBeNull();
  });

  it("caps on-site traffic at 100 and excludes pending admissions", async () => {
    api.list.mockResolvedValue([
      ...Array.from({ length: 5 }, (_, i) => recentVisit({ id: i + 1, checkOutTime: null, admissionStatus: "pending" })),
      ...Array.from({ length: 105 }, (_, i) => recentVisit({ id: i + 10, checkOutTime: null, admissionStatus: "admitted" })),
      recentVisit({ id: 999, checkOutTime: null, siteLocationId: 999 }),
    ]);
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = await screen.findByTestId("gate-on-site-entries");
    await waitFor(() => expect(within(list).getAllByRole("button", { name: /Oklahoma Visitor/ })).toHaveLength(100));
    expect(within(list).queryByTestId("gate-pending-visitors")).toBeNull();
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    expect(screen.queryByTestId("gate-arrivals")).toBeNull();
  });

  it("limits departures to the 100 latest at the selected site", async () => {
    api.listAllVisits.mockResolvedValue(Array.from({ length: 105 }, (_, i) => recentVisit({ id: i + 1, checkOutTime: new Date(Date.UTC(2026, 9, 22, 10, i)).toISOString() })));
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    fireEvent.click(screen.getByRole("button", { name: "gatekeeper.checkedOutTab" }));
    await waitFor(() => expect(screen.getAllByTestId("gate-recent-departure")).toHaveLength(100));
    fireEvent.click(screen.getAllByTestId("gate-recent-departure")[0]);
    await waitFor(() => expect(api.get).toHaveBeenCalledWith(105));
  });

  it("names the independently scrollable Gate regions and associates their form labels", async () => {
    renderPage(); fireEvent.click(screen.getByTestId("gate-card-switch"));
    const card = await screen.findByTestId("gate-on-site-card");
    expect(within(card).getByRole("region", { name: "gatekeeper.checkedInTab" })).toBeTruthy();
    expect(within(card).queryByRole("region", { name: "gatekeeper.checkOutNotes" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "gatekeeper.checkOutNotes" })).toBeNull();
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    expect(screen.getByRole("combobox", { name: "Expected Time" })).toBe(screen.getByTestId("input-gate-duration"));
  });

  it("exposes selected duration and captured-photo states on the branded Gate controls", async () => {
    renderPage();
    const duration = await screen.findByRole("combobox", { name: "Expected Time" });
    expect(Array.from(duration.querySelectorAll("option"), option => option.value)).toEqual(["240", "600", "720"]);
    expect((duration as HTMLSelectElement).value).toBe("240");
    fireEvent.change(duration, { target: { value: "720" } });
    expect((duration as HTMLSelectElement).value).toBe("720");
    expect(screen.getByTestId("button-gate-read-plate").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("button-gate-vehicle-photo").getAttribute("aria-pressed")).toBe("false");
  });
});

vi.mock("@/hooks/use-gate-operating-context",()=>({useGateOperatingContext:()=>({operating:{siteId:1,stationId:"gate"},canOperate:()=>true,myGate:()=>{}})}));

describe("the Gate with no connection", () => {
  const fill = async () => {
    await screen.findByTestId("input-gate-plate");
    fireEvent.change(screen.getByTestId("input-gate-first-name"), { target: { value: "Jordan" } });
    fireEvent.change(screen.getByTestId("input-gate-last-name"), { target: { value: "Hale" } });
    fireEvent.change(screen.getByTestId("input-gate-plate"), { target: { value: "4412" } });
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));
  };
  it("saves a check-in on this computer instead of refusing it, and lets that visitor be checked out", async () => {
    api.list.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    await fill();
    fireEvent.click(screen.getByTestId("button-gate-check-in"));
    const saved = await screen.findByTestId("gate-offline-saved");
    expect(within(saved).queryByText("gatekeeper.savedOnDeviceTitle (1)")).toBeNull();
    expect(within(saved).getByText(/gatekeeper\.offlineCheckIn · Jordan Hale/)).toBeTruthy();
    expect(offlineStore.entries[0].payload).toMatchObject({
      siteLocationId: 42, gateStationId: "11111111-1111-4111-8111-111111111111", direction: "entry", plate: "4412",
      reportedVisitor: { firstName: "Jordan", lastName: "Hale" },
    });
    // The form is clear for the next vehicle, and nothing says the check-in failed.
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText("No connection. Try again.")).toBeNull();
    expect(screen.queryByText("Failed to fetch")).toBeNull();
    // That visitor leaves before the connection returns.
    fireEvent.click(within(saved).getByRole("button", { name: "gatekeeper.checkOut" }));
    await waitFor(() => expect(offlineStore.entries[1]?.payload).toMatchObject({ siteLocationId: 42, direction: "exit", entryOperationId: "op-1" }));
    await waitFor(() => expect(within(screen.getByTestId("gate-offline-saved")).queryByRole("button", { name: "gatekeeper.checkOut" })).toBeNull());
  });
  it("opens on the sites this computer last read when the Gate is opened with no connection", async () => {
    offlineStore.kept["gate.sites"] = { sites: [ASSIGNED_SITE], defaultSite: ASSIGNED_SITE };
    api.listAssignedGateSites.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    await screen.findByTestId("input-gate-plate");
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));
  });
  it("saves a missing-name check-in too: a missing detail is flagged later, never refused", async () => {
    api.list.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    await screen.findByTestId("input-gate-plate");
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId("button-gate-check-in"));
    await screen.findByTestId("gate-offline-saved");
    expect(offlineStore.entries[0].payload).toMatchObject({ direction: "entry", reportedVisitor: { firstName: "", lastName: "" } });
    expect(offlineStore.entries[0].payload.plate).toBeUndefined();
  });
  it("shows the storage failure and keeps the form when this browser cannot save it", async () => {
    offlineStore.fail = true;
    api.list.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    await fill();
    fireEvent.click(screen.getByTestId("button-gate-check-in"));
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false)); expect(api.gateCheckIn).not.toHaveBeenCalled(); expect((await screen.findByRole("alert")).textContent).toBe("gatekeeper.offlineStorageError");
    expect(screen.queryByTestId("gate-offline-saved")).toBeNull();
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Jordan");
  });
  it("does not save a check-in the server itself refused", async () => {
    api.gateCheckIn.mockRejectedValue(Object.assign(new Error("Not allowed here"), { status: 403 }));
    renderPage();
    await fill();
    fireEvent.click(screen.getByTestId("button-gate-check-in"));
    await waitFor(() => expect((screen.getByTestId("button-gate-check-in") as HTMLButtonElement).disabled).toBe(false)); expect(api.gateCheckIn).toHaveBeenCalledTimes(1); expect((await screen.findByRole("alert")).textContent).toBe("Not allowed here");
    expect(offlineStore.entries).toEqual([]);
  });
  it.each([
    ["HTTP 500", "We hit a snag on our end. Please try again in a moment."],
    ["This visit cannot be checked out from this gate.", "This visit cannot be checked out from this gate."],
  ])("shows the checkout failure in the active log and keeps the visit (%s)", async (reason, message) => {
    api.list.mockResolvedValue([recentVisit({ id: 28, checkOutTime: null, admissionStatus: "admitted" })]);
    api.gateCheckOut.mockRejectedValueOnce(new Error(reason));
    renderPage();
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = await screen.findByTestId("gate-on-site-entries");
    fireEvent.click(await within(list).findByRole("button", { name: "gatekeeper.checkOut" }));
    fireEvent.click(within(list).getByRole("button", { name: "gatekeeper.voiceConfirm" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(message);
    expect(alert.hasAttribute("data-native-entry-error")).toBe(true);
    expect(alert.closest("#gate-activity-panel")).not.toBeNull();
    expect(alert.closest('[hidden], [inert], [aria-hidden="true"]')).toBeNull();
    expect(document.querySelector("#gate-entry-panel")?.hasAttribute("inert")).toBe(true);
    expect(api.gateCheckOut).toHaveBeenCalledTimes(1);
    expect(offlineStore.entries).toEqual([]);
    expect(within(list).getByRole("button", { name: "gatekeeper.checkOut" })).toBeTruthy();
    if (reason === "HTTP 500") expect(screen.queryByText(reason)).toBeNull();
  });

  it("refreshes traffic immediately after a confirmed outer checkout", async () => {
    api.list.mockResolvedValue([recentVisit({ id: 28, checkOutTime: null, admissionStatus: "admitted" })]);
    api.gateCheckOut.mockResolvedValue(recentVisit({ id: 28 }));
    const { queryClient } = renderPage({ gates: [], visits: [] });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = await screen.findByTestId("gate-on-site-entries");
    fireEvent.click(await within(list).findByRole("button", { name: "gatekeeper.checkOut" }));
    fireEvent.click(within(list).getByRole("button", { name: "gatekeeper.voiceConfirm" }));
    await waitFor(() => expect(api.gateCheckOut).toHaveBeenCalled());
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["gate-area-traffic"] }));
  });

  it("saves a check-out on this computer and takes the visitor off the on-site list", async () => {
    api.list.mockResolvedValue([recentVisit({ id: 28, checkOutTime: null, admissionStatus: "admitted" })]);
    api.gateCheckOut.mockRejectedValue(new TypeError("Failed to fetch"));
    renderPage();
    fireEvent.click(screen.getByTestId("gate-card-switch"));
    const list = await screen.findByTestId("gate-on-site-entries");
    fireEvent.click(await within(list).findByRole("button", { name: "gatekeeper.checkOut" }));
    fireEvent.click(within(list).getByRole("button", { name: "gatekeeper.voiceConfirm" }));
    await waitFor(() => expect(offlineStore.entries[0]?.payload).toMatchObject({
      siteLocationId: 42, gateStationId: "11111111-1111-4111-8111-111111111111", direction: "exit", originalVisitId: 28, plate: "4412", plateState: "OK",
    }));
    const saved = await screen.findByTestId("gate-offline-saved");
    expect(within(saved).getByText(/gatekeeper\.offlineCheckOut · Oklahoma Visitor/)).toBeTruthy();
    await waitFor(() => expect(within(screen.getByTestId("gate-on-site-entries")).queryByRole("button", { name: /Oklahoma Visitor/ })).toBeNull());
  });
});
