vi.mock("./gate-change-over", () => ({ default: () => null }));
vi.mock("@/components/gate-shift-notes-list", () => ({ default: () => null }));
vi.mock("@/components/gate-coverage-map", () => ({ GateCoverageMap: () => null }));
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transcribe: vi.fn(),
  changeOver: vi.fn(),
  list: vi.fn(),
  listAllVisits: vi.fn(),
  listAssignedGateSites: vi.fn(),
  getSiteContext: vi.fn(),
}));

const sharedVoice = vi.hoisted(() => ({ recording: false, toggleRecording: vi.fn(async () => {}), stop: vi.fn() }));
vi.mock("@/hooks/use-askv-voice-session", () => ({ useAskVVoiceSession: () => sharedVoice }));

vi.mock("react-i18next", () => ({
  // The page hides a reply that has no translation, so this one key gets a sentence.
  useTranslation: () => ({ i18n: { language: "en" }, t: (key: string) => (key === "gatekeeper.askvDurationCaptured" ? "Yes. The expected on-site time is entered." : key) }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { userId: 1, vendorId: 42 } }),
}));

vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({ isOrgBranded: true, primary: "#159fb2" }),
  brandStyleVars: () => ({}),
}));

vi.mock("@/hooks/use-gate-live-monitor", () => ({
  useGateLiveMonitor: () => ({ flash: null, liveStatus: "live" }),
}));

vi.mock("@/lib/askv-transcribe", () => ({
  transcribeAskVRecording: (...args: unknown[]) => mocks.transcribe(...args),
}));

vi.mock("@/lib/change-over-api",()=>({changeOverRequest:mocks.changeOver}));
vi.mock("@/lib/visits-api", () => ({
  listAllVisits: (...args: unknown[]) => mocks.listAllVisits(...args),
  visitsApi: {
    list: (...args: unknown[]) => mocks.list(...args),
    listAssignedGateSites: (...args: unknown[]) => mocks.listAssignedGateSites(...args),
    getSiteContext: (...args: unknown[]) => mocks.getSiteContext(...args),
    readPlate: vi.fn(),
    gateCheckIn: vi.fn(),
    gateCheckOut: vi.fn(),
  },
}));

import GatekeeperPage from "./gatekeeper";
import { GateNativeVoiceBridge } from "@/components/gate-native-voice-bridge";
import { createSilentGateCheckIn, readGateVoiceDraft, gateCheckInBinding } from "@workspace/gate-booth";
import { normalizePlateState, parseSpokenPlateState } from "@workspace/plate-state";
import {visitsApi} from "@/lib/visits-api";
import { ASKV_NATURAL_VOICE_FLAG } from "@/lib/askv-natural-voice";
import { requestGateVoiceEntry } from "@/lib/gate-voice-launch";

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = () => true;

  mimeType = "audio/webm";
  state = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onerror: (() => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn(() => {
    this.state = "recording";
  });
  stop = vi.fn(() => {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["voice"], { type: this.mimeType }) });
    this.onstop?.();
  });

  constructor() {
    FakeMediaRecorder.instances.push(this);
  }
}

class FakeSpeechRecognition {
  static instances: FakeSpeechRecognition[] = [];

  continuous = false;
  interimResults = false;
  lang = "";
  onstart: (() => void) | null = null;
  onresult: ((event: {
    resultIndex: number;
    results: Array<{ 0: { transcript: string }; isFinal: boolean }>;
  }) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(() => this.onstart?.());
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn(() => this.onend?.());

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }

  emit(transcript: string, resultIndex = 0) {
    const results = Array.from({ length: resultIndex + 1 }, () => ({
      0: { transcript: "already delivered" },
      isFinal: true,
    }));
    results[resultIndex] = { 0: { transcript }, isFinal: true };
    this.onresult?.({
      resultIndex,
      results,
    });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }
}

Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
  configurable: true,
  value: vi.fn(),
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <GatekeeperPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  mocks.changeOver.mockResolvedValue({stations:[],gates:[],visits:[],siteIds:[],groupId:null});
  FakeMediaRecorder.instances = [];
  FakeSpeechRecognition.instances = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
  }));
  mocks.list.mockResolvedValue([]);
  mocks.listAllVisits.mockResolvedValue([]);
  mocks.listAssignedGateSites.mockResolvedValue({ sites: [], defaultSite: null });
  mocks.getSiteContext.mockRejectedValue(new Error("No selected test site"));
  mocks.transcribe.mockResolvedValue(
    "check in Bob Villa from NewCo plate ABC123 for equipment delivery",
  );
  window.localStorage.setItem(ASKV_NATURAL_VOICE_FLAG, "0");
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(async () => ({
        getTracks: () => [{ stop: vi.fn() }],
      })),
    },
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(ASKV_NATURAL_VOICE_FLAG);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function prepareKnownVisitGate(){
 const site={id:309,name:"Flywheel Energy Spur",siteCode:"SITE-B40D77D2",partnerId:7,partnerName:"Flywheel Energy"};
 const gate={id:"gate",name:"Main",siteId:site.id};
 mocks.listAssignedGateSites.mockResolvedValue({sites:[site],defaultSite:site});
 mocks.getSiteContext.mockResolvedValue({site,partner:{id:7,name:"Flywheel Energy"},vendors:[]});
 mocks.changeOver.mockImplementation(async(path:string)=>path.startsWith("/stations?")?{stations:[gate]}:{gates:[gate],visits:[],siteIds:[site.id],groupId:null});
}

describe("GatekeeperPage voice entry", () => {
  it("fills the live split plate transcript and accepts a surname correction in the rendered form", async () => {
    prepareKnownVisitGate(); renderPage();
    await screen.findByTestId("input-gate-first-name");
    const collector = createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState });
    act(() => collector.engage({ path: "/gate", gateDraft: readGateVoiceDraft() }));
    for (const text of ["Check in Matt or Guile.", "At C11259, Oklahoma.", "Last name Argyle"]) {
      act(() => collector.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, text));
    }
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Matt");
    expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("Argyle");
    expect(readGateVoiceDraft()).toMatchObject({ vehiclePlate: "C11259", plateState: "OK" });
    expect(visitsApi.gateCheckIn).not.toHaveBeenCalled();
  });
  it("applies the exact spoken Bob Smith details to the rendered form without a check-in prefix", async () => {
    prepareKnownVisitGate(); renderPage();
    await screen.findByTestId("input-gate-first-name");
    const collector = createSilentGateCheckIn({ normalizePlateState, parseSpokenPlateState });
    act(() => {
      collector.engage({ path: "/gate", gateDraft: readGateVoiceDraft() });
      collector.hear({ path: "/gate", gateDraft: readGateVoiceDraft() }, "First name Bob, second name Smith, Oklahoma tag ABC497.");
    });
    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Bob");
    expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("Smith");
    expect(readGateVoiceDraft()).toMatchObject({ vehiclePlate: "ABC497", plateState: "OK" });
    expect(visitsApi.gateCheckIn).not.toHaveBeenCalled();
  });
  it("applies iOS bridge fill commands to the actual rendered Gate form", async () => {
    window.history.replaceState({}, "", "/gate");
    const postMessage = vi.fn();
    Object.assign(window, { ReactNativeWebView: { postMessage } });
    prepareKnownVisitGate(); renderPage();
    await screen.findByTestId("input-gate-first-name");
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const bridge = render(<QueryClientProvider client={client}><GateNativeVoiceBridge /></QueryClientProvider>);
    try {
      const { pageId } = JSON.parse(postMessage.mock.calls.at(-1)![0]);
      act(() => window.dispatchEvent(new CustomEvent("gate-askv-command", { detail: { type: "gate-askv-command", pageId, action: "fill-check-in", binding: gateCheckInBinding(readGateVoiceDraft()), values: { firstName: "Bob", lastName: "Smith", vehiclePlate: "ABC497", plateState: "OK" } } })));
      expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Bob");
      expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("Smith");
      expect(readGateVoiceDraft()).toMatchObject({ vehiclePlate: "ABC497", plateState: "OK" });
      expect(visitsApi.gateCheckIn).not.toHaveBeenCalled();
    } finally { bridge.unmount(); delete (window as any).ReactNativeWebView; window.history.replaceState({}, "", "/"); }
  });
  it("routes entry and log PTT to one shared recording action", async () => {
    prepareKnownVisitGate(); renderPage();
    await screen.findByTestId("input-gate-first-name");
    const toggles = screen.getAllByRole("button", {name: "Start recording for V", hidden: true});
    expect(toggles).toHaveLength(2);
    fireEvent.click(toggles[0]); fireEvent.click(toggles[1]);
    expect(sharedVoice.toggleRecording).toHaveBeenCalledTimes(2);
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    expect(visitsApi.gateCheckIn).not.toHaveBeenCalled();
  });

  it("routes the existing Gate voice trigger through the shared session", async () => {
    renderPage(); await screen.findByTestId("input-gate-first-name");
    act(() => requestGateVoiceEntry());
    expect(sharedVoice.toggleRecording).toHaveBeenCalledOnce();
    expect(FakeMediaRecorder.instances).toHaveLength(0);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
  });

  it("does not start recording from a persisted request or page refresh", async () => {
    sessionStorage.setItem("vndrly:gate-voice-pending", "1");
    renderPage(); await screen.findByTestId("input-gate-first-name");
    expect(sharedVoice.toggleRecording).not.toHaveBeenCalled();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it("leaves microphone and conversation ownership with the shared provider when Gate unmounts", async () => {
    const view = renderPage(); await screen.findByTestId("input-gate-first-name");
    view.unmount();
    expect(sharedVoice.stop).not.toHaveBeenCalled();
    expect(mocks.transcribe).not.toHaveBeenCalled();
  });

  it("loads complete visit memory and replaces a plate-prefilled driver from a first-name prefix", async () => {
    prepareKnownVisitGate();
    const baseVisit = {
      phone: null,
      email: null,
      platePhotoUrl: null,
      vehiclePhotoUrl: null,
      purpose: "Delivery",
      expectedDurationMinutes: 60,
      hostType: "partner" as const,
      hostPartnerId: 7,
      hostVendorId: null,
      hostPartnerName: "Flywheel Energy",
      hostVendorName: null,
      siteLocationId: 309,
      siteName: "Flywheel Energy Spur",
      siteCode: "SITE-B40D77D2",
      checkOutTime: "2026-08-26T11:00:00Z",
      autoCheckedOut: false,
      plateState: "TX",
      checkInLatitude: 34.64,
      checkInLongitude: -97.66,
    };
    mocks.listAllVisits.mockResolvedValue([
      {
        ...baseVisit,
        id: 101,
        firstName: "Bob",
        lastName: "Villa",
        company: "Peak Energy",
        vehiclePlate: "51D4A1",
        checkInTime: "2026-08-26T10:00:00Z",
      },
      {
        ...baseVisit,
        id: 100,
        firstName: "Bonnie",
        lastName: "West",
        company: "Peak Energy",
        vehiclePlate: "TX9911",
        checkInTime: "2026-08-25T10:00:00Z",
      },
    ]);

    renderPage();
    const plate = await screen.findByTestId("input-gate-plate");
    const user = userEvent.setup();
    await user.click(
      screen.getByTestId("plate-state-picker-trigger"),
    );
    await user.click(screen.getByRole("option", { name: "Texas (TX)" }));
    fireEvent.change(plate, { target: { value: "51D-4A1" } });

    await waitFor(() => {
      expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Bob");
      expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("Villa");
      expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("Peak Energy");
    });

    fireEvent.change(screen.getByTestId("input-gate-first-name"), { target: { value: "Bon" } });
    fireEvent.click(await screen.findByText("Bonnie West"));

    expect((screen.getByTestId("input-gate-first-name") as HTMLInputElement).value).toBe("Bonnie");
    expect((screen.getByTestId("input-gate-last-name") as HTMLInputElement).value).toBe("West");
    expect((screen.getByTestId("input-gate-company") as HTMLInputElement).value).toBe("Peak Energy");
    expect((screen.getByTestId("input-gate-plate") as HTMLInputElement).value).toBe("51D4A1");
  });

  it("opens distinct driver choices after selecting an exact known company", async () => {
    prepareKnownVisitGate();
    const baseVisit = {
      phone: null,
      email: null,
      platePhotoUrl: null,
      vehiclePhotoUrl: null,
      purpose: "Delivery",
      notes: null,
      checkOutNotes: null,
      admissionStatus: "admitted" as const,
      expectedDurationMinutes: 60,
      hostType: "partner" as const,
      hostPartnerId: 7,
      hostVendorId: null,
      hostPartnerName: "Flywheel Energy",
      hostVendorName: null,
      siteLocationId: 309,
      siteName: "Flywheel Energy Spur",
      siteCode: "SITE-B40D77D2",
      checkOutTime: "2026-08-26T11:00:00Z",
      autoCheckedOut: false,
      plateState: "TX",
      checkInLatitude: 34.64,
      checkInLongitude: -97.66,
    };
    mocks.listAllVisits.mockResolvedValue([
      {
        ...baseVisit,
        id: 101,
        firstName: "Bob",
        lastName: "Villa",
        company: "Peak Energy",
        vehiclePlate: "51D4A1",
        checkInTime: "2026-08-26T10:00:00Z",
      },
      {
        ...baseVisit,
        id: 100,
        firstName: "Bonnie",
        lastName: "West",
        company: "Peak Energy",
        vehiclePlate: "TX9911",
        checkInTime: "2026-08-25T10:00:00Z",
      },
    ]);

    renderPage();
    const companyInput = await screen.findByTestId("input-gate-company");
    fireEvent.change(companyInput, { target: { value: "Peak" } });
    await waitFor(() => expect((companyInput as HTMLInputElement).value).toBe("Peak Energy"));
    fireEvent.focus(screen.getByTestId("input-gate-first-name"));

    expect(await screen.findByText("Bob Villa")).toBeTruthy();
    expect(screen.getByText("Bonnie West")).toBeTruthy();
  });
});

vi.mock("@/hooks/use-gate-operating-context",()=>({useGateOperatingContext:()=>({operating:{siteId:1,stationId:"gate"},canOperate:()=>true,myGate:()=>{}})}));
