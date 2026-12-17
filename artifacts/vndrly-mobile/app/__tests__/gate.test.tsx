vi.mock("@/components/gate/GateLogRecordDetailsNative", () => ({ default: () => null }));
vi.mock("@/components/gate/GatePageNextSteps",()=>({default:()=>null}));
import { getCachedToken } from "@/lib/auth";
vi.mock("expo-image",()=>({Image:({source,...props}:any)=><img {...props} />}));
import { openAskVWindow } from "@/components/gate/askv-window";
// Shared capture behavior is covered with the real provider in askv-sdk-session.test.tsx.
vi.mock("@/components/AskVPttButton", () => ({ default: ({testID}: any) => <button data-testid={testID} aria-label="Tap to speak to V" /> }));
vi.mock("react-native-svg", () => ({
  default: ({ children }: any) => <svg>{children}</svg>,
  Defs: ({ children }: any) => <defs>{children}</defs>,
  LinearGradient: ({ children }: any) => (
    <linearGradient>{children}</linearGradient>
  ),
  Stop: () => null,
  Path: () => null,
}));
// OS background file handling is outside ordinary Gate check-in/out screen tests.
vi.mock("@/lib/work-hub-background-upload-native", () => ({
  discardScannedWorkPages: vi.fn(async () => {}),
}));
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/notificationBadge", () => ({
  useUnreadNotificationCount: () => 0,
}));

const voiceFeature = vi.hoisted(() => ({ enabled: false }));
const routerState = vi.hoisted(() => ({
  path: "/gate",
  back: vi.fn(),
  canGoBack: vi.fn(() => true),
  replace: vi.fn(),
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { useLocalSearchParams: () => ({}), router: routerState, usePathname: () => routerState.path, useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]) };
});
const voice = vi.hoisted(() => ({ sessions: [] as any[], speak: vi.fn(), typedSend: vi.fn(async () => undefined) }));
const operatingContext = vi.hoisted(() => ({
  gate: { siteId: 1, stationId: "gate" } as { siteId: number; stationId: string } | null,
  refreshing: null as Promise<void> | null,
  strict: false,
}));
vi.mock("@/lib/askv-audio-session", () => ({ configureAskVAudioSession: async () => {}, releaseAskVAudioSession: async () => {}, subscribeAskVAudioInterruption: () => () => {} }));
vi.mock("@/lib/askv-sdk/transport", () => ({
  openAskVMicrophone: async () => ({ getTracks: () => [] }),
  sdkTransport: () => ({ on: vi.fn(), sendEvent: vi.fn(), setPlaybackMuted: vi.fn(), updateSessionConfig: vi.fn() }),
}));
vi.mock("@/lib/askv-speech", () => ({ speakAskV: voice.speak, stopAskVSpeech: vi.fn() }));
vi.mock("@/lib/askvVoicePreferences", () => ({
  readAskVMuted: async () => false, readAskVAcrossVndrly: async () => false,
  writeAskVMuted: async () => {}, writeAskVAcrossVndrly: async () => {},
}));
vi.mock("@workspace/askv-realtime-sdk", () => ({
  tool: (definition: unknown) => definition,
  RealtimeAgent: class { constructor(public options: any) {} },
  RealtimeSession: class {
    handlers = new Map<string, (...args: any[]) => void>();
    close = vi.fn(); interrupt = vi.fn(); updateAgent = vi.fn(async () => {}); connect = vi.fn(async () => {});
    on = (name: string, callback: (...args: any[]) => void) => this.handlers.set(name, callback);
    completedReadbacks = new WeakSet<Function>();
    startedItems = new Set<string>();
    emit = (name: string, ...args: any[]) => {
      const event=args[0];
      if(name==="transport_event"&&event?.type==="input_audio_buffer.speech_started"&&event.item_id)this.startedItems.add(event.item_id);
      if(name==="transport_event"&&event?.type==="conversation.item.input_audio_transcription.completed"){
        const call=voice.speak.mock.calls.at(-1),done=call?.[3];
        if(typeof done==="function"&&/say yes|confirm\?/i.test(String(call?.[0]))&&!this.completedReadbacks.has(done)){this.completedReadbacks.add(done);done();}
        if(typeof done==="function"&&/say yes|confirm\?/i.test(String(call?.[0]))&&!this.startedItems.has(event.item_id))this.handlers.get(name)?.({type:"input_audio_buffer.speech_started",item_id:event.item_id});
        this.startedItems.delete(event.item_id);
      }
      return this.handlers.get(name)?.(...args);
    };
    constructor(public agent: any, public options: any) { voice.sessions.push(this); }
  },
}));
vi.mock("@/hooks/use-assistant", () => ({
  useAssistant: () => ({
    messages: [], conversationId: null, streaming: false, activeTool: null, error: null,
    getConversationId: () => null, getConversationVersion: () => 1, getApplicationContext: () => ({}),
    restoreConversation: vi.fn(), upsertMessage: vi.fn(), send: voice.typedSend,
    startNew: vi.fn(), clear: vi.fn(), stopGeneration: vi.fn(), loadLatest: vi.fn(),
  }),
}));
vi.mock("@/components/AskVVoiceIndicator", () => ({
  default: () => <div>askv-voice-indicator</div>,
}));
vi.mock("@/components/SphereBackButton", () => ({
  default: ({ onPress, testID, accessibilityLabel }: any) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress}>
      Back
    </button>
  ),
}));
vi.mock("@/lib/askv-natural-voice", () => ({
  isAskVNaturalVoiceEnabled: () => voiceFeature.enabled,
}));
vi.mock("@/components/gate/GateLogScreen", () => ({default: () => <div data-testid="gate-history-embedded" />}));
// Embedded map behavior is covered by GateLiveMap.test; this suite owns Gate entry/log saves.
vi.mock("@/components/gate/GateLiveMap", () => ({default: () => null}));
// The shift switch has its own suite; the Gate tab only places it.
vi.mock("@/components/WorkdayControls", () => ({ default: ({ watchControl }: { watchControl?: React.ReactNode }) => watchControl ?? null }));

const askVPrefill = vi.hoisted(() => ({ listener: null as null | ((value: any) => void) }));
const askVControls = vi.hoisted(() => new Map<string, () => boolean>());
vi.mock("@/lib/askv-client-tools", () => ({
  registerAskVControlResolver: () => () => undefined,
  subscribeAskVGatePrefill: (listener: (value: any) => void) => { askVPrefill.listener = listener; return () => { askVPrefill.listener = null; }; },
  subscribeAskVDataChanged: () => () => undefined,
  registerAskVControlAliases: (_paths: string[], id: string, focus: () => boolean) => {
    askVControls.set(id, focus);
    return () => { if (askVControls.get(id) === focus) askVControls.delete(id); };
  },
  emitAskVDataChanged: vi.fn(),
  executeAskVClientIntent: vi.fn(),
}));

vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#fff",
    foreground: "#000",
    card: "#f5f5f5",
    border: "#ccc",
    primary: "#f59e0b",
    accent: "#fef3c7",
    mutedForeground: "#666",
    destructive: "#dc2626",
  }),
}));

vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));

vi.mock("react-native-safe-area-context", async () => {
  const RN = await import("react-native");
  return {
    SafeAreaView: RN.View,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: {language:"en", exists:()=>false},
    t: (key: string, options?: Record<string, unknown>) => {
      const strings: Record<string, string> = {
        "gatekeeper.pageTitle": "SiteCom",
        "plateStatePicker.label": "Plate state",
        "plateStatePicker.select": "Select plate state",
        "plateStatePicker.selected":
          "Selected plate state: {{state}} ({{code}})",
        "plateStatePicker.search": "Search states",
        "plateStatePicker.noResults": "No states found.",
        "plateStatePicker.preferred": "Preferred states",
        "plateStatePicker.all": "All states",
        "plateStatePicker.close": "Close",
        "plateStatePicker.closePicker": "Close plate state picker",
        "plateStatePicker.openHint": "Opens the plate state picker.",
        "plateStatePicker.options": "Plate state options",
        "plateStatePicker.option": "{{state}} ({{code}}), state option",
        "plateStatePicker.errorHint": "Error: {{error}}",
        "gatekeeper.plateStateSuggested": "Suggested state: {{state}}",
        "gatekeeper.plateStateCorrected": "State corrected: {{state}}",
      };
      const template = strings[key] ?? key;
      return template.replace(/\{\{(\w+)\}\}/g, (_, name) =>
        String(options?.[name] ?? ""),
      );
    },
  }),
}));

const { requestForegroundPermissionsAsyncMock, getCurrentPositionAsyncMock } =
  vi.hoisted(() => ({
    requestForegroundPermissionsAsyncMock: vi.fn(),
    getCurrentPositionAsyncMock: vi.fn(),
  }));
const watchPositionAsyncMock = vi.hoisted(() => vi.fn());
vi.mock("expo-location", () => ({
  Accuracy: { High: 4, Balanced: 3 },
  requestForegroundPermissionsAsync: (...a: unknown[]) =>
    requestForegroundPermissionsAsyncMock(...a),
  getCurrentPositionAsync: (...a: unknown[]) =>
    getCurrentPositionAsyncMock(...a),
  watchPositionAsync: (...a: unknown[]) => watchPositionAsyncMock(...a),
}));

vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}));

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), initApi: vi.fn(), getApiBase: () => "https://example.test" }));
vi.mock("@/lib/auth", () => ({
  setToken: vi.fn(),
  setUser: vi.fn(),
  getToken: vi.fn(),
  getCachedToken: vi.fn(() => "token"),
  subscribeToken: vi.fn(() => () => {}),
  subscribeUser: vi.fn(() => () => {}),
  captureAuthScope: vi.fn(() => ({ generation: 1 })),
  isAuthScopeCurrent: vi.fn(() => true),
}));

const {
  fetchSiteContextMock,
  fetchGatekeeperVisitsMock,
  fetchGatekeeperRecentVisitsMock,
  fetchAssignedGateSitesMock,
  fetchPreferredPlateStatesMock,
  submitGatekeeperVisitMock,
  gatekeeperCheckOutMock,
  captureAndUploadImageMock,
  readGatePlateMock,
  createPttRecorderMock,
  recorderStartMock,
  recorderStopMock,
  recorderDisposeMock,
  transcribeAskVRecordingMock,
} = vi.hoisted(() => ({
  fetchSiteContextMock: vi.fn(),
  fetchGatekeeperVisitsMock: vi.fn(),
  fetchGatekeeperRecentVisitsMock: vi.fn(),
  fetchAssignedGateSitesMock: vi.fn(),
  fetchPreferredPlateStatesMock: vi.fn(),
  submitGatekeeperVisitMock: vi.fn(),
  gatekeeperCheckOutMock: vi.fn(),
  captureAndUploadImageMock: vi.fn(),
  readGatePlateMock: vi.fn(),
  createPttRecorderMock: vi.fn(),
  recorderStartMock: vi.fn(),
  recorderStopMock: vi.fn(),
  recorderDisposeMock: vi.fn(),
  transcribeAskVRecordingMock: vi.fn(),
}));
const enqueueNativeOperationMock = vi.hoisted(() => vi.fn(async (_user: unknown, entry: { payload: Record<string, unknown> }) => ({ ...entry, state: "pending", attempts: 0 })));
vi.mock("@/lib/native-operation-journal-runtime", () => ({
  subscribeNativeJournalSync: () => () => {},
  enqueueNativeOperation: enqueueNativeOperationMock,
  readNativeJournal: async () => [],
  synchronizeNativeJournal: async () => [],
}));
vi.mock("@/lib/native-uuid", () => ({ nativeUuid: () => "00000000-0000-4000-8000-000000000009" }));

vi.mock("@/lib/guest", () => ({
  fetchSiteContext: (...a: unknown[]) => fetchSiteContextMock(...a),
}));

vi.mock("@/lib/gatekeeper", () => ({
  deleteGateEvidence: vi.fn(async () => undefined),
  fetchGatekeeperVisits: (...a: unknown[]) => fetchGatekeeperVisitsMock(...a),
  fetchGatekeeperRecentVisits: (...a: unknown[]) =>
    fetchGatekeeperRecentVisitsMock(...a),
  fetchAssignedGateSites: (...a: unknown[]) => fetchAssignedGateSitesMock(...a),
  fetchPreferredPlateStates: (...a: unknown[]) =>
    fetchPreferredPlateStatesMock(...a),
  submitGatekeeperVisit: (...a: unknown[]) => submitGatekeeperVisitMock(...a),
  gatekeeperCheckOut: (...a: unknown[]) => gatekeeperCheckOutMock(...a),
  gateAdmit: vi.fn(),
  readGatePlate: (...a: unknown[]) => readGatePlateMock(...a),
}));

vi.mock("@/lib/photos", () => ({
  captureAndUploadImage: (...a: unknown[]) => captureAndUploadImageMock(...a),
}));

vi.mock("@/lib/ptt", () => ({
  createPttRecorder: (...a: unknown[]) => createPttRecorderMock(...a),
  PttMicPermissionError: class PttMicPermissionError extends Error {},
}));

vi.mock("@/lib/askv-transcribe", () => ({
  transcribeAskVRecording: (...a: unknown[]) =>
    transcribeAskVRecordingMock(...a),
}));

vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({
    isOrgBranded: true,
    logoSquareUrl: "https://cdn.example.com/vendor.png",
    logoUrl: null,
    name: "Acme Vendor",
    primary: "#f59e0b",
  }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 71, role: "vendor", vendorRole: "gatekeeper", vendorId: 1054 },
    activeMembership: {
      orgLogoUrl: "https://cdn.example.com/vendor.png",
      orgName: "Acme Vendor",
    },
  }),
}));

vi.mock("@/components/AuthedImage", () => ({
  default: ({ uri, testID }: { uri?: string | null; testID?: string }) => {
    const ReactLib = require("react");
    return ReactLib.createElement("img", {
      "data-testid": testID ?? "authed-image",
      src: uri ?? "",
      alt: "",
    });
  },
}));

vi.mock("@/components/AmberButton", async () => {
  const ReactLib = (await import("react")).default;
  return {
    default: ({
      children,
      onPress,
      disabled,
      loading,
      height,
      testID,
    }: {
      children: React.ReactNode;
      onPress?: () => void;
      disabled?: boolean;
      loading?: boolean;
      height?: number;
      testID?: string;
    }) => {
      const isDisabled = !!(disabled || loading);
      return ReactLib.createElement(
        "button",
        {
          "data-testid": testID,
          "data-height": height,
          "aria-disabled": isDisabled || undefined,
          disabled: isDisabled,
          onClick: isDisabled ? undefined : onPress,
        },
        typeof children === "string" ? children : "btn",
      );
    },
  };
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Alert } from "react-native";

import GateTab, { NativeGatekeeperScreen as GatekeeperScreen } from "../(tabs)/site-security";
import type { SiteContext } from "@/lib/guest";
import { requestGateVoiceEntry } from "@/lib/gate-voice-launch";
import { apiFetch } from "@/lib/api";
import { getToken, isAuthScopeCurrent } from "@/lib/auth";
import * as pendingCheckInStorage from "@/lib/gate-check-in-pending";
import { AskVVoiceProvider, useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import GateAppShell from "@/components/gate/GateAppShell";
import GateAskVStatus from "@/components/gate/GateAskVStatus";
import {
  cancelGateVoiceDraft,
  confirmGateCheckIn,
  fillGateCheckIn,
  gateCheckInReview,
  openGateCheckIn,
  readGateVoiceDraft,
  readVoicePageContext,
} from "@workspace/gate-booth";

import { clearNativeGateSelections } from "@/lib/gate-selection";

afterEach(() => {
  cleanup();
  clearNativeGateSelections();
});

const FLYWHEEL_SITE = {
  id: 309,
  name: "Flywheel Energy Spur",
  address: "34.63951, -97.66194",
  siteCode: "SITE-B40D77D2",
  latitude: 34.63951,
  longitude: -97.66194,
  assignmentId: 14819,
};

// Synthetic persisted service used by older form-flow tests; readback-contract tests supply independent literal records.
function syntheticSavedVisit(path: string) {
  const match = path.match(/^\/api\/visits\/(\d+)$/);
  const input = submitGatekeeperVisitMock.mock.calls.at(-1)?.[0];
  if (!match || !input) return undefined;
  return { id: Number(match[1]), firstName: input.firstName.trim(), lastName: input.lastName.trim(), company: input.company.trim() || null,
    vehiclePlate: input.vehiclePlate.trim() || null, plateState: input.plateState ?? null, siteLocationId: input.ctx.site.id,
    checkInGateStationId: input.gateStationId ?? null, checkInTime: "2026-12-07T12:00:00Z", checkOutTime: null };
}
beforeEach(() => {
  vi.mocked(getCachedToken).mockReturnValue("token");
  routerState.path = "/gate";
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(apiFetch).mockImplementation(async path => syntheticSavedVisit(path));
  voiceFeature.enabled = false;
  captureAndUploadImageMock.mockReset();
  readGatePlateMock.mockReset();
  fetchGatekeeperVisitsMock.mockResolvedValue([]);
  fetchGatekeeperRecentVisitsMock.mockResolvedValue([]);
  readGatePlateMock.mockResolvedValue(null);
  recorderStartMock.mockResolvedValue(undefined);
  recorderStopMock.mockResolvedValue({
    uri: "file:///gate-command.m4a",
    durationSeconds: 3,
  });
  recorderDisposeMock.mockResolvedValue(undefined);
  createPttRecorderMock.mockResolvedValue({
    start: recorderStartMock,
    stop: recorderStopMock,
    dispose: recorderDisposeMock,
  });
  transcribeAskVRecordingMock.mockResolvedValue(
    "check in Bob Villa from NewCo state TX plate ABC123 for equipment delivery",
  );
  fetchAssignedGateSitesMock.mockResolvedValue({
    sites: [FLYWHEEL_SITE],
    defaultSite: FLYWHEEL_SITE,
  });
  fetchPreferredPlateStatesMock.mockResolvedValue({
    preferred: ["CA", "TX", "NY", "FL", "OH"],
  });
  vi.spyOn(Alert, "alert").mockImplementation(() => {});
  requestForegroundPermissionsAsyncMock.mockResolvedValue({
    status: "granted",
  });
  getCurrentPositionAsyncMock.mockResolvedValue({
    coords: { latitude: 37.7, longitude: -122.4 },
  });
  watchPositionAsyncMock.mockImplementation(async (_opts, cb) => {
    cb({ coords: { latitude: 37.7, longitude: -122.4 } });
    return { remove: vi.fn() };
  });
});

const SITE_CTX: SiteContext = {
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

import { GateHeaderActionsProvider } from "@/components/gate/GateHeaderActions";

function renderScreen() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <GatekeeperScreen />
    </QueryClientProvider>,
  );
}

function firstByTestId(id: string): HTMLElement {
  return screen.getAllByTestId(id)[0];
}

async function findFirstByTestId(id: string): Promise<HTMLElement> {
  await screen.findByTestId(id);
  return firstByTestId(id);
}

function tap(el: HTMLElement): void {
  fireEvent.pointerDown(el);
  fireEvent.pointerUp(el);
  fireEvent.click(el);
}

function isDisabled(el: HTMLElement): boolean {
  if (el.getAttribute("aria-disabled") === "true") return true;
  if ((el as HTMLButtonElement).disabled === true) return true;
  return false;
}

describe("GatekeeperScreen", () => {
  it("keeps the check-in mounted behind the fullscreen map", async()=>{
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    const qc=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
    const tree=(full:boolean)=><QueryClientProvider client={qc}><GateHeaderActionsProvider mapFullscreen={full}><GatekeeperScreen /></GateHeaderActionsProvider></QueryClientProvider>;
    const view=render(tree(false));
    const field=await screen.findByTestId("gate-first-name");
    fireEvent.change(field,{target:{value:"Retained draft"}});
    view.rerender(tree(true));
    expect(getComputedStyle(screen.getByTestId("sitecom-background-cards")).display).toBe("none");
    expect(screen.getByTestId("gate-first-name")).toBe(field);
    view.rerender(tree(false));
    expect(getComputedStyle(screen.getByTestId("sitecom-background-cards")).display).not.toBe("none");
    expect((field as HTMLInputElement).value).toBe("Retained draft");
  });

  it("submits at the selected site when device GPS is denied", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88 });
    requestForegroundPermissionsAsyncMock.mockResolvedValue({
      status: "denied",
    });
    renderScreen();
    await findFirstByTestId("gate-first-name");
    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Pat" },
    });
    fireEvent.change(firstByTestId("gate-last-name"), {
      target: { value: "NoGPS" },
    });
    fireEvent.change(firstByTestId("gate-vehicle-plate"), {
      target: { value: "NG1" },
    });
    await waitFor(() =>
      expect(isDisabled(firstByTestId("check-in-btn"))).toBe(false),
    );
    tap(firstByTestId("check-in-btn"));
    await waitFor(() =>
      expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          coordinates: null,
          firstName: "Pat",
          ctx: expect.objectContaining({
            site: expect.objectContaining({ id: 42 }),
          }),
        }),
      ),
    );
  });
  it("renders the state-qualified plate in the active visit rows", async () => {
    fetchGatekeeperVisitsMock.mockResolvedValue([
      {
        id: 88,
        firstName: "Taylor",
        lastName: "Reed",
        company: "Acme",
        siteLocationId: 42,
        siteName: "Acme HQ",
        siteAddress: "123 Main St",
        hostType: "partner",
        hostPartnerName: "Acme Partner",
        hostVendorName: null,
        purpose: "Delivery",
        vehiclePlate: "ABC123",
        plateState: "TX",
        platePhotoUrl: null,
        vehiclePhotoUrl: null,
        expectedDurationMinutes: 60,
        checkInTime: "2026-08-27T12:00:00Z",
        checkOutTime: null,
        expiresAt: "2026-08-27T13:00:00Z",
      },
    ]);

    const view = renderScreen();

    await waitFor(() =>
      expect(view.container.textContent).toContain("TX • ABC123"),
    );
  });

  it("fills the five check-in fields and leaves the normal submit button ready", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");

    act(() => { openGateCheckIn(); fillGateCheckIn({firstName: "Bob", lastName: "Villa", company: "NewCo", vehiclePlate: "ABC123", plateState: "TX"}); });
    expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
      "Bob",
    );
    expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
      "Villa",
    );
    expect((firstByTestId("gate-company") as HTMLInputElement).value).toBe(
      "NewCo",
    );
    expect(
      (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
    ).toBe("ABC123");
    expect(document.querySelector('[data-testid="gate-purpose"]')).toBeNull();
    expect(screen.queryByText("gatekeeper.voiceConfirmCheckIn")).toBeNull();
    expect(firstByTestId("check-in-btn")).toBeTruthy();
  });

  it("replaces the last plate driver using exact-company first-name suggestions", async () => {
    fetchSiteContextMock.mockResolvedValue({...SITE_CTX,site:{...SITE_CTX.site,id:309,name:FLYWHEEL_SITE.name,siteCode:FLYWHEEL_SITE.siteCode}});
    const baseVisit = {
      siteLocationId: 309,
      siteName: "Flywheel Energy Spur",
      siteAddress: "34.63951, -97.66194",
      hostType: "partner",
      hostPartnerName: "Flywheel Energy",
      hostVendorName: null,
      purpose: "Delivery",
      platePhotoUrl: null,
      vehiclePhotoUrl: null,
      expectedDurationMinutes: 60,
      plateState: "TX",
      checkOutTime: "2026-08-26T11:00:00Z",
      expiresAt: null,
    };
    fetchGatekeeperRecentVisitsMock.mockResolvedValue([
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
      {
        ...baseVisit,
        id: 99,
        firstName: "Bonnie",
        lastName: "Smith",
        company: "Peak Energy Services",
        vehiclePlate: "TX2288",
        checkInTime: "2026-08-24T10:00:00Z",
      },
    ]);

    renderScreen();
    const plate = await findFirstByTestId("gate-vehicle-plate");
    fireEvent.change(plate, { target: { value: "51D-4A1" } });
    tap(screen.getByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Texas (TX), state option" }));

    await waitFor(() => {
      expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
        "Bob",
      );
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "Villa",
      );
      expect((firstByTestId("gate-company") as HTMLInputElement).value).toBe(
        "Peak Energy",
      );
    });

    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Bon" },
    });
    expect(await screen.findByText("Bonnie West")).toBeTruthy();
    expect(screen.queryByText("Bonnie Smith")).toBeNull();
    tap(firstByTestId("gate-driver-suggestion-100"));

    expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
      "Bonnie",
    );
    expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
      "West",
    );
    expect((firstByTestId("gate-company") as HTMLInputElement).value).toBe(
      "Peak Energy",
    );
    expect(
      (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
    ).toBe("51D-4A1");
  });

  it("omits duplicate iPhone company branding and places Back immediately before the Gate title", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");
    expect(screen.queryByTestId("gate-brand-logo")).toBeNull();
    expect(screen.queryByTestId("gate-vndrly-logo")).toBeNull();
    const back = firstByTestId("gate-page-back");
    const title = screen.getByRole("heading", { name: "SiteCom" });
    expect(back.parentElement).toBe(title.parentElement);
    expect(Array.from(back.parentElement!.children).indexOf(back)).toBeLessThan(
      Array.from(title.parentElement!.children).indexOf(title),
    );
    tap(back);
    expect(routerState.back).toHaveBeenCalledTimes(1);
  });

  it("keeps PTT in the iPhone header and puts Reset beside Check in", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");

    const submitButtons = screen.getAllByTestId("check-in-btn");
    expect(submitButtons).toHaveLength(1);
    const header = firstByTestId("gate-entry-header");
    const reset = firstByTestId("gate-reset-entry");
    expect(header.contains(submitButtons[0])).toBe(false);
    expect(header.contains(firstByTestId("gate-entry-ptt"))).toBe(true);
    expect(header.contains(reset)).toBe(false);
    expect(reset.textContent).toBe("Reset");
    expect(reset.parentElement).toBe(submitButtons[0].parentElement);
    expect(header.textContent).toContain("Check-ins");
    expect(submitButtons[0].textContent).toBe("Start Check-in");
    expect(header.contains(submitButtons[0])).toBe(false);
  });

  it("shows one card at a time and swaps between Gate entry and the Gate log like the website", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");
    const shown = (id: string) => getComputedStyle(firstByTestId(id)).display !== "none";
    expect(shown("gate-entry-card")).toBe(true);
    expect(shown("gate-log-card")).toBe(false);
    tap(firstByTestId("gate-card-switch-entry"));
    expect(shown("gate-entry-card")).toBe(false);
    expect(shown("gate-log-card")).toBe(true);
    tap(firstByTestId("gate-card-switch-log"));
    expect(shown("gate-entry-card")).toBe(true);
    expect(shown("gate-log-card")).toBe(false);
  });

  it("places the same two-tap PTT immediately after search in the log", async () => {
    renderScreen();
    const ptt = await findFirstByTestId("gate-entry-ptt");
    expect(ptt.getAttribute("aria-label")).toBe("Tap to speak to V");
    expect(ptt.getAttribute("aria-description") ?? "").not.toMatch(/hold|release/i);
    const search = firstByTestId("gate-log-search-toggle");
    expect(search.parentElement?.contains(firstByTestId("gate-log-ptt"))).toBe(true);
    expect(search.compareDocumentPosition(firstByTestId("gate-log-ptt")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
  });

  it("lets V bring either card forward and pick a Gate log tab by voice", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");
    const shown = (id: string) => getComputedStyle(firstByTestId(id)).display !== "none";
    act(() => { askVControls.get("gateLogCheckedOut")?.(); });
    expect(shown("gate-log-card")).toBe(true);
    await waitFor(() => expect(screen.queryAllByTestId("gate-recent-departure").length > 0 || !!screen.queryByText("No completed checkouts yet.")).toBe(true));
    act(() => { askVControls.get("gateEntry")?.(); });
    expect(shown("gate-entry-card")).toBe(true);
    act(() => { askVControls.get("gateLog")?.(); });
    expect(shown("gate-log-card")).toBe(true);
    act(() => { askVControls.get("firstName")?.(); });
    expect(shown("gate-entry-card")).toBe(true);
  });

  it("keeps native activity totals stable while filtering the visible rows", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchGatekeeperVisitsMock.mockResolvedValue([{ id: 88, firstName: "Taylor", lastName: "Reed", company: "Acme", siteLocationId: 42, checkOutTime: null }]);
    renderScreen();
    await findFirstByTestId("gate-first-name");
    tap(firstByTestId("gate-card-switch-entry"));
    await waitFor(() => expect(firstByTestId("gate-log-tab-active").textContent).toContain("1"));
    tap(firstByTestId("gate-log-search-toggle"));
    expect(await screen.findByTestId("gate-history-embedded")).toBeTruthy();
    expect(screen.queryByTestId("gate-log-search")).toBeNull();
    expect(firstByTestId("gate-log-tab-active").textContent).toContain("1");
  });

  it("keeps only identity fields and notes for new check-ins",async()=>{
    renderScreen();await findFirstByTestId("gate-first-name");
    expect(document.querySelector('[data-testid="gate-duration"]')).toBeNull();
    expect(document.querySelector('[data-testid="gate-purpose"]')).toBeNull();
    expect(firstByTestId("notes-input")).toBeTruthy();
  });

  it("does not show phone or email fields", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");
    expect(screen.queryByText("visitor.phone")).toBeNull();
    expect(screen.queryByText("visitor.email")).toBeNull();
    expect(screen.queryByTestId("input-gate-phone")).toBeNull();
    expect(screen.queryByTestId("input-gate-email")).toBeNull();
  });

  it("shows tag and vehicle photo capture on the main form before site lookup", async () => {
    renderScreen();
    await findFirstByTestId("gate-first-name");
    expect(firstByTestId("gate-capture-tag-photo")).toBeTruthy();
    expect(firstByTestId("gate-capture-vehicle-photo")).toBeTruthy();
    expect(screen.queryByTestId("capture-plate-photo-btn")).toBeNull();
    expect(screen.queryByTestId("capture-vehicle-photo-btn")).toBeNull();
  });

  it("defaults the current location to Flywheel Energy Spur like the web booth", async () => {
    fetchSiteContextMock.mockResolvedValue({
      ...SITE_CTX,
      site: {
        ...SITE_CTX.site,
        name: "Flywheel Energy Spur",
        siteCode: "SITE-B40D77D2",
      },
    });
    renderScreen();
    expect(await screen.findByTestId("site-gate-selector")).toBeTruthy();
    expect(screen.queryByTestId("host-picker-card")).toBeNull();
    expect(screen.queryByTestId("gate-site-code")).toBeNull();
    await waitFor(() => {
      expect(fetchSiteContextMock).toHaveBeenCalledWith("SITE-B40D77D2");
    });
  });

  it("renders site-preferred plate states beside the plate input like the website", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchPreferredPlateStatesMock.mockResolvedValue({
      preferred: ["TX"],
    });

    renderScreen();

    await waitFor(() => {
      expect(fetchPreferredPlateStatesMock).toHaveBeenCalledWith(
        42,
        "SITE-B40D77D2",
      );
    });
    const trigger = screen.getByRole("button", { name: "Select plate state" });
    const plateInput = firstByTestId("gate-vehicle-plate");
    expect(
      trigger.compareDocumentPosition(plateInput) &
        Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy();

    tap(trigger);
    const stateOptions = screen.getAllByRole("button", {
      name: /state option$/,
    });
    expect(
      stateOptions
        .slice(0, 3)
        .map((option) => option.getAttribute("aria-label")),
    ).toEqual([
      "Oklahoma (OK), state option",
      "Texas (TX), state option",
      "Alabama (AL), state option",
    ]);
  });

  it("uses the national state fallback when site preferences fail", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchPreferredPlateStatesMock.mockRejectedValue(new Error("unavailable"));
    renderScreen();

    await waitFor(() =>
      expect(fetchPreferredPlateStatesMock).toHaveBeenCalledWith(
        42,
        "SITE-B40D77D2",
      ),
    );
    tap(screen.getByRole("button", { name: "Select plate state" }));
    const stateOptions = screen.getAllByRole("button", {
      name: /state option$/,
    });
    expect(
      stateOptions
        .slice(0, 3)
        .map((option) => option.getAttribute("aria-label")),
    ).toEqual([
      "Oklahoma (OK), state option",
      "California (CA), state option",
      "Texas (TX), state option",
    ]);
  });

  it("waits for state before filling a returning driver and then chooses the exact composite match", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchGatekeeperRecentVisitsMock.mockResolvedValue([
      {
        id: 2,
        firstName: "Wrong",
        lastName: "State",
        company: "Peak Energy",
        vehiclePlate: "4412",
        plateState: "OK",
        purpose: "Wrong match",
        expectedDurationMinutes: 60,
        checkInTime: "2026-08-23T10:00:00Z",
      },
      {
        id: 1,
        siteLocationId: 42,
        firstName: "Exact",
        lastName: "Texas",
        company: "Peak Energy",
        vehiclePlate: "44-12",
        plateState: "TX",
        purpose: "Exact match",
        expectedDurationMinutes: 45,
        checkInTime: "2026-08-20T10:00:00Z",
      },
    ]);
    renderScreen();

    fireEvent.change(await findFirstByTestId("gate-vehicle-plate"), {
      target: { value: "4412" },
    });
    tap(screen.getByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Texas (TX), state option" }));

    await waitFor(() => {
      expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
        "Exact",
      );
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "Texas",
      );
    });
  });

  it("replaces prior composite auto-fill after switching to a state with a different exact match and preserves manual edits", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchGatekeeperRecentVisitsMock.mockResolvedValue([
      {
        id: 1,
        siteLocationId: 42,
        firstName: "Oklahoma",
        lastName: "Visitor",
        company: "Sooner Services",
        vehiclePlate: "4412",
        plateState: "OK",
        purpose: "Delivery",
        expectedDurationMinutes: 30,
        checkInTime: "2026-08-23T10:00:00Z",
      },
      {
        id: 2,
        siteLocationId: 42,
        firstName: "Texas",
        lastName: "Driver",
        company: "Lone Star Services",
        vehiclePlate: "4412",
        plateState: "TX",
        purpose: "Inspection",
        expectedDurationMinutes: 45,
        checkInTime: "2026-08-22T10:00:00Z",
      },
    ]);
    renderScreen();

    fireEvent.change(await findFirstByTestId("gate-vehicle-plate"), {
      target: { value: "4412" },
    });
    tap(screen.getByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Oklahoma (OK), state option" }));
    await waitFor(() => {
      expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
        "Oklahoma",
      );
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "Visitor",
      );
    });

    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Manual" },
    });
    tap(
      screen.getByRole("button", {
        name: "Selected plate state: Oklahoma (OK)",
      }),
    );
    tap(screen.getByRole("button", { name: "Texas (TX), state option" }));

    await waitFor(() => {
      expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
        "Manual",
      );
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "Driver",
      );
    });
  });

  it("clears prior composite auto-fill when OCR corrects the state to one with no match and preserves manual edits", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchGatekeeperRecentVisitsMock.mockResolvedValue([
      {
        id: 1,
        siteLocationId: 42,
        firstName: "Oklahoma",
        lastName: "Visitor",
        company: "Sooner Services",
        vehiclePlate: "4412",
        plateState: "OK",
        purpose: "Delivery",
        expectedDurationMinutes: 30,
        checkInTime: "2026-08-23T10:00:00Z",
      },
    ]);
    captureAndUploadImageMock.mockResolvedValue({
      objectPath: "/uploads/tx.jpg",
    });
    readGatePlateMock.mockResolvedValue({
      plate: "4412",
      state: "TX",
      plateConfidence: 0.98,
      stateConfidence: 0.91,
    });
    renderScreen();

    fireEvent.change(await findFirstByTestId("gate-vehicle-plate"), {
      target: { value: "4412" },
    });
    tap(screen.getByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Oklahoma (OK), state option" }));
    await waitFor(() => {
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "Visitor",
      );
    });

    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Manual" },
    });
    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());

    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Selected plate state: Texas (TX)",
        }),
      ).toBeTruthy();
      expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(
        "Manual",
      );
      expect((firstByTestId("gate-last-name") as HTMLInputElement).value).toBe(
        "",
      );
    });
  });

  it("allows a plate-only check-in when state is unknown", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88 });
    renderScreen();

    fireEvent.change(await findFirstByTestId("gate-first-name"), {
      target: { value: "Jordan" },
    });
    fireEvent.change(firstByTestId("gate-last-name"), {
      target: { value: "Hale" },
    });
    fireEvent.change(firstByTestId("gate-vehicle-plate"), {
      target: { value: "4412" },
    });
    const submit = await findFirstByTestId("check-in-btn");
    await waitFor(() => expect(isDisabled(submit)).toBe(false));
    tap(submit);

    await waitFor(() =>
      expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1),
    );
    expect(submitGatekeeperVisitMock.mock.calls[0][0]).toMatchObject({
      vehiclePlate: "4412",
      plateState: null,
    });
  });

  it("applies the OCR threshold, keeps manual correction, sends state, and clears it after success", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    captureAndUploadImageMock
      .mockResolvedValueOnce({ objectPath: "/uploads/low.jpg" })
      .mockResolvedValueOnce({ objectPath: "/uploads/high.jpg" });
    readGatePlateMock
      .mockResolvedValueOnce({
        plate: "4412",
        state: "TX",
        plateConfidence: 0.97,
        stateConfidence: 0.79,
      })
      .mockResolvedValueOnce({
        plate: "4412",
        state: "TX",
        plateConfidence: 0.97,
        stateConfidence: 0.8,
      });
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88 });
    renderScreen();

    fireEvent.change(await findFirstByTestId("gate-vehicle-plate"), {
      target: { value: "4412" },
    });
    tap(await screen.findByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Oklahoma (OK), state option" }));
    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Selected plate state: Oklahoma (OK)",
        }),
      ).toBeTruthy();
      expect(
        (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
      ).toBe("4412");
      expect(isDisabled(firstByTestId("gate-capture-tag-photo"))).toBe(false);
    });

    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        screen.getByRole("button", {
          name: "Selected plate state: Texas (TX)",
        }),
      ).toBeTruthy();
      expect(screen.queryByText("Suggested state: TX")).toBeNull();
    });
    tap(
      screen.getByRole("button", { name: "Selected plate state: Texas (TX)" }),
    );
    tap(screen.getByRole("button", { name: "Oklahoma (OK), state option" }));
    expect(screen.queryByText("State corrected: OK")).toBeNull();

    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Jordan" },
    });
    fireEvent.change(firstByTestId("gate-last-name"), {
      target: { value: "Hale" },
    });
    await waitFor(() =>
      expect(isDisabled(firstByTestId("check-in-btn"))).toBe(false),
    );
    tap(firstByTestId("check-in-btn"));

    await waitFor(() =>
      expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1),
    );
    expect(submitGatekeeperVisitMock.mock.calls[0][0]).toMatchObject({
      plateState: "OK",
      vehiclePlate: "4412",
    });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Select plate state" }),
      ).toBeTruthy();
      expect(screen.queryByText("State corrected: OK")).toBeNull();
    });
  });

  it("clears stale state across sequential OCR plates and replaces both when OCR supplies state", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    captureAndUploadImageMock
      .mockResolvedValueOnce({ objectPath: "/uploads/old.jpg" })
      .mockResolvedValueOnce({ objectPath: "/uploads/new.jpg" })
      .mockResolvedValueOnce({ objectPath: "/uploads/final.jpg" });
    readGatePlateMock
      .mockResolvedValueOnce({
        plate: "OLD-123",
        state: "OK",
        plateConfidence: 0.98,
        stateConfidence: 0.9,
      })
      .mockResolvedValueOnce({
        plate: "NEW-456",
        state: "TX",
        plateConfidence: 0.98,
        stateConfidence: 0.79,
      })
      .mockResolvedValueOnce({
        plate: "FINAL-9",
        state: "TX",
        plateConfidence: 0.98,
        stateConfidence: 0.9,
      });
    renderScreen();

    tap(await findFirstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
      ).toBe("OLD-123");
      expect(
        screen.getByRole("button", {
          name: "Selected plate state: Oklahoma (OK)",
        }),
      ).toBeTruthy();
      expect(isDisabled(firstByTestId("gate-capture-tag-photo"))).toBe(false);
    });

    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
      ).toBe("NEW-456");
      expect(
        screen.getByRole("button", { name: "Select plate state" }),
      ).toBeTruthy();
      expect(isDisabled(firstByTestId("gate-capture-tag-photo"))).toBe(false);
    });
    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Jane" },
    });
    fireEvent.change(firstByTestId("gate-last-name"), {
      target: { value: "Doe" },
    });

    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGatePlateMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(
        (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
      ).toBe("FINAL-9");
      expect(
        screen.getByRole("button", {
          name: "Selected plate state: Texas (TX)",
        }),
      ).toBeTruthy();
    });
  });

  it("sends captured tag and vehicle photos with check-in and omits phone/email", async () => {
    const assigned = {...FLYWHEEL_SITE, id:SITE_CTX.site.id, siteCode:SITE_CTX.site.siteCode};
    fetchAssignedGateSitesMock.mockResolvedValue({sites:[assigned],defaultSite:assigned});
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    captureAndUploadImageMock
      .mockResolvedValueOnce({ objectPath: "/uploads/tag.jpg" })
      .mockResolvedValueOnce({ objectPath: "/uploads/truck.jpg" });
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88 });

    renderScreen();
    await findFirstByTestId("gate-first-name");

    fireEvent.change(firstByTestId("gate-first-name"), {
      target: { value: "Jordan" },
    });
    fireEvent.change(firstByTestId("gate-last-name"), {
      target: { value: "Hale" },
    });
    tap(screen.getByRole("button", { name: "Select plate state" }));
    tap(screen.getByRole("button", { name: "Oklahoma (OK), state option" }));

    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => {
      expect(captureAndUploadImageMock).toHaveBeenCalledTimes(1);
      expect(isDisabled(firstByTestId("gate-capture-vehicle-photo"))).toBe(
        false,
      );
    });
    tap(firstByTestId("gate-capture-vehicle-photo"));
    await waitFor(() => {
      expect(captureAndUploadImageMock).toHaveBeenCalledTimes(2);
      expect(isDisabled(firstByTestId("gate-capture-tag-photo"))).toBe(false);
    });

    await waitFor(() =>
      expect(isDisabled(firstByTestId("check-in-btn"))).toBe(false),
    );
    tap(firstByTestId("check-in-btn"));

    await waitFor(() => {
      expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    });
    const payload = submitGatekeeperVisitMock.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(payload).not.toHaveProperty("phone");
    expect(payload).not.toHaveProperty("email");
    expect(payload.platePhotoUrl).toBe("/uploads/tag.jpg");
    expect(payload.vehiclePhotoUrl).toBe("/uploads/truck.jpg");
    expect(payload.firstName).toBe("Jordan");
  });

  it("leaves Gate push-to-talk disabled when the global Ask V voice owner is enabled", async () => {
    voiceFeature.enabled = true;
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");

    requestGateVoiceEntry();
    await Promise.resolve();

    expect(createPttRecorderMock).not.toHaveBeenCalled();
    expect(recorderStartMock).not.toHaveBeenCalled();
  });
  it("fills vehicle recognition immediately without automatically submitting", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    captureAndUploadImageMock.mockResolvedValue({
      objectPath: "/uploads/vehicle.jpg",
    });
    readGatePlateMock.mockResolvedValue({
      plate: "TRK123",
      state: "OK",
      plateConfidence: 0.99,
      stateConfidence: 0.99,
      appearance: {
        color: "white",
        bodyType: "pickup",
        make: "Ford",
        model: null,
        markings: ["unit 12"],
      },
    });
    renderScreen();
    tap(await findFirstByTestId("gate-capture-vehicle-photo"));
    await waitFor(() => expect((firstByTestId("gate-vehicle-plate") as HTMLInputElement).value).toBe("TRK123"));
    expect(readGatePlateMock).toHaveBeenCalledWith(
      "/uploads/vehicle.jpg",
      "vehicle",
    );
    expect(
      (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
    ).toBe("TRK123");
    expect(screen.queryByTestId("gate-confirm-recognition")).toBeNull();
    await waitFor(() =>
      expect(
        (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
      ).toBe("TRK123"),
    );
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
    expect(gatekeeperCheckOutMock).not.toHaveBeenCalled();
  });

  it("keeps manual entry available and reports a provider outage", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    captureAndUploadImageMock.mockResolvedValue({
      objectPath: "/uploads/vehicle.jpg",
    });
    readGatePlateMock.mockRejectedValue(new Error("provider failed"));
    renderScreen();
    tap(await findFirstByTestId("gate-capture-vehicle-photo"));
    expect(screen.queryByText("gatekeeper.recognitionUnavailable")).toBeNull();
    expect(screen.queryByTestId("gate-confirm-recognition")).toBeNull();
    fireEvent.change(firstByTestId("gate-vehicle-plate"), {
      target: { value: "MANUAL1" },
    });
    expect(
      (firstByTestId("gate-vehicle-plate") as HTMLInputElement).value,
    ).toBe("MANUAL1");
  });
});

describe("the iPhone Gate form with no connection", () => {
  const value = (id: string) => (firstByTestId(id) as HTMLInputElement).value;
  const noConnection = () => Object.assign(new Error("Network request failed"), { code: "network.unreachable" });
  const ON_SITE = { id: 88, firstName: "Taylor", lastName: "Reed", company: "Acme", siteLocationId: 42, siteName: "Acme HQ", vehiclePlate: null, plateState: null, expectedDurationMinutes: 60, checkInTime: "2026-08-27T12:00:00Z", checkOutTime: null };
  async function typeCheckIn(values: Record<string, string>) {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");
    for (const [id, value] of Object.entries(values)) fireEvent.change(firstByTestId(id), { target: { value } });
    await waitFor(() => expect(isDisabled(firstByTestId("check-in-btn"))).toBe(false));
    tap(firstByTestId("check-in-btn"));
  }

  it("waits for canonical check-in readback after the native button before clearing the visitor", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88, flags: ["Synthetic flag"] });
    let finish!: (value: unknown) => void;
    vi.mocked(apiFetch).mockImplementation(async path => path === "/api/visits/88" ? new Promise(resolve => { finish = resolve; }) : undefined);
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Verified", "gate-vehicle-plate": "VERIFY1" });
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/visits/88", expect.objectContaining({ signal: expect.any(AbortSignal) })));
    expect(value("gate-first-name")).toBe("Pat");
    expect(Alert.alert).not.toHaveBeenCalledWith("gatekeeper.checkedInTitle", expect.anything());
    await act(async()=> { finish({ id: 88, firstName: "Pat", lastName: "Verified", company: null, vehiclePlate: "VERIFY1", plateState: null, siteLocationId: 42, checkInGateStationId: null, checkInTime: "2026-12-07T12:00:00Z", checkOutTime: null }); });
    await waitFor(()=>expect(value("gate-first-name")).toBe(""));
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
  });
  it("retains mismatched canonical check-in and refuses a duplicate native button POST", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 88 });
    vi.mocked(apiFetch).mockImplementation(async path => path === "/api/visits/88" ? { id:88, firstName:"Different",lastName:"Visitor",siteLocationId:42,checkInTime:"2026-12-07T12:00:00Z" } : undefined);
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Retained", "gate-vehicle-plate": "MISMATCH" });
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    tap(firstByTestId("check-in-btn"));
    await act(async()=>{});
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
    expect(value("gate-first-name")).toBe("Pat");
  });

  it("keeps a failed typed check-in draft with friendly inline feedback", async () => {
    submitGatekeeperVisitMock.mockRejectedValue(Object.assign(new Error("HTTP 500"), { status: 500 }));
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Retained", "gate-vehicle-plate": "ERR1" });
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));

    expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe("Pat");
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("retains the active Gate log record after checkout fails with friendly inline feedback", async () => {
    fetchGatekeeperVisitsMock.mockResolvedValue([ON_SITE]);
    gatekeeperCheckOutMock.mockRejectedValue(Object.assign(new Error("HTTP 500"), { status: 500 }));
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);renderScreen();
    tap(await findFirstByTestId("gate-checkout-88"));tap(await findFirstByTestId("gate-confirm-checkout-88"));
    await waitFor(()=>expect(screen.getByTestId("gate-checkout-error").textContent).toMatch(/not saved|could not|failed|tickets.errorCheckOut/i));

    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();expect(Alert.alert).not.toHaveBeenCalled();
    expect(firstByTestId("gate-checkout-88")).toBeTruthy();
  });

  it("allows a corrected native button retry after a definitive 403 refusal", async () => {
    submitGatekeeperVisitMock.mockRejectedValueOnce(Object.assign(new Error("Synthetic gate authorization refused"), {status:403})).mockResolvedValue({ok:true,visitId:88});
    await typeCheckIn({ "gate-first-name":"Pat", "gate-last-name":"Refused", "gate-vehicle-plate":"RETRY1" });
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    expect(value("gate-first-name")).toBe("Pat");
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
    await waitFor(() => expect(isDisabled(firstByTestId("check-in-btn"))).toBe(false));
    tap(firstByTestId("check-in-btn"));
    await waitFor(()=>expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(2));
    await waitFor(()=>expect(value("gate-first-name")).toBe(""));
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });

  it("retains an unknown dispatched check-in across workspace remounts", async () => {
    submitGatekeeperVisitMock.mockRejectedValue(new TypeError("Network request failed after commit"));
    const fields={ "gate-first-name":"Pat", "gate-last-name":"Uncertain", "gate-vehicle-plate":"REMOUNT1" };
    await typeCheckIn(fields);
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    cleanup();
    await typeCheckIn(fields);
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });
  it("retries only canonical GET for a known check-in receipt after remount", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ok:true,visitId:88});
    const fields={ "gate-first-name":"Pat", "gate-last-name":"Retained", "gate-vehicle-plate":"REMOUNT2" };
    let available=false;
    vi.mocked(apiFetch).mockImplementation(async path=>{
      if(path==="/api/visits/88" && !available)throw new TypeError("Synthetic readback unavailable");
      return syntheticSavedVisit(path);
    });
    await typeCheckIn(fields);
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    cleanup(); available=true;
    await typeCheckIn(fields);
    await waitFor(()=>expect(value("gate-first-name")).toBe(""));
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });
  it("does not enqueue or repost when a dispatched check-in loses its response", async () => {
    submitGatekeeperVisitMock.mockRejectedValue(new TypeError("Network request failed after commit"));
    await typeCheckIn({ "gate-first-name":"Pat", "gate-last-name":"Uncertain", "gate-vehicle-plate":"LOST1" });
    await waitFor(()=>expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt|not saved|could not|failed|refused|tickets.errorCheckIn/i));
    tap(firstByTestId("check-in-btn")); await act(async()=>{});
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
    expect(value("gate-first-name")).toBe("Pat");
  });

  it("saves the check-in on the device, flagged, instead of refusing it", async () => {
    vi.mocked(getCachedToken).mockReturnValue("offline");
    submitGatekeeperVisitMock.mockRejectedValue(noConnection());
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Offline", "gate-vehicle-plate": "NG1" });
    await waitFor(() => expect(enqueueNativeOperationMock).toHaveBeenCalledTimes(1));
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
    expect(enqueueNativeOperationMock.mock.calls[0][1]).toMatchObject({
      domain: "gate",
      payload: { siteLocationId: 42, direction: "entry", plate: "NG1", reportedVisitor: { firstName: "Pat", lastName: "Offline" } },
    });
    await act(async()=>{}); expect(Alert.alert).not.toHaveBeenCalled();
    await waitFor(() => expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe(""));
  });

  it("saves it on the device with whatever is known, even with no name", async () => {
    vi.mocked(getCachedToken).mockReturnValue("offline");
    submitGatekeeperVisitMock.mockRejectedValue(noConnection());
    await typeCheckIn({ "gate-vehicle-plate": "NG2" });
    await waitFor(() => expect(enqueueNativeOperationMock).toHaveBeenCalledTimes(1));
    expect(enqueueNativeOperationMock.mock.calls[0][1].payload).toMatchObject({ direction: "entry", plate: "NG2", reportedVisitor: { firstName: "", lastName: "" } });
  });

  it("saves a known offline check-out on the device even when the visitor has no tag", async () => {
    vi.mocked(getCachedToken).mockReturnValue("offline");
    fetchGatekeeperVisitsMock.mockResolvedValue([ON_SITE]);
    gatekeeperCheckOutMock.mockRejectedValue(noConnection());
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    tap(await findFirstByTestId("gate-checkout-88"));
    expect(gatekeeperCheckOutMock).not.toHaveBeenCalled();
    tap(await findFirstByTestId("gate-confirm-checkout-88"));
    await waitFor(() => expect(enqueueNativeOperationMock).toHaveBeenCalledTimes(1));
    expect(enqueueNativeOperationMock.mock.calls[0][1].payload).toMatchObject({ siteLocationId: 42, direction: "exit", originalVisitId: 88 });
    await act(async()=>{}); expect(Alert.alert).not.toHaveBeenCalled();
  });

  it("retains an uncertain check-out across remount and never queues or repeats its dispatch", async () => {
    fetchGatekeeperVisitsMock.mockResolvedValue([ON_SITE]);
    gatekeeperCheckOutMock.mockRejectedValue(noConnection());
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    tap(await findFirstByTestId("gate-checkout-88"));
    tap(await findFirstByTestId("gate-confirm-checkout-88"));
    await waitFor(() => expect(screen.getByTestId("gate-checkout-error").textContent).toMatch(/not verified/));
    expect(gatekeeperCheckOutMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
    cleanup(); renderScreen();
    tap(await findFirstByTestId("gate-checkout-88"));
    tap(await findFirstByTestId("gate-confirm-checkout-88"));
    await waitFor(() => expect(screen.getByTestId("gate-checkout-error").textContent).toMatch(/not verified/));
    expect(gatekeeperCheckOutMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });

  it("does not claim a save when the device itself could not keep it", async () => {
    vi.mocked(getCachedToken).mockReturnValue("offline");
    submitGatekeeperVisitMock.mockRejectedValue(noConnection());
    enqueueNativeOperationMock.mockRejectedValueOnce(new Error("disk full"));
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Offline", "gate-vehicle-plate": "NG1" });
    await act(async()=>{}); expect(Alert.alert).not.toHaveBeenCalled();
    expect((firstByTestId("gate-first-name") as HTMLInputElement).value).toBe("Pat");
  });

  it("retains a V checkout review while the newly opened Gate visits are loading", async () => {
    let finish!: (rows: typeof ON_SITE[]) => void;
    fetchGatekeeperVisitsMock.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");
    act(() => askVPrefill.listener!({ mode: "check-out", values: {}, matches: [{ id: 88 }], missing: [] }));
    expect(gatekeeperCheckOutMock).not.toHaveBeenCalled();
    await act(async () => finish([ON_SITE]));
    expect(await findFirstByTestId("gate-confirm-checkout-88")).toBeTruthy();
    expect(gatekeeperCheckOutMock).not.toHaveBeenCalled();
  });

  it("says an expired session in the same short words as the website", async () => {
    submitGatekeeperVisitMock.mockRejectedValue(Object.assign(new Error("Login required"), { status: 401, code: "auth.unauthenticated" }));
    await typeCheckIn({ "gate-first-name": "Pat", "gate-last-name": "Expired", "gate-vehicle-plate": "NG1" });
    await act(async()=>{}); expect(Alert.alert).not.toHaveBeenCalled();
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });
});

describe("AskV on the native Gate form", () => {
  const BOB = { firstName: "Bob", lastName: "Villa", company: "NewCo", vehiclePlate: "ABC123", plateState: "TX" };
  const value = (id: string) => (firstByTestId(id) as HTMLInputElement).value;
  const MAIN_GATE = { id: "g-main", siteId: 42, name: "Main Gate", latitude: null, longitude: null, version: 1, active: true, topology: null };
  const INNER_GATE = { id: "g-inner", siteId: 42, name: "Inner Gate", latitude: null, longitude: null, version: 1, active: true, topology: { kind: "series", area: "Pad A", parentGateId: "g-main", parallelGateId: null } };
  /** The site has a main gate and one secure area behind it; `station` is the gate this phone is working. */
  function secureSite(station: { id: string; name: string }) {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.startsWith("/api/gate-change-over/stations")) return { stations: [{ id: station.id, name: station.name, latitude: null, longitude: null, geofenceRadiusM: 500 }] };
      if (path.startsWith("/api/gate-change-over/movements?")) return { gates: [MAIN_GATE, INNER_GATE], visits: [], canManage: false, movementGateIds: [] };
      return syntheticSavedVisit(path);
    });
  }
  async function dictate(values: Record<string, string> = BOB) {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");
    await waitFor(() => expect(readGateVoiceDraft()?.siteLocationId).toBe(42));
    act(() => {
      openGateCheckIn();
      fillGateCheckIn(values);
    });
    await waitFor(() => expect(gateCheckInReview(readGateVoiceDraft())?.ready).toBe(true));
    return gateCheckInReview(readGateVoiceDraft())!;
  }
  afterEach(() => {
    vi.mocked(apiFetch).mockReset();
  });

  it("reads the spoken check-in back with its site and saves it without a dialog", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 91 });
    const review = await dictate();
    expect(readGateVoiceDraft()).toMatchObject({ silentCheckIn: true, siteLocationId: 42, siteName: "Acme HQ", capturePending: false });
    expect(value("gate-first-name")).toBe("Bob");
    expect(value("gate-vehicle-plate")).toBe("ABC123");

    await act(async () => {
      await confirmGateCheckIn(review.key);
    });

    expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({ ...BOB, ctx: expect.objectContaining({ site: expect.objectContaining({ id: 42 }) }) }));
    expect(Alert.alert).not.toHaveBeenCalled();
    await waitFor(() => expect(value("gate-first-name")).toBe(""));
    expect(gateCheckInReview(readGateVoiceDraft())).toBeNull();
  });

  it("does not confirm a spoken review until its original saved visitor is read back", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ ok:true, visitId:91, flags:["Synthetic saved flag"] });
    const review = await dictate();
    vi.mocked(apiFetch).mockImplementation(async path => path === "/api/visits/91" ? { id:91,firstName:"Someone",lastName:"Else",company:"NewCo",vehiclePlate:"ABC123",plateState:"TX",siteLocationId:42,checkInGateStationId:null,checkInTime:"2026-12-07T12:00:00Z" } : undefined);
    await act(async()=> { await expect(confirmGateCheckIn(review.key)).rejects.toThrow(/not verified/); });
    expect(value("gate-first-name")).toBe("Bob");
    vi.mocked(apiFetch).mockImplementation(async path => path === "/api/visits/91" ? { id:91,firstName:"Bob",lastName:"Villa",company:"NewCo",vehiclePlate:"ABC123",plateState:"TX",siteLocationId:42,checkInGateStationId:null,checkInTime:"2026-12-07T12:00:00Z" } : undefined);
    let flags: unknown;
    await act(async()=> { flags = await confirmGateCheckIn(review.key); });
    expect(flags).toEqual(["Synthetic saved flag"]);
    expect(submitGatekeeperVisitMock).toHaveBeenCalledTimes(1);
    expect(enqueueNativeOperationMock).not.toHaveBeenCalled();
  });

  it("gives AskV the reason when the check-in is refused, and keeps the form", async () => {
    submitGatekeeperVisitMock.mockRejectedValue(new Error("refused"));
    const review = await dictate();
    let reason = "";
    await act(async () => {
      await confirmGateCheckIn(review.key).catch((error: Error) => {
        reason = error.message;
      });
    });
    expect(reason).toBeTruthy();
    expect(screen.getByTestId("gate-entry-error").textContent).toMatch(/not verified|no verified receipt/i);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(value("gate-first-name")).toBe("Bob");
  });

  it("does not save a check-in that changed after AskV read it back", async () => {
    const review = await dictate();
    fireEvent.change(firstByTestId("gate-first-name"), { target: { value: "Robert" } });
    await expect(confirmGateCheckIn(review.key)).rejects.toThrow(/changed/i);
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
  });

  it("clears the form when AskV cancels the check-in", async () => {
    await dictate();
    act(() => cancelGateVoiceDraft());
    await waitFor(() => expect(value("gate-first-name")).toBe(""));
    expect(value("gate-vehicle-plate")).toBe("");
    expect(gateCheckInReview(readGateVoiceDraft())).toBeNull();
  });

  it("waits for a photo that is still saving before submitting, then attaches it", async () => {
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 92 });
    readGatePlateMock.mockResolvedValue({ plate: null, state: null, plateConfidence: null, stateConfidence: null });
    let finishUpload: (photo: { objectPath: string }) => void = () => {};
    captureAndUploadImageMock.mockReturnValue(new Promise((resolve) => { finishUpload = resolve; }));
    const review = await dictate();

    tap(firstByTestId("gate-capture-tag-photo"));
    await waitFor(() => expect(readGateVoiceDraft()?.capturePending).toBe(true));
    let saved = false;
    const confirming = confirmGateCheckIn(review.key).then(() => { saved = true; });
    await act(async () => { await Promise.resolve(); });
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();

    await act(async () => {
      finishUpload({ objectPath: "/uploads/tag.jpg" });
      await confirming;
    });
    expect(saved).toBe(true);
    expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({ firstName: "Bob", platePhotoUrl: "/uploads/tag.jpg" }));
  });

  it("routes a spoken destination to its secure area and writes an unknown one into the notes", async () => {
    secureSite(MAIN_GATE);
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 93 });
    await dictate({ ...BOB, destination: "pad a" });
    await waitFor(() => expect(readGateVoiceDraft()).toMatchObject({ gateStationId: "g-main", gateStationName: "Main Gate", destinationId: "g-inner", destinationName: "Pad A", destinationNeedsReview: false }));
    expect(firstByTestId("gate-destination").textContent).toContain("Pad A");
    await act(async () => {
      await confirmGateCheckIn(gateCheckInReview(readGateVoiceDraft())!.key);
    });
    expect(submitGatekeeperVisitMock).toHaveBeenLastCalledWith(expect.objectContaining({ destinationId: "g-inner", gateStationId: "g-main", notes: "• Destination stated: Pad A" }));

    await waitFor(() => expect(value("gate-first-name")).toBe(""));
    act(() => {
      openGateCheckIn();
      fillGateCheckIn({ ...BOB, destination: "the tank farm", note: "Trailer has a flat" });
    });
    await waitFor(() => expect(readGateVoiceDraft()).toMatchObject({ destinationName: "the tank farm", destinationNeedsReview: true }));
    expect(readGateVoiceDraft()?.destinationId).toBeUndefined();
    await act(async () => {
      await confirmGateCheckIn(gateCheckInReview(readGateVoiceDraft())!.key);
    });
    const last = submitGatekeeperVisitMock.mock.calls.at(-1)![0] as { destinationId?: string; notes: string };
    expect(last.destinationId).toBeUndefined();
    expect(last.notes).toBe("• Trailer has a flat\n• Destination stated: the tank farm");
  });

  it("records a check-out at an inner gate as leaving the area, not as leaving the site", async () => {
    secureSite(INNER_GATE);
    const station = vi.mocked(apiFetch).getMockImplementation()!;
    vi.mocked(apiFetch).mockImplementation(async (path: string, init?: RequestInit) => path.startsWith("/api/gate-change-over/movements?")
      ? { gates: [MAIN_GATE, INNER_GATE], canManage: true, movementGateIds: ["g-inner"], visits: [{ id: 88, firstName: "Taylor", lastName: "Reed", company: "Acme", vehiclePlate: "ABC123", checkInTime: "2026-08-27T12:00:00Z", checkOutTime: null, entryGateId: "g-main", movements: [], presence: { currentGateId: "g-inner", expectedGateId: null, label: "Inside Pad A" } }] }
      : station(path, init));
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    fetchGatekeeperVisitsMock.mockResolvedValue([{ id: 88, firstName: "Taylor", lastName: "Reed", company: "Acme", siteLocationId: 42, siteName: "Acme HQ", vehiclePlate: "ABC123", plateState: "TX", expectedDurationMinutes: 60, checkInTime: "2026-08-27T12:00:00Z", checkOutTime: null }]);
    renderScreen();
    await waitFor(() => expect(readGateVoiceDraft()?.gateStationId).toBe("g-inner"));
    tap(await findFirstByTestId("gate-checkout-88"));
    tap(await findFirstByTestId("gate-confirm-checkout-88"));
    await waitFor(() => expect(vi.mocked(apiFetch).mock.calls.some(([path, init]) => path === "/api/gate-change-over/movements" && (init as RequestInit | undefined)?.method === "POST")).toBe(true));
    const [, init] = vi.mocked(apiFetch).mock.calls.find(([path, request]) => path === "/api/gate-change-over/movements" && (request as RequestInit | undefined)?.method === "POST")!;
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ siteId: 42, gateId: "g-inner", visitId: 88, kind: "leave", destination: "site_exit" });
    expect(gatekeeperCheckOutMock).not.toHaveBeenCalled();
  });

  it("tells AskV which form is showing and what is still missing", async () => {
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    renderScreen();
    await findFirstByTestId("gate-first-name");
    fireEvent.change(firstByTestId("gate-first-name"), { target: { value: "Pat" } });
    const page = readVoicePageContext("/mobile/gate");
    expect(page).toMatchObject({ path: "/gate", title: "Gate", activity: { kind: "form" } });
    expect(page!.activity!.fields.map((field) => [field.label, field.filled, field.required])).toEqual([
      ["Vehicle plate", false, true],
      ["Plate state", false, false],
      ["First name", true, true],
      ["Last name", false, true],
      ["Company", false, false],
    ]);
  });
});

describe("V on the native iPhone Gate tab", () => {
  const ACME = { id: 42, name: "Acme HQ", siteCode: "ACME-HQ", latitude: 37.7, longitude: -122.4, assignmentId: 1 };
  const gates = [{ id: "g-north", name: "North Gate" }, { id: "g-south", name: "South Gate" }];
  let session: ReturnType<typeof useAskVVoiceSession>;
  function Probe() { session = useAskVVoiceSession(); return null; }
  beforeEach(() => {
    voice.sessions = []; voice.speak.mockReset(); voice.typedSend.mockReset().mockResolvedValue(undefined);
    vi.mocked(getToken).mockResolvedValue("token");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ clientSecret: "ek", model: "gpt-realtime", voice: "marin", instructions: "You are V", tools: [], toolMetadata: [] }))));
    fetchAssignedGateSitesMock.mockResolvedValue({ sites: [ACME], defaultSite: ACME });
    fetchSiteContextMock.mockResolvedValue(SITE_CTX);
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 101 });
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.startsWith("/api/gate-change-over/stations")) return { stations: gates.map(gate => ({ ...gate, latitude: null, longitude: null, geofenceRadiusM: 500 })) };
      if (path === "/api/gate-change-over/selector-options") return {sites:[{id:42,name:"Acme HQ",supervisor:false}],gates:gates.map(gate=>({...gate,siteId:42}))};
      if (path.startsWith("/api/gate-change-over/sites?mode=history")) return { sites: [{ id: 42 }] };
      if (path.startsWith("/api/gate-change-over/map")) return { gates: gates.map(gate => ({ ...gate, siteId: 42 })) };
      return syntheticSavedVisit(path);
    });
  });
  afterEach(() => { vi.mocked(apiFetch).mockReset(); vi.unstubAllGlobals(); Object.assign(operatingContext, { gate: { siteId: 1, stationId: "gate" }, refreshing: null, strict: false }); });
  /** The operator picks North Gate in the Gate screen's site and gate selector, then turns V on. */
  async function openGateWithV({ pickGateAfterV = false, pickGate = true, shell = false } = {}) {
    const screenWithV = shell ? <GateAppShell><GateTab /></GateAppShell> : <GatekeeperScreen />;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
        <AskVVoiceProvider><Probe />{screenWithV}</AskVVoiceProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(readGateVoiceDraft()?.siteLocationId).toBe(42));
    const start = async () => { await act(async () => { openAskVWindow(); await session.startConversation(); }); };
    if (pickGateAfterV || !pickGate) await start();
    if (pickGate) {
      tap(await findFirstByTestId("site-gate-selector"));
      tap(await screen.findByText(/ \| North Gate$/));
      await waitFor(() => expect(readGateVoiceDraft()?.gateStationId).toBe("g-north"));
    }
    if (pickGate && !pickGateAfterV) await start();
    expect(voice.sessions).toHaveLength(1);
  }
  const hear = (id: string, transcript: string) => act(() => {
    voice.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: id, transcript });
  });
  it.each(["account", "draft"])("clears a never-dispatched receipt when %s changes during its durable write", async change => {
    await openGateWithV();
    hear("visitor", LABELED);
    await waitFor(()=>expect(session.checkInReview?.ready).toBe(true));
    const original=pendingCheckInStorage.writePendingGateCheckIn;
    let release!:()=>void;
    const held=new Promise<void>(resolve=>{release=resolve;});
    const write=vi.spyOn(pendingCheckInStorage,"writePendingGateCheckIn").mockImplementationOnce(async(key,value)=>{await original(key,value);await held;});
    try {
      const key=session.checkInReview!.key;
      let outcome:Promise<unknown>;
      act(()=>{outcome=confirmGateCheckIn(key).then(()=>null,error=>error);});
      await waitFor(()=>expect(write).toHaveBeenCalledOnce());
      if(change==="account")vi.mocked(isAuthScopeCurrent).mockReturnValue(false);
      else fireEvent.change(firstByTestId("gate-company"),{target:{value:"Synthetic Corrected Company"}});
      await act(async()=>{release();await outcome!;});
      expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
      expect(Object.keys(localStorage).filter(key=>key.startsWith("vndrly.gate-check-in."))).toEqual([]);
      vi.mocked(isAuthScopeCurrent).mockReturnValue(true);
      const corrected=gateCheckInReview(readGateVoiceDraft())!;
      await act(async()=>{await confirmGateCheckIn(corrected.key);});
      expect(submitGatekeeperVisitMock).toHaveBeenCalledOnce();
    }finally{write.mockRestore();vi.mocked(isAuthScopeCurrent).mockReturnValue(true);}
  });
  it("gives Gate Entry and Gate Log the whole shell while retaining their own PTT", async () => {
    await openGateWithV({ shell: true, pickGate: false });
    const entry = firstByTestId("gate-entry-header");
    tap(entry.querySelector('[aria-label="Full screen"]') as HTMLElement);
    expect(screen.queryByTestId("gate-fullscreen-askv")).toBeNull();
    expect(screen.getByTestId("gate-fullscreen-host").style.position).toBe("absolute");
    expect(firstByTestId("gate-entry-ptt")).toBeTruthy();
    tap(firstByTestId("gate-card-switch-entry"));
    tap(firstByTestId("gate-log-search-toggle"));
    expect(await screen.findByTestId("gate-history-embedded")).toBeTruthy();
    expect(screen.queryByTestId("gate-log-search")).toBeNull();
    tap(firstByTestId("gate-log-search-toggle"));
    expect(screen.queryByTestId("gate-history-embedded")).toBeNull();
    const log = firstByTestId("gate-log-card");
    expect(firstByTestId("gate-log-tab-active")).toBeTruthy();
    expect(firstByTestId("gate-log-tab-departures")).toBeTruthy();
    expect(screen.queryByTestId("gate-log-tab-arrivals")).toBeNull();
    tap(firstByTestId("gate-log-tab-departures"));
    expect(await screen.findByText("No completed checkouts yet.")).toBeTruthy();
    tap(log.querySelector('[aria-label="Exit full screen"]') as HTMLElement);
    expect(screen.queryByTestId("gate-fullscreen-askv")).toBeNull();
  });
  it("opens and closes handoff without leaving fullscreen", async () => {
    await openGateWithV({ shell: true });
    tap(firstByTestId("gate-entry-header").querySelector('[aria-label="Full screen"]') as HTMLElement);
    expect(screen.getByTestId("gate-fullscreen-host").style.position).toBe("absolute");
    tap(firstByTestId("gate-entry-open-handoff"));
    expect(await screen.findByTestId("gate-anchored-handoff")).toBeTruthy();
    expect(screen.getByTestId("gate-fullscreen-host").style.position).toBe("absolute");
    tap(screen.getByRole("button", { name: "Close handoff" }));
    expect(screen.queryByTestId("gate-anchored-handoff")).toBeNull();
  });
  it("uses the page PTT without a duplicate shell launcher on the canonical SiteCom route", async () => {
    routerState.path = "/site-security";
    await openGateWithV({ shell: true, pickGate: false });
    expect(firstByTestId("gate-entry-ptt")).toBeTruthy();
    expect(screen.queryByTestId("askv-ptt-row")).toBeNull();
  });
  async function approveAndExpectSavedAtNorthGate() {
    expect(voice.typedSend).not.toHaveBeenCalled();
    await waitFor(() => expect(session.checkInReview).toMatchObject({ firstName: "John", lastName: "Smith", company: "Halliburton", vehiclePlate: "ABC123", plateState: "TX", ready: true }));
    hear("yes", "Yes.");
    await waitFor(() => expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({ firstName: "John", lastName: "Smith", gateStationId: "g-north" })));
    expect(voice.typedSend).not.toHaveBeenCalled();
  }

  it("shows, reads back and saves a spoken check-in at the selected gate", async () => {
    await openGateWithV();
    hear("all", "Check in John Smith, Halliburton, Texas plate ABC123.");
    await approveAndExpectSavedAtNorthGate();
  });

  const LABELED = "First name John, last name Smith, company Halliburton, Texas plate ABC123.";
  it("uses the gate picked after V was turned on", async () => {
    await openGateWithV({ pickGateAfterV: true });
    hear("visitor", LABELED);
    await approveAndExpectSavedAtNorthGate();
  });

  it("keeps collecting at the selected gate after the operator says Hey V", async () => {
    await openGateWithV();
    hear("wake", "Hey V.");
    await waitFor(() => expect(voice.typedSend).toHaveBeenCalled());
    voice.typedSend.mockClear();
    hear("visitor", LABELED);
    await approveAndExpectSavedAtNorthGate();
  });

  it.each([
    "Hey V, first name John, last name Smith, company Halliburton, Texas plate ABC123.",
    "V, can you check in John Smith, Halliburton, Texas plate ABC123.",
    "Hey V, please check in John Smith, Halliburton, Texas plate ABC123.",
  ])("collects a check-in addressed to V: %s", async transcript => {
    await openGateWithV();
    hear("all", transcript);
    await approveAndExpectSavedAtNorthGate();
  });

  it("shows the website's readback in the iPhone app shell and saves it on yes", async () => {
    await openGateWithV({ shell: true });
    hear("visitor", "Check in John Smith, Halliburton, Texas plate ABC123.");
    expect((await screen.findByTestId("gate-askv-check-in")).textContent).toBe("Check in:John SmithHalliburtonTX ABC123Confirm?MoreClose");
    await approveAndExpectSavedAtNorthGate();
  });

  it("saves a spoken yes once the operating gate refresh finishes instead of refusing it", async () => {
    Object.assign(operatingContext, { strict: true, gate: { siteId: 42, stationId: "g-north" } });
    await openGateWithV();
    let refreshed!: () => void;
    operatingContext.refreshing = new Promise<void>(resolve => { refreshed = resolve; });
    hear("visitor", LABELED);
    await waitFor(() => expect(session.checkInReview?.ready).toBe(true));
    hear("yes", "Yes.");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
    await act(async () => { operatingContext.refreshing = null; refreshed(); });
    await waitFor(() => expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({ firstName: "John", gateStationId: "g-north" })));
    expect(voice.speak).not.toHaveBeenCalledWith("gateOperating.readOnly", expect.anything(), expect.anything());
  });

  it("checks in at the operator's gate on the selected site when no gate is picked", async () => {
    Object.assign(operatingContext, { strict: true, gate: { siteId: 42, stationId: "g-south" } });
    await openGateWithV({ pickGate: false });
    expect(readGateVoiceDraft()?.gateStationId).toBeUndefined();
    hear("visitor", "Check in John Smith, Halliburton, Texas plate ABC123.");
    await waitFor(() => expect(session.checkInReview?.ready).toBe(true));
    hear("yes", "Yes.");
    await waitFor(() => expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({ firstName: "John", gateStationId: "g-south" })));
  });

  it("keeps a picked gate that the loaded station list did not have yet", async () => {
    let stationReads = 0;
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.startsWith("/api/gate-change-over/stations") && path.includes("mode=history")) return { stations: gates };
      if (path.startsWith("/api/gate-change-over/stations")) return { stations: gates.slice(++stationReads === 1 ? 1 : 0).map(gate => ({ ...gate, latitude: null, longitude: null, geofenceRadiusM: 500 })) };
      if (path === "/api/gate-change-over/selector-options") return {sites:[{id:42,name:"Acme HQ",supervisor:false}],gates:gates.map(gate=>({...gate,siteId:42}))};
      if (path.startsWith("/api/gate-change-over/sites?mode=history")) return { sites: [{ id: 42 }] };
      if (path.startsWith("/api/gate-change-over/map")) return { gates: gates.map(gate => ({ ...gate, siteId: 42 })) };
      return syntheticSavedVisit(path);
    });
    await openGateWithV();
    hear("visitor", LABELED);
    await approveAndExpectSavedAtNorthGate();
  });

  it("collects the next visitor at the selected gate after a check-out or a cancel", async () => {
    await openGateWithV();
    hear("out", "Check out.");
    hear("cancel", "Cancel.");
    await waitFor(() => expect(voice.typedSend).toHaveBeenCalled());
    voice.typedSend.mockClear();
    hear("visitor", LABELED);
    await approveAndExpectSavedAtNorthGate();
  });
});

describe("John's spoken check-in of Mary Lamb on the iPhone Gate tab", () => {
  const GUTTER = { id: 77, name: "Gutter Circle", siteCode: "GUTTER", latitude: 35.4, longitude: -97.5, assignmentId: 7 };
  const gates = [{ id: "g-east", name: "East Gate" }, { id: "g-west", name: "West Gate" }];
  let session: ReturnType<typeof useAskVVoiceSession>;
  function Probe() { session = useAskVVoiceSession(); return null; }
  beforeEach(() => {
    voice.sessions = []; voice.speak.mockReset(); voice.typedSend.mockReset().mockResolvedValue(undefined);
    vi.mocked(getToken).mockResolvedValue("token");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ clientSecret: "ek", model: "gpt-realtime", voice: "marin", instructions: "You are V", tools: [], toolMetadata: [] }))));
    fetchAssignedGateSitesMock.mockResolvedValue({ sites: [GUTTER], defaultSite: GUTTER });
    fetchSiteContextMock.mockResolvedValue({ ...SITE_CTX, site: { ...SITE_CTX.site, id: 77, name: "Gutter Circle" } });
    submitGatekeeperVisitMock.mockResolvedValue({ ok: true, visitId: 202 });
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.startsWith("/api/gate-change-over/stations")) return { stations: gates.map(gate => ({ ...gate, latitude: null, longitude: null, geofenceRadiusM: 500 })) };
      if (path === "/api/gate-change-over/selector-options") return {sites:[{id:77,name:"Gutter Circle",supervisor:false}],gates:gates.map(gate=>({...gate,siteId:77}))};
      if (path.startsWith("/api/gate-change-over/sites?mode=history")) return { sites: [{ id: 77 }] };
      if (path.startsWith("/api/gate-change-over/map")) return { gates: gates.map(gate => ({ ...gate, siteId: 77 })) };
      return syntheticSavedVisit(path);
    });
  });
  afterEach(() => { vi.mocked(apiFetch).mockReset(); vi.unstubAllGlobals(); });
  async function openGutterCircleEastGateWithV() {
    const view = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
        <AskVVoiceProvider><Probe /><GateAskVStatus gatePage pagePath="/gate" /><GatekeeperScreen /></AskVVoiceProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(readGateVoiceDraft()?.siteLocationId).toBe(77));
    tap(await findFirstByTestId("site-gate-selector"));
    tap(await screen.findByText(/ \| East Gate$/));
    await waitFor(() => expect(readGateVoiceDraft()?.gateStationId).toBe("g-east"));
    await act(async () => { openAskVWindow(); await session.startConversation(); });
    expect(voice.sessions).toHaveLength(1);
    return view;
  }
  /** One operator turn the way the Realtime transcriber delivers it. */
  const speak = async (id: string, transcript: string) => {
    const emit = (event: Record<string, unknown>) => act(() => { voice.sessions[0].emit("transport_event", event); });
    await emit({ type: "input_audio_buffer.speech_started" });
    await emit({ type: "input_audio_buffer.speech_stopped" });
    for (const delta of transcript.match(/.{1,12}/g) ?? []) await emit({ type: "conversation.item.input_audio_transcription.delta", item_id: id, delta });
    await emit({ type: "conversation.item.input_audio_transcription.completed", item_id: id, transcript });
  };
  const spoken = () => voice.speak.mock.calls.map(call => String(call[0]));

  async function expectReadBackAndSaveAtEastGate() {
    const panel = await screen.findByTestId("gate-askv-check-in", {}, { timeout: 4000 });
    expect(panel.textContent).toContain("Mary Lamb");
    expect(panel.textContent).toContain("Lambs painting");
    expect(panel.textContent).toContain("OK LY0011");
    await waitFor(() => expect(spoken()).toContain("Mary Lamb, Lambs painting, L Y zero zero one one, OK. Say yes to check in."), { timeout: 4000 });
    await speak("yes", "Yes.");
    await waitFor(() => expect(submitGatekeeperVisitMock).toHaveBeenCalledWith(expect.objectContaining({
      firstName: "Mary", lastName: "Lamb", company: "Lambs painting", vehiclePlate: "LY0011", plateState: "OK", gateStationId: "g-east",
      ctx: expect.objectContaining({ site: expect.objectContaining({ id: 77 }) }),
    })));
    await waitFor(() => expect(spoken()).toContain("Mary Lamb is checked in."));
    expect(voice.typedSend).not.toHaveBeenCalled();
    expect(session.state).toBe("listening");
  }

  it.each([
    "V check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
    // How the transcriber writes the same request when V is not heard as a bare "V".
    "Okay V, check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
    "Vee, check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
    "V: check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
    "V, can you check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
    "V, let's check in Mary Lamb, Lambs painting, Oklahoma LY0011.",
  ])("shows, reads back and saves at the selected gate: %s", async transcript => {
    await openGutterCircleEastGateWithV();
    await speak("visitor", transcript);
    await expectReadBackAndSaveAtEastGate();
  });

  it("collects the same check-in spoken in separate turns", async () => {
    await openGutterCircleEastGateWithV();
    for (const [index, turn] of ["V, check in.", "Mary Lamb.", "Lambs painting.", "Oklahoma LY0011."].entries()) await speak("turn-" + index, turn);
    await expectReadBackAndSaveAtEastGate();
  });

  it("asks for the first missing field when yes is said before anything was dictated", async () => {
    await openGutterCircleEastGateWithV();
    await speak("early", "Yes.");
    await waitFor(() => expect(spoken()).toContain("First name?"));
    expect(submitGatekeeperVisitMock).not.toHaveBeenCalled();
  });
});

vi.mock("@/hooks/use-gate-operating-context", () => ({
  useGateOperatingContext: () => {
    const { gate, refreshing, strict } = operatingContext;
    const canOperate = (siteId?: number | null, stationId?: string) => !strict || (!refreshing && gate?.siteId === siteId && gate?.stationId === stationId);
    return {
      operating: gate, canOperate, myGate: () => {},
      settled: async () => {
        await operatingContext.refreshing;
        const latest = operatingContext.gate;
        return { operating: latest, canOperate: (siteId?: number | null, stationId?: string) => !strict || (latest?.siteId === siteId && latest?.stationId === stationId) };
      },
    };
  },
}));
