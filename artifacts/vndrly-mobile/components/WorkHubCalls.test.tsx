import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
vi.mock("@/hooks/use-auth",()=>({useAuth:()=>({user:{id:7,role:"vendor",vendorId:9,activeMembershipId:10}})}));
vi.mock("@/hooks/use-brand",()=>({useBrand:()=>({primary:"#08b5d5",name:"Synthetic company"})}));
vi.mock("@/components/WorkHubCallPolicy", () => ({ default: () => null }));
vi.mock("@/components/WorkHubDeviceSettings", () => ({ default: () => <div data-testid="device-panel" /> }));
vi.mock("@/components/NativeCallCompanion", () => ({ useNativeCallCompanion: () => null }));
vi.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
vi.mock("expo-crypto", () => ({ randomUUID: mocks.uuid }));
vi.mock("@/lib/account-device-registration", () => ({ registerAccountWorkDevice: async () => "10000000-0000-4000-8000-000000000001" }));
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render as renderWithoutProviders,
  screen,
  waitFor,
} from "@testing-library/react";
import WorkHubCalls from "./WorkHubCalls";
vi.mock("react-native", async (importOriginal) => ({
  ...await importOriginal<typeof import("react-native")>(),
  Modal: ({ visible, children }: any) => visible ? <div data-testid="native-modal">{children}</div> : null,
}));
const mocks = vi.hoisted(() => ({
  api: vi.fn(),
  createSound: vi.fn(),
  upload: vi.fn(),
  uuid: vi.fn(() => "6acd4d8a-6501-4860-bd50-90199dffc99d"),
  recordStart: vi.fn(async () => undefined),
  recordStop: vi.fn(async () => undefined),
}));
vi.mock("@/lib/api", () => ({
  apiFetch: mocks.api,
  getApiBase: () => "https://vndrly.example",
}));
vi.mock("@/lib/auth", () => ({ getToken: async () => "private-test-token", captureAuthScope: () => ({generation:1}), isAuthScopeCurrent: () => true, subscribeUser: () => () => {}, subscribeToken: () => () => {} }));
vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    primary: "blue",
    text: "black",
    mutedForeground: "gray",
    border: "gray",
    destructive: "red",
  }),
}));
vi.mock("@/components/WorkHubAudioRoom", () => ({
  default: ({ occurrenceId }: any) => <div>Audio room {occurrenceId}</div>,
}));
vi.mock("expo-file-system/legacy", () => ({
  uploadAsync: mocks.upload,
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: async () => ({ exists: true, size: 128 }),
  deleteAsync: async () => undefined,
}));
vi.mock("expo-av", () => ({
  Audio: {
    requestPermissionsAsync: async () => ({ status: "granted" }),
    setAudioModeAsync: async () => undefined,
    RecordingOptionsPresets: { HIGH_QUALITY: {} },
    Recording: class {
      async prepareToRecordAsync() {}
      startAsync = mocks.recordStart;
      stopAndUnloadAsync = mocks.recordStop;
      getURI() {
        return "file:///private/voicemail.m4a";
      }
    },
    Sound: { createAsync: mocks.createSound },
  },
}));
afterEach(cleanup);
const defaults = (path: string) => {
  if (path.endsWith("/transcript")) return { segments: [] };
  if (path === "/api/work-hub/calls/settings")
    return { available: true, speedDial: [] };
  if (path.startsWith("/api/work-hub/events?transport=poll"))
    return { gap: false, latestSequence: null, events: [] };
  return [];
};
describe("mobile internal Calls", () => {
  it("keeps an active call on the card without a devices or join control", async () => {
    mocks.api.mockImplementation(async (path: string) => path === "/api/work-hub/calls"
      ? [{ id: "call1", occurrenceId: "room1", incoming: false, calleeName: "Jordan", status: "active", createdAt: new Date().toISOString() }]
      : defaults(path));
    render(<WorkHubCalls />);
    expect(await screen.findByText("Audio room room1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Devices and audio backup" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Join audio" })).toBeNull();
    expect(screen.queryByText("Joining…")).toBeNull();
  });
  afterEach(cleanup);
  beforeEach(() => {
    mocks.api.mockReset();
    mocks.upload.mockReset();
    mocks.createSound.mockReset();
    mocks.recordStart.mockClear();
    mocks.recordStop.mockClear();
  });
  it("does not expose the audio room before recipient acceptance", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path === "/api/work-hub/calls"
        ? [
            {
              id: "call1",
              occurrenceId: "room1",
              incoming: true,
              callerName: "Jordan",
              status: "ringing",
              createdAt: new Date().toISOString(),
            },
          ]
        : defaults(path),
    );
    render(<WorkHubCalls />);
    expect(await screen.findByText("Jordan is calling")).toBeTruthy();
    expect(screen.queryByText("Audio room room1")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => {
      const request = mocks.api.mock.calls.find(
        ([path]) => path === "/api/work-hub/calls/call1/respond",
      );
      expect(request?.[1]).toMatchObject({ method: "POST" });
      expect(JSON.parse(String(request?.[1]?.body))).toEqual({
        action: "accept",
        deviceId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        connectionId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
    });
  });
  it("stops a local ring when another device answers through the durable event cursor", async () => {
    let callReads = 0;
    let eventReads = 0;
    mocks.api.mockImplementation(async (path: string) => {
      if (path === "/api/work-hub/calls") {
        callReads += 1;
        return [
          {
            id: "call1",
            occurrenceId: "room1",
            incoming: true,
            callerName: "Jordan",
            status: callReads === 1 ? "ringing" : "active",
            createdAt: new Date().toISOString(),
          },
        ];
      }
      if (path.startsWith("/api/work-hub/events?transport=poll")) {
        eventReads += 1;
        return {
          gap: false,
          latestSequence: 42,
          events:
            eventReads === 1
              ? [
                  {
                    sequence: 42,
                    type: "work_hub.call.answered",
                    payload: {
                      subject: { type: "work_hub_call", id: "call1" },
                    },
                    occurredAt: "2026-09-12T12:00:00.000Z",
                  },
                ]
              : [],
        };
      }
      return defaults(path);
    });

    render(<WorkHubCalls />);
    await waitFor(() => {
      expect(eventReads).toBeGreaterThan(0);
      expect(callReads).toBeGreaterThan(1);
      expect(screen.queryByText("Jordan is calling")).toBeNull();
      expect(screen.getByText("Audio room room1")).toBeTruthy();
    });
  });
  it("keeps playback credentials in headers, never the audio URL", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path === "/api/work-hub/voicemail"
        ? [
            {
              id: "mail1",
              senderName: "Jordan",
              createdAt: new Date().toISOString(),
              readAt: null,
              durationMs: 2000,
            },
          ]
        : defaults(path),
    );
    mocks.createSound.mockResolvedValue({
      sound: {
        playAsync: async () => undefined,
        unloadAsync: async () => undefined,
        setOnPlaybackStatusUpdate: () => undefined,
      },
    });
    render(<WorkHubCalls />);
    fireEvent.click(await screen.findByRole("button", { name: "Jordan" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Play voicemail" }),
    );
    await waitFor(() =>
      expect(mocks.createSound).toHaveBeenCalledWith({
        uri: "https://vndrly.example/api/work-hub/voicemail/mail1/audio",
        headers: {
          Authorization: "Bearer private-test-token",
          "x-vndrly-client": "ios",
        },
      }),
    );
  });
  it("records and uploads private voicemail as authenticated binary with retry identity", async () => {
    mocks.api.mockImplementation(async (path: string) =>
      path === "/api/work-hub/calls"
        ? [
            {
              id: "call2",
              occurrenceId: "room2",
              incoming: false,
              recipientName: "Jordan",
              status: "unavailable",
              createdAt: new Date().toISOString(),
            },
          ]
        : defaults(path),
    );
    mocks.upload.mockResolvedValue({ status: 201, body: "{}" });
    render(<WorkHubCalls />);
    fireEvent.click(await screen.findByRole("button", { name: "Jordan" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave voicemail" }));
    // Recording changes the same React Native Web Pressable from Start to
    // Stop asynchronously. Its responder receives the new onPress in a passive
    // effect; a DOM-label-only wait can click before that effect is flushed.
    // Await each interaction's React work, then verify the native boundary too.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Record message" }));
    });
    expect(mocks.recordStart).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    });
    expect(mocks.recordStop).toHaveBeenCalledTimes(1);
    fireEvent.click(
      await screen.findByRole("button", { name: "Send voicemail" }),
    );
    await waitFor(() =>
      expect(mocks.upload).toHaveBeenCalledWith(
        "https://vndrly.example/api/work-hub/calls/call2/voicemail",
        "file:///private/voicemail.m4a",
        expect.objectContaining({
          httpMethod: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer private-test-token",
            "Content-Type": "audio/mp4",
            "x-operation-id": expect.any(String),
          }),
        }),
      ),
    );
    expect(await screen.findByText("Private voicemail sent.")).toBeTruthy();
  });
});

it("keeps the contact directory in New call instead of filling the main screen", async () => {
  mocks.api.mockImplementation(async (path: string) => defaults(path));
  render(<WorkHubCalls />);
  expect(screen.queryByLabelText("Find a call contact")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "New call" }));
  expect(await screen.findByLabelText("Find a call contact")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Exit" }));
  await waitFor(() => expect(screen.queryByLabelText("Find a call contact")).toBeNull());
});


it("opens saved transcripts and voicemail text beneath the selected Call log row", async () => {
  mocks.api.mockImplementation(async (path: string) => {
    if(path === "/api/work-hub/calls") return [{id:"saved",occurrenceId:"room",incoming:true,callerUserId:3,recipientUserId:4,callerName:"Riley",recipientName:"Morgan",status:"ended",createdAt:new Date().toISOString(),transcriptAvailable:true}];
    if(path === "/api/work-hub/voicemail") return [{id:"mail",senderName:"Jordan",senderUserId:8,createdAt:new Date().toISOString(),readAt:null,transcript:"Please meet at the north gate.",transcriptionState:"ready",durationMs:5000}];
    if(path.endsWith("/saved/transcript")) return {segments:[{id:"segment",speakerName:"Riley",startsAtMs:0,text:"Bring the inspection sheet."}]};
    return defaults(path);
  });
  render(<WorkHubCalls />);
  fireEvent.click(await screen.findByRole("button",{name:"Riley"}));
  fireEvent.click(await screen.findByRole("button",{name:"View transcript"}));
  expect(await screen.findByText("Bring the inspection sheet.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Close transcript"}));
  fireEvent.click(screen.getByRole("button",{name:"Jordan"}));
  expect(await screen.findByText("Please meet at the north gate.")).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Transcribe"})).toBeNull();
});

it("filters the picker by company and role and recovers from a failed native request ID", async () => {
  mocks.uuid.mockImplementationOnce(() => { throw new Error("Could not create the call request"); });
  mocks.api.mockImplementation(async (path: string, options?: RequestInit) => {
    if (path === "/api/work-hub/people?directory=calls") return [
      { id: 14, displayName: "Jordan", organizationName: "New Tech", operationalRole: "gatekeeper" },
      { id: 15, displayName: "Riley", organizationName: "MidCon Solutions", role: "member" },
    ];
    if (path === "/api/work-hub/calls" && options?.method === "POST") return {
      id: "outgoing", occurrenceId: "room", incoming: false, recipientName: "Jordan", status: "ringing", createdAt: new Date().toISOString(),
    };
    return defaults(path);
  });
  render(<WorkHubCalls />);
  fireEvent.click(screen.getByRole("button", { name: "New call" }));
  fireEvent.click(await screen.findByRole("button",{name:"Show call contacts"})); await screen.findByText("New Tech · Site Security");
  fireEvent.change(screen.getByLabelText("Find a call contact"), { target: { value: "New Tech Site Security" } });
  expect(screen.queryByRole("button", { name: "Riley" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /^Jordan/ }));
  fireEvent.click(screen.getByRole("button", { name: "Call" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Could not create the call request");
  fireEvent.click(screen.getByRole("button", { name: "Call" }));
  await waitFor(() => expect(mocks.api).toHaveBeenCalledWith("/api/work-hub/calls", {
    method: "POST", body: JSON.stringify({ recipientUserId: 14, operationId: "6acd4d8a-6501-4860-bd50-90199dffc99d" }),
  }));
});

function render(ui:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return renderWithoutProviders(ui,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});}
