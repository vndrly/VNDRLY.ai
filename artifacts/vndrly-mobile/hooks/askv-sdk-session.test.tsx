import React from "react";
import { AppState } from "react-native";
import { act, cleanup, renderHook, render, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  user: { id: 7, activeMembershipId: 1, role: "vendor" },
  path: "/askv", preference: vi.fn(), mic: vi.fn(), sessions: [] as any[],
  track: { stop: vi.fn() }, fetch: vi.fn(), typedSend: vi.fn(), speak: vi.fn(), stopSpeech: vi.fn(),
  onReply: null as null | ((text: string) => void),
  onConfirmation: null as null | ((reference: string, toolName?: string, arguments_?: Record<string, unknown>) => void),
  onMutation: null as null | (() => void),
  invalidate: vi.fn(),
  onClientIntent: null as null | ((intent: { name: string; arguments: Record<string, unknown> }) => Promise<{ ok: boolean; opened?: boolean }>),
  typedStreaming: false,
  typedError: null as string | null,
  authListeners: [] as (() => void)[], intents: vi.fn(), changed: vi.fn(),
  context: {} as any,
  acrossPreference: vi.fn(),
  api: vi.fn(),
  push: vi.fn(), audio: vi.fn(async () => undefined), audioRelease: vi.fn(async () => undefined),
  stopGeneration: vi.fn(), micProgress: null as null | (() => Promise<{ packetsSent: number; energy: number | null } | null>),
  linkReceived: null as null | (() => Promise<number | null>),
  audioInterruption: null as null | ((phase: "began" | "ended" | "reset") => void),
}));
const metrics = () => fake.fetch.mock.calls.filter(call => String(call[0]).endsWith("/voice/metrics")).map(call => JSON.parse(call[1].body));
vi.mock("expo-router", () => ({ usePathname: () => fake.path, router: { push: fake.push } }));
vi.mock("@/lib/askv-audio-session", () => ({
  configureAskVAudioSession: fake.audio, releaseAskVAudioSession: fake.audioRelease,
  subscribeAskVAudioInterruption: (listener: (phase: "began" | "ended" | "reset") => void) => { fake.audioInterruption = listener; return () => { fake.audioInterruption = null; }; },
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: fake.invalidate }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: fake.user }) }));
vi.mock("@/lib/auth", () => ({
  getToken: async () => "token", getCachedToken: () => "token",
  subscribeToken: (listener: () => void) => { fake.authListeners.push(listener); return () => {}; },
  subscribeUser: () => () => {},
}));
vi.mock("@/lib/api", () => ({ getApiBase: () => "https://example.test", apiFetch: (path: string, init?: unknown) => fake.api(path, init) }));
vi.mock("@/lib/askvVoicePreferences", () => ({
  readAskVMuted: fake.preference, readAskVAcrossVndrly: fake.acrossPreference,
  writeAskVMuted: async () => {}, writeAskVAcrossVndrly: async () => {},
}));
vi.mock("@/lib/askv-sdk/transport", () => ({
  openAskVMicrophone: fake.mic,
  sdkTransport: () => { const sent = vi.fn(); return { on: vi.fn(), sendEvent: sent, sent, setPlaybackMuted: vi.fn(), mute: vi.fn(), updateSessionConfig: vi.fn(), ...(fake.micProgress ? { microphoneProgress: fake.micProgress } : {}), ...(fake.linkReceived ? { linkReceived: fake.linkReceived } : {}) }; },
}));
vi.mock("@/lib/askv-speech", () => ({ speakAskV: fake.speak, stopAskVSpeech: fake.stopSpeech }));
vi.mock("@/lib/askv-client-tools", () => ({
  executeAskVClientIntent: fake.intents, emitAskVDataChanged: fake.changed,
  subscribeAskVGatePrefill: () => () => {}, subscribeAskVDataChanged: () => () => {},
}));
vi.mock("@/lib/askv-tool-location", () => ({ withAskVToolLocation: async (_: string, args: unknown) => args }));
vi.mock("@workspace/gate-booth", async () => ({ ...await vi.importActual("@workspace/gate-booth"), notifyGateVoiceSaved: vi.fn() }));
vi.mock("@workspace/askv-realtime-sdk", () => ({
  tool: (definition: unknown) => definition,
  RealtimeAgent: class { constructor(public options: any) {} },
  RealtimeSession: class {
    handlers = new Map<string, (...args: any[]) => void>();
    close = vi.fn(); interrupt = vi.fn(); sendMessage = vi.fn(); updateAgent = vi.fn(async () => {});
    connect = vi.fn(async () => {});
    on = (name: string, callback: (...args: any[]) => void) => this.handlers.set(name, callback);
    emit = (name: string, ...args: any[]) => this.handlers.get(name)?.(...args);
    transport = { on: vi.fn(), sendEvent: vi.fn(), updateSessionConfig: vi.fn() };
    constructor(public agent: any, public options: any) { fake.sessions.push(this); }
  },
}));
vi.mock("@/hooks/use-assistant", () => ({
  useAssistant: (options: { onAssistantReply?: (text: string) => void; onConfirmation?: (reference: string, toolName?: string, arguments_?: Record<string, unknown>) => void; onMutation?: () => void; onClientIntent?: (intent: { name: string; arguments: Record<string, unknown> }) => Promise<{ ok: boolean; opened?: boolean }> }) => {
    fake.onReply = options.onAssistantReply ?? null;
    fake.onConfirmation = options.onConfirmation ?? null;
    fake.onMutation = options.onMutation ?? null;
    fake.onClientIntent = options.onClientIntent ?? null;
    return ({
    messages: [], conversationId: null, streaming: fake.typedStreaming, activeTool: null, error: fake.typedError,
    getConversationId: () => null, getConversationVersion: () => 1,
    getApplicationContext: () => fake.context,
    restoreConversation: vi.fn(), upsertMessage: vi.fn(), send: fake.typedSend,
    startNew: vi.fn(), clear: vi.fn(), stopGeneration: fake.stopGeneration, loadLatest: vi.fn(),
    });
  },
}));
vi.mock("@/components/ModalDraft", () => ({ ModalPressable: ({ children, onPress, testID, accessibilityLabel }: any) => <button data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>{children}</button> }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "blue" }) }));
vi.mock("@/components/AskVNavLogo", () => ({ default: () => null }));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
import GateHeaderActions from "@/components/gate/GateHeaderActions";
import { AskVVoiceProvider, useAskVVoiceSession } from "./use-askv-voice-session";
import { createGateAskVBridge } from "@/lib/gate-askv-bridge";
import { registerGateVoiceGuidance, notifyGateVoiceGuidanceChanged, subscribeGateVoiceWorkflowResult, registerGateVoiceForm, readGateVoiceDraft } from "@workspace/gate-booth";
const wrapper = ({ children }: { children: React.ReactNode }) => <AskVVoiceProvider>{children}</AskVVoiceProvider>;
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
async function flush() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
const CLOCK = { toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] as ("setTimeout" | "clearTimeout" | "setInterval" | "clearInterval" | "Date")[] };
/** Moves the faked clock on, then lets a session that starts as a result finish connecting. */
async function later(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); for (let i = 0; i < 3; i++) await flush(); }
const config = { clientSecret: "ek_sdk", model: "gpt-realtime-2.1", voice: "marin", instructions: "You are V", tools: [], toolMetadata: [] };
beforeEach(() => {
  fake.sessions = []; fake.authListeners = []; fake.path = "/askv";
  fake.context = {};
  fake.acrossPreference.mockReset().mockResolvedValue(false);
  fake.preference.mockReset().mockResolvedValue(false);
  fake.track.stop.mockReset(); fake.mic.mockReset().mockResolvedValue({ getTracks: () => [fake.track] });
  fake.fetch.mockReset().mockImplementation(async (url: string) => new Response(JSON.stringify(
    url.endsWith("/session") ? config : url.endsWith("/conversation") ? { conversationId: 11, messages: [] } : { ok: true, messageId: 22 },
  )));
  fake.typedSend.mockReset();
  fake.typedSend.mockResolvedValue(undefined);
  // By default the signed-in user holds no Gate watch.
  fake.api.mockReset().mockResolvedValue({ operatingGate: null, reason: "no_watch" });
  fake.stopGeneration.mockReset(); fake.micProgress = null; fake.linkReceived = null; fake.audioInterruption = null;
  fake.push.mockReset(); fake.audio.mockClear(); fake.audioRelease.mockClear();
  fake.speak.mockReset(); fake.stopSpeech.mockReset(); fake.changed.mockReset(); fake.onReply = null; fake.onConfirmation = null; fake.onMutation = null; fake.onClientIntent = null; fake.invalidate.mockReset().mockResolvedValue(undefined); fake.typedStreaming = false; fake.typedError = null;
  vi.stubGlobal("fetch", fake.fetch);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("SDK-backed AskV", () => {
  it.each([{ swipe: false, late: false }, { swipe: true, late: false }, { swipe: false, late: true }, { swipe: true, late: true }])("sends Bob Smith through the iOS bridge ($swipe, late gate=$late)", async ({ swipe, late }) => {
    fake.path = "/gate";
    const send = vi.fn(), bridge = createGateAskVBridge(7, send);
    bridge.receive({ type: "gate-askv-state", userId: 7, pageId: "iphone-gate", draft: { voiceMode: "check-in", ...(late ? {} : { siteLocationId: 9, gateStationId: "gate" }), entryRevision: 0 } });
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation(undefined, undefined, swipe ? { gateFocus: true } : undefined));
      if (late) act(() => bridge.receive({ type: "gate-askv-state", userId: 7, pageId: "iphone-gate", draft: { voiceMode: "check-in", siteLocationId: 9, gateStationId: "gate", entryRevision: 0 } }));
      act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "bob", transcript: "First name Bob, second name Smith, Oklahoma tag ABC497." }));
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: "fill-check-in", pageId: "iphone-gate", binding: JSON.stringify([9,"gate",0]), values: expect.objectContaining({ firstName: "Bob", lastName: "Smith", vehiclePlate: "ABC497", plateState: "OK" }) }));
      act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "unlabeled-plate", transcript: "At C11259, Oklahoma." }));
      expect(send).toHaveBeenCalledWith(expect.objectContaining({ action: "fill-check-in", pageId: "iphone-gate", values: expect.objectContaining({ vehiclePlate: "C11259", plateState: "OK" }) }));
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { bridge.dispose(); }
  });
  it("starts Gate collection from a swipe without a spoken check-in command", async () => {
    fake.path = "/gate";
    const open = vi.fn(), fill = vi.fn();
    const unregister = registerGateVoiceForm({read:()=>({voiceMode:"check-in",siteLocationId:9,gateStationId:"gate"}),saved:vi.fn(),open,fill});
    try {
      const {result}=renderHook(useAskVVoiceSession,{wrapper});
      await act(async()=>result.current.startConversation(undefined,undefined,{gateFocus:true}));
      expect(open).not.toHaveBeenCalled();
      act(()=>fake.sessions[0].emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"visitor",transcript:"First name Jo, last name Perez, company Red Rock, tag WPA321, state Texas"}));
      expect(fill).toHaveBeenCalledWith(expect.objectContaining({firstName:"Jo",lastName:"Perez",vehiclePlate:"WPA321"}));
      expect(fake.typedSend).not.toHaveBeenCalled();
      await act(async()=>result.current.startConversation(undefined,undefined,{gateFocus:true}));
      expect(open).not.toHaveBeenCalled();
    } finally {unregister();}
  });
  it("collects typed Gate corrections and successive visitors, then routes check-out to reasoning", async () => {
    fake.path = "/gate";
    let revision=0;
    const fill=vi.fn(), open=vi.fn();
    const unregister=registerGateVoiceForm({read:()=>({voiceMode:"check-in",siteLocationId:9,gateStationId:"gate",entryRevision:revision}),saved:vi.fn(),open,fill});
    try {
      const {result}=renderHook(useAskVVoiceSession,{wrapper});
      await act(async()=>result.current.startConversation(undefined,undefined,{gateFocus:true}));
      await act(async()=>result.current.assistant.send("First name Jo, last name Perez", "ios_text", undefined, true));
      expect(fill).toHaveBeenLastCalledWith(expect.objectContaining({firstName:"Jo",lastName:"Perez"}));
      revision++;
      await act(async()=>result.current.assistant.send("First name Al, last name Stone", "ios_text", undefined, true));
      expect(fill).toHaveBeenLastCalledWith(expect.objectContaining({firstName:"Al",lastName:"Stone"}));
      await act(async()=>result.current.assistant.send("Check out tag ABC123", "ios_text", undefined, true));
      expect(fake.typedSend).toHaveBeenLastCalledWith("Check out tag ABC123", "ios_text", undefined, true);
    } finally {unregister();}
  });
  it("keeps submission explicit, saves an incomplete check-in flagged once it was begun, and cancels the focused draft", async () => {
    fake.path="/gate";
    const confirm=vi.fn(async()=>["Missing company, tag, state"]), cancel=vi.fn();
    let draft:Record<string,unknown>={voiceMode:"check-in",silentCheckIn:true,siteLocationId:9,gateStationId:"gate"};
    const unregister=registerGateVoiceForm({read:()=>draft,saved:vi.fn(),open:vi.fn(),confirmCheckIn:confirm,cancel});
    try {
      const {result}=renderHook(useAskVVoiceSession,{wrapper});
      await act(async()=>result.current.startConversation(undefined,undefined,{gateFocus:true}));
      // Incomplete: "right" may be an answer, so the question is asked again; "submit" saves what is there, flagged.
      draft={...draft,firstName:"Jo",lastName:"Perez"};
      await act(async()=>result.current.assistant.send("right","ios_text",undefined,true));
      expect(confirm).not.toHaveBeenCalled();
      expect(fake.speak).toHaveBeenLastCalledWith("Company?","en-US",true);
      await act(async()=>result.current.assistant.send("submit","ios_text",undefined,true));
      await flush();
      expect(confirm).toHaveBeenCalledOnce();
      expect(fake.speak).toHaveBeenLastCalledWith("Jo Perez is checked in. Flagged: Missing company, tag, state.","en-US",true);
      expect(result.current.assistant.messages.some(message => message.role === "assistant" && message.content === "Jo Perez is checked in. Flagged: Missing company, tag, state.")).toBe(true);
      // Saved: V sleeps with her panel closed until she is called or tapped.
      expect(result.current.asleep).toBe(true);
      act(()=>result.current.setPaused(false));
      expect(result.current.asleep).toBe(false);
      await act(async()=>result.current.assistant.send("cancel check in","ios_text",undefined,true));
      expect(cancel).not.toHaveBeenCalled(); // The successful save already ended this task.
      expect(result.current.checkInReview).toBeNull();
    } finally {unregister();}
  });
  it("refreshes Gate state and note subscribers after a saved AskV mutation", async () => {
    renderHook(useAskVVoiceSession, { wrapper });
    act(() => fake.onMutation?.());
    expect(fake.changed).toHaveBeenCalledOnce();
    expect(fake.invalidate).toHaveBeenCalledWith({ queryKey: ["change-over-state"] });
  });
  it("reads back one prepared shift note, reparses a correction, and submits only after voice approval", async () => {
    fake.path = "/gate";
    const first = pending<void>(), second = pending<void>();
    fake.typedSend.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const session = fake.sessions[0];
    const hear = async (item_id: string, transcript: string) => {
      act(() => session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
      await flush();
    };
    await hear("note", "Add shift note: Barrier damaged at 5:15");
    expect(fake.typedSend).toHaveBeenCalledWith(expect.stringContaining("Add shift note: Barrier damaged at 5:15"), "ios_voice", undefined, true);
    expect(result.current.shiftNoteDraft).toEqual({ text: "Barrier damaged at 5:15", status: "preparing" });
    act(() => fake.onConfirmation?.("first", "manage_gate_shift", { action: "add_shift_note", text: "Barrier damaged at 5:15" }));
    expect(fake.speak).toHaveBeenCalledOnce();
    expect(fake.speak.mock.calls[0][0]).toBe("Shift note: Barrier damaged at 5:15. Confirm?");
    act(() => fake.onReply?.("Barrier damaged at 5:15. Confirm?"));
    expect(fake.speak).toHaveBeenCalledOnce();
    first.resolve(); await flush();
    await hear("correction", "Change 5:15 to 5:50");
    expect(result.current.shiftNoteDraft?.text).toBe("Barrier damaged at 5:50");
    expect(fake.typedSend).toHaveBeenCalledWith(expect.stringContaining("Add shift note: Barrier damaged at 5:50"), "ios_voice", undefined, true);
    act(() => fake.onConfirmation?.("second", "manage_gate_shift", { action: "add_shift_note", text: "Barrier damaged at 5:50" }));
    expect(fake.speak).toHaveBeenCalledTimes(2);
    act(() => fake.onReply?.("Barrier damaged at 5:50. Confirm?"));
    second.resolve(); await flush();
    await hear("approve", "Yes");
    expect(fake.typedSend).toHaveBeenLastCalledWith("Confirm", "ios_voice", "second", true);
    expect(result.current.shiftNoteDraft?.status).toBe("submitting");
  });
  it("lets the reasoning engine revise a conversational correction before approval", async () => {
    fake.path = "/gate";
    const first = pending<void>(), revision = pending<void>();
    fake.typedSend.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => revision.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const session = fake.sessions[0];
    const hear = async (item_id: string, transcript: string) => {
      act(() => session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
      await flush();
    };
    await hear("draft", "Add shift note: Barrier damaged at 5:15");
    act(() => fake.onConfirmation?.("first", "manage_gate_shift", { action: "add_shift_note", text: "Barrier damaged at 5:15" }));
    first.resolve(); await flush();
    await hear("natural", "No, it happened closer to 5:50");
    expect(fake.typedSend).toHaveBeenLastCalledWith(expect.stringContaining("Operator correction: No, it happened closer to 5:50"), "ios_voice", undefined, true);
    act(() => fake.onConfirmation?.("revised", "manage_gate_shift", { action: "add_shift_note", text: "Barrier damaged around 5:50" }));
    expect(result.current.shiftNoteDraft).toEqual({ text: "Barrier damaged around 5:50", status: "ready" });
    expect(fake.speak.mock.calls.at(-1)?.[0]).toBe("Shift note: Barrier damaged around 5:50. Confirm?");
    expect(fake.typedSend).not.toHaveBeenCalledWith("Confirm", "ios_voice", expect.anything(), true);
    revision.resolve(); await flush();
  });
  it("surfaces a reasoning failure in the compact voice panel", async () => {
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    fake.typedError = "AskV could not finish the request.";
    rerender();
    expect(result.current.error).toBe("AskV could not finish the request.");
  });
  it.each(["Check in", "Check out"])("cuts off Gate playback on the recognized trigger %s", async transcript => {
    fake.path = "/gate";
    const open = vi.fn(), fill = vi.fn();
    const unregister = registerGateVoiceForm({ read: () => ({ siteLocationId: 9 }), saved: vi.fn(), open, fill });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation(undefined, undefined, { gateFocus: false }));
      const session = fake.sessions[0];
      const { transport, config: audio } = session.options;
      expect(audio.audio.input.turnDetection).toBeNull();
      const emit = (event: Record<string, unknown>) => act(() => session.emit("transport_event", event));
      emit({ type: "output_audio_buffer.started" });
      expect(result.current.state).toBe("speaking");
      emit({ type: "input_audio_buffer.speech_started", item_id: "trigger" });
      expect(session.interrupt).not.toHaveBeenCalled();
      emit({ type: "conversation.item.input_audio_transcription.delta", item_id: "trigger", delta: transcript });
      expect(session.interrupt).toHaveBeenCalledOnce();
      expect(open).not.toHaveBeenCalled();
      expect(fill).not.toHaveBeenCalled();
      emit({ type: "input_audio_buffer.speech_stopped", item_id: "trigger" });
      emit({ type: "output_audio_buffer.cleared" });
      emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "trigger", transcript });
      expect(transport.setPlaybackMuted).toHaveBeenLastCalledWith(transcript === "Check in");
      expect(session.interrupt).toHaveBeenCalledOnce();
    } finally { unregister(); }
  });
  it("finishes Gate header speech without VAD and fills the final words without saving", async () => {
    fake.path="/gate";
    let draft: Record<string,unknown>={voiceMode:"check-in",silentCheckIn:true,siteLocationId:9,gateStationId:"gate",entryRevision:0};
    const confirm=vi.fn(async()=>{});
    const off=registerGateVoiceForm({read:()=>draft,saved:vi.fn(),open:vi.fn(),fillCheckIn:values=>{draft={...draft,...values};},confirmCheckIn:confirm});
    try {
      const view=render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
      fireEvent.click(view.getByTestId("gate-header-askv")); await flush(); await flush();
      const session=fake.sessions[0];
      fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
      fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
      const commits=session.options.transport.sent.mock.calls.filter((call:any[])=>call[0].type==="input_audio_buffer.commit");
      expect(commits).toHaveLength(1);
      expect(session.close).not.toHaveBeenCalled();
      act(()=>{
        session.emit("transport_event",{type:"input_audio_buffer.committed",item_id:"manual"});
        session.emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"manual",transcript:"First name Maya, last name Stone, company Red Rock, tag ABC123, state Oklahoma."});
      });
      expect(draft).toMatchObject({firstName:"Maya",lastName:"Stone",company:"Red Rock",vehiclePlate:"ABC123",plateState:"OK"});
      expect(confirm).not.toHaveBeenCalled();
      expect(session.close).not.toHaveBeenCalled();
    } finally {off();}
  });
  it("keeps manual capture pending through another item's final transcript and stale empty error", async () => {
    fake.path="/gate";
    const view=render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush(); await flush();
    const session=fake.sessions[0];
    act(()=>session.emit("transport_event",{type:"input_audio_buffer.committed",item_id:"older"}));
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
    act(()=>{
      session.emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"older",transcript:""});
      session.emit("transport_event",{type:"error",error:{code:"input_audio_buffer_commit_empty",event_id:"stale-request"}});
    });
    expect(session.options.transport.mute).toHaveBeenLastCalledWith(true);
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
    expect(session.options.transport.sent.mock.calls.filter((call:any[])=>call[0].type==="input_audio_buffer.commit")).toHaveLength(1);
    act(()=>{
      session.emit("transport_event",{type:"input_audio_buffer.committed",item_id:"current"});
      session.emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"current",transcript:""});
    });
    expect(session.options.transport.mute).toHaveBeenLastCalledWith(true);
    expect(session.close).not.toHaveBeenCalled();
  });
  it("recovers an empty manual commit without submitting or closing the microphone", async () => {
    fake.path="/gate";
    const view=render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush(); await flush();
    const session=fake.sessions[0];
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
    act(()=>session.emit("transport_event",{type:"error",error:{code:"input_audio_buffer_commit_empty"}}));
    expect(session.close).not.toHaveBeenCalled();
    expect(session.options.transport.mute).toHaveBeenLastCalledWith(true);
    expect(fake.typedSend).not.toHaveBeenCalled();
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
    expect(session.options.transport.sent.mock.calls.filter((call:any[])=>call[0].type==="input_audio_buffer.commit")).toHaveLength(1);
    expect(session.options.transport.mute).toHaveBeenLastCalledWith(false);
  });
  it("does not diagnose the intentionally muted manual capture as a broken microphone", async () => {
    vi.useFakeTimers(CLOCK);fake.path="/gate";
    fake.micProgress=vi.fn(async()=>({packetsSent:0,energy:0}));
    try {
      const view=render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
      fireEvent.click(view.getByTestId("gate-header-askv")); await flush();await flush();
      const session=fake.sessions[0];
      fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
      await later(20_000);
      expect(session.close).not.toHaveBeenCalled();
      expect(fake.sessions).toHaveLength(1);
      act(()=>session.emit("transport_event",{type:"error",error:{code:"input_audio_buffer_commit_empty"}}));
      expect(session.options.transport.mute).toHaveBeenLastCalledWith(true);
    } finally {vi.useRealTimers();}
  });
  it("closes an expired manual commit so a late Confirm cannot save", async () => {
    vi.useFakeTimers(CLOCK);fake.path="/gate";
    let draft:Record<string,unknown>={voiceMode:"check-in",silentCheckIn:true,siteLocationId:9,gateStationId:"gate",entryRevision:0};
    const confirm=vi.fn(async()=>{});
    const off=registerGateVoiceForm({read:()=>draft,saved:vi.fn(),open:vi.fn(),fillCheckIn:values=>{draft={...draft,...values};},confirmCheckIn:confirm});
    try {
      const view=render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
      fireEvent.click(view.getByTestId("gate-header-askv"));await flush();
      const session=fake.sessions[0];
      act(()=>session.emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"visitor",transcript:"Check in Maya Stone, Red Rock, Oklahoma tag ABC123."}));
      await later(1300);
      fireEvent.click(view.getByTestId("gate-header-askv"));
      act(()=>session.emit("transport_event",{type:"input_audio_buffer.committed",item_id:"late-approval"}));
      await later(60_000);
      expect(session.close).toHaveBeenCalledOnce();
      act(()=>session.emit("transport_event",{type:"conversation.item.input_audio_transcription.completed",item_id:"late-approval",transcript:"Confirm."}));
      await flush();
      expect(confirm).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();off();}
  });
  it("starts from the Gate button, fills a complete spoken visitor and saves only on the review Confirm", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { voiceMode: "check-in", siteLocationId: 9, gateStationId: "synthetic-gate", entryRevision: 0 };
    const confirm = vi.fn(async () => { draft = { siteLocationId: 9, gateStationId: "synthetic-gate", entryRevision: 1 }; });
    const unregister = registerGateVoiceForm({
      read: () => draft, saved: vi.fn(), open: vi.fn(),
      fillCheckIn: values => { draft = { ...draft, ...values, silentCheckIn: true }; }, confirmCheckIn: confirm,
    });
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      // This is the Gate button's provider entry point; transport and save remain synthetic.
      await act(async () => result.current.startConversation(undefined, undefined, { gateFocus: true }));
      const session = fake.sessions[0];
      act(() => {
        session.emit("transport_event", { type: "input_audio_buffer.speech_started", item_id: "visitor" });
        session.emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "visitor" });
        session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "visitor", transcript: "First name Maya, last name Stone, company Red Rock, tag ABC123, state Oklahoma." });
      });
      await later(1300);
      expect(draft).toMatchObject({ firstName: "Maya", lastName: "Stone", company: "Red Rock", vehiclePlate: "ABC123", plateState: "OK" });
      expect(result.current.checkInReview).toMatchObject({ firstName: "Maya", lastName: "Stone", company: "Red Rock", vehiclePlate: "ABC123", plateState: "OK", ready: true });
      expect(confirm).not.toHaveBeenCalled();
      await act(async () => result.current.confirmCheckIn(result.current.checkInReview!.key));
      expect(confirm).toHaveBeenCalledOnce();
      expect(result.current.checkInReview).toBeNull();
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(fake.track.stop).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); unregister(); }
  });
  it("previews conversational details and accepts a single confirmation from voice or tap", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 };
    const saving = pending<void>();
    const confirm = vi.fn(async () => {
      await saving.promise;
      draft = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 1 };
    });
    const unregister = registerGateVoiceForm({
      read: () => draft,
      saved: vi.fn(),
      open: () => { draft.silentCheckIn = true; },
      fillCheckIn: values => { draft = { ...draft, ...values }; },
      confirmCheckIn: confirm,
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const session = fake.sessions[0];
      const hear = (item_id: string, transcript: string) => act(() => session.emit("transport_event", {
        type: "conversation.item.input_audio_transcription.completed", item_id, transcript,
      }));
      hear("start", "Check in.");
      hear("name", "John Elleryk.");
      expect(result.current.checkInReview).toMatchObject({ firstName: "John", lastName: "Elleryk", ready: false });
      hear("details", "V, uh, check in John Elleryk, John's Trucking, um, Oklahoma tag ABC 123.");
      expect(result.current.checkInReview).toMatchObject({
        firstName: "John", lastName: "Elleryk", company: "John's Trucking", vehiclePlate: "ABC123", plateState: "OK", ready: true,
      });
      expect(confirm).not.toHaveBeenCalled();
      const key = result.current.checkInReview!.key;
      hear("approval", "Confirm.");
      await act(async () => result.current.confirmCheckIn(key));
      hear("duplicate", "Confirm.");
      expect(confirm).toHaveBeenCalledExactlyOnceWith(key);
      await act(async () => saving.resolve());
      expect(result.current.checkInReview).toBeNull();
      expect(session.options.transport.sent).not.toHaveBeenCalledWith({ type: "response.create" });
    } finally { unregister(); }
  });
  it("keeps check-in transcripts out of AskV and fills a second visitor independently", async () => {
    fake.path = "/gate";
    let entryRevision = 0;
    const open = vi.fn(), fill = vi.fn();
    const unregister = registerGateVoiceForm({ read: () => ({ siteLocationId: 9, gateStationId: "selected-gate", entryRevision }), saved: vi.fn(), open, fill });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const session = fake.sessions[0];
      const { config: sessionConfig, transport } = session.options;
      expect(sessionConfig.audio.input.turnDetection).toBeNull();
      const hear = (item_id: string, transcript: string) => act(() => session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
      hear("first", "Check in. First name Jo, last name Perez, company Red Rock, tag WPA321, state Texas");
      hear("ignore", "Submit and tell me who is on site");
      entryRevision++;
      hear("second", "Check in Al Stone from MidCon, Oklahoma plate S T X four six seven");
      expect(open).toHaveBeenCalledTimes(2);
      expect(fill.mock.calls).toEqual([
        [{ firstName: "Jo", lastName: "Perez", company: "Red Rock", vehiclePlate: "WPA321", plateState: "TX" }],
        [{ firstName: "Al", lastName: "Stone", company: "MidCon", vehiclePlate: "STX467", plateState: "OK" }],
      ]);
      expect(transport.sent).not.toHaveBeenCalledWith(expect.objectContaining({ type: "response.create" }));
      expect(transport.setPlaybackMuted).toHaveBeenLastCalledWith(true);
      expect(fake.fetch).toHaveBeenCalledOnce();
    } finally { unregister(); }
  });
  it("asks for each of the five fields, reads them back once and checks in on yes, keeping the iPhone microphone open", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 };
    const confirm = vi.fn(async () => { draft = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 1 }; });
    const unregister = registerGateVoiceForm({
      read: () => draft, saved: vi.fn(), open: () => { draft.silentCheckIn = true; },
      fillCheckIn: values => { draft = { ...draft, ...values }; }, confirmCheckIn: confirm,
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      expect(fake.audio).toHaveBeenCalledOnce();
      expect(fake.audio.mock.invocationCallOrder[0]).toBeLessThan(fake.mic.mock.invocationCallOrder[0]);
      const session = fake.sessions[0];
      vi.useFakeTimers();
      const hear = (item_id: string, transcript: string) => act(() => {
        session.emit("transport_event", { type: "input_audio_buffer.speech_started", item_id });
        session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript });
        vi.advanceTimersByTime(1300);
      });
      const said = () => fake.speak.mock.calls.map(call => call[0]);
      hear("start", "Check in.");
      hear("first", "Alan.");
      hear("last", "Webb.");
      hear("company", "Halliburton.");
      hear("tag", "ABC 123.");
      expect(said()).toEqual(["First name?", "Last name?", "Company?", "Tag?", "State?"]);
      expect(confirm).not.toHaveBeenCalled();
      hear("state", "Oklahoma.");
      expect(result.current.checkInReview).toMatchObject({ firstName: "Alan", lastName: "Webb", company: "Halliburton", vehiclePlate: "ABC123", plateState: "OK", ready: true });
      const readBack = said().at(-1)!;
      expect(readBack).toContain("Alan Webb");
      expect(said()).toHaveLength(6);
      // Her own read-back coming back through the microphone is not an answer.
      hear("echo", readBack);
      expect(confirm).not.toHaveBeenCalled();
      expect(said()).toHaveLength(6);
      vi.useRealTimers();
      await act(async () => { session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "yes", transcript: "Yes." }); });
      await flush();
      expect(confirm).toHaveBeenCalledOnce();
      expect(said()).toHaveLength(7);
      // Every Gate prompt keeps the recording session, so iOS never goes playback-only.
      expect(fake.speak.mock.calls.every(call => call[1] === "en-US" && call[2] === true)).toBe(true);
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); unregister(); }
  });
  it("joins a tag read aloud in two pieces and reads the form back once, after the operator stops", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 };
    const confirm = vi.fn(async () => {});
    const unregister = registerGateVoiceForm({
      read: () => draft, saved: vi.fn(), open: () => { draft.silentCheckIn = true; },
      fillCheckIn: values => { draft = { ...draft, ...values }; }, confirmCheckIn: confirm,
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const session = fake.sessions[0];
      vi.useFakeTimers();
      const emit = (event: Record<string, unknown>) => act(() => { session.emit("transport_event", event); });
      const completed = (item_id: string, transcript: string) => emit({ type: "conversation.item.input_audio_transcription.completed", item_id, transcript });
      emit({ type: "input_audio_buffer.speech_started", item_id: "a" });
      completed("a", "Check in Bob Smith, Bob's Trucking, Oklahoma tag.");
      emit({ type: "input_audio_buffer.speech_started", item_id: "b" });
      // The second piece starts before the words of the first arrive.
      emit({ type: "input_audio_buffer.speech_started", item_id: "c" });
      completed("b", "A, B, C.");
      act(() => { vi.advanceTimersByTime(3000); });
      expect(fake.speak).not.toHaveBeenCalled();
      completed("c", "1, 2, 3.");
      act(() => { vi.advanceTimersByTime(1300); });
      expect(result.current.checkInReview).toMatchObject({ vehiclePlate: "ABC123", plateState: "OK", ready: true });
      expect(fake.speak).toHaveBeenCalledOnce();
      expect(fake.speak.mock.calls[0][0]).toContain("A B C one two three");
      expect(confirm).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); unregister(); }
  });
  it("says why a check-in was not saved", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 };
    const unregister = registerGateVoiceForm({
      read: () => draft, saved: vi.fn(), open: () => { draft.silentCheckIn = true; },
      fillCheckIn: values => { draft = { ...draft, ...values }; },
      confirmCheckIn: async () => { throw new Error("Your company is not assigned to this site."); },
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = (item_id: string, transcript: string) => act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
      hear("all", "Check in Alan Webb, Webb's Towing, Oklahoma tag ABC 123.");
      hear("yes", "Yes.");
      await flush();
      expect(fake.speak).toHaveBeenLastCalledWith("Your company is not assigned to this site.", "en-US", true);
      expect(result.current.checkInError).toBe("Not saved: Your company is not assigned to this site.");
      // Not saved: she stays open to say why.
      expect(result.current.asleep).toBe(false);
    } finally { unregister(); }
  });
  it("asks which gate when none is chosen, takes the answer by voice, and saves only after the yes", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { entryRevision: 0, silentCheckIn: true, gateChoices: [{ id: "east", name: "East Gate" }, { id: "west", name: "West Gate" }], firstName: "John", lastName: "Smith", company: "John's Trucking", plateState: "OK", vehiclePlate: "BC7O79" };
    const chooseGate = vi.fn((id: string) => { draft = { ...draft, gateChoices: undefined, siteLocationId: 9, gateStationId: id }; });
    const confirm = vi.fn(async () => [] as string[]);
    const unregister = registerGateVoiceForm({ read: () => draft, saved: vi.fn(), open: vi.fn(), confirmCheckIn: confirm, chooseGate });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = async (item_id: string, transcript: string) => { act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript })); await flush(); };
      await hear("yes", "Yes.");
      expect(confirm).not.toHaveBeenCalled();
      expect(fake.speak).toHaveBeenLastCalledWith("Which gate? East Gate, West Gate.", "en-US", true);
      // Her own question coming back through the microphone picks nothing.
      await hear("echo", "Which gate? East Gate, West Gate.");
      expect(chooseGate).not.toHaveBeenCalled();
      await hear("gate", "West gate.");
      expect(chooseGate).toHaveBeenCalledExactlyOnceWith("west");
      expect(fake.speak).toHaveBeenLastCalledWith("West Gate. Say yes to check in.", "en-US", true);
      expect(confirm).not.toHaveBeenCalled();
      await hear("again", "Yes.");
      expect(confirm).toHaveBeenCalledOnce();
      expect(fake.speak).toHaveBeenLastCalledWith("John Smith is checked in.", "en-US", true);
      expect(result.current.checkInError).toBeNull();
    } finally { unregister(); }
  });
  it("says why a spoken yes cannot save instead of listening on", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { gateStationId: "selected-gate", entryRevision: 0 };
    const confirm = vi.fn(async () => {});
    const unregister = registerGateVoiceForm({
      read: () => draft, saved: vi.fn(), open: () => { draft.silentCheckIn = true; },
      fillCheckIn: values => { draft = { ...draft, ...values }; }, confirmCheckIn: confirm,
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = (item_id: string, transcript: string) => act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
      hear("all", "Check in Alan Webb, Webb's Towing, Oklahoma tag ABC 123.");
      hear("yes", "Yes.");
      await flush();
      expect(confirm).not.toHaveBeenCalled();
      // Only a gate that is not chosen holds a save: said and shown.
      expect(fake.speak).toHaveBeenLastCalledWith("Select the gate in the Gate selector, then say yes.", "en-US", true);
      expect(result.current.checkInError).toBe("Select the gate in the Gate selector, then say yes.");
      draft = { ...draft, siteLocationId: 9 };
      await act(async () => result.current.confirmCheckIn("an older review"));
      expect(confirm).not.toHaveBeenCalled();
      expect(fake.speak).toHaveBeenLastCalledWith(expect.stringMatching(/changed/i), "en-US", true);
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { unregister(); }
  });
  it.each([
    ["finding", { ok: false, error: "Assume your Gate watch before recording entry, exit or movement." }, null],
    ["saving", { ok: true, output: JSON.stringify({ ok: true, matches: [{ id: 55 }] }) }, { ok: false, error: "Assume your Gate watch before recording entry, exit or movement." }],
  ])("says why a spoken check-out failed while %s the visit", async (_, prepare, confirmResult) => {
    fake.path = "/gate";
    const tools = ["prepare_visitor_check_out", "confirm_visitor_check_out"].map(name => ({ name, description: name, parameters: { type: "object", properties: {} } }));
    fake.fetch.mockImplementation(async (url: string, init?: { body?: string }) => {
      if (url.endsWith("/session")) return new Response(JSON.stringify({ ...config, tools }));
      if (!url.endsWith("/voice/actions")) return new Response(JSON.stringify({ conversationId: 11, messageId: 22 }));
      return new Response(JSON.stringify(JSON.parse(init!.body!).name === "prepare_visitor_check_out" ? prepare : confirmResult));
    });
    const unregister = registerGateVoiceForm({ read: () => ({ siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 }), saved: vi.fn(), open: vi.fn(), fill: vi.fn() });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "out", transcript: "Check out Alan Webb." }));
      await flush(); await flush();
      expect(fake.speak).toHaveBeenLastCalledWith(expect.stringContaining("Assume your Gate watch"), "en-US", true);
      expect(result.current.state).toBe("listening");
    } finally { unregister(); }
  });
  it("takes a check-in spoken on the Dashboard to the Gate form and fills it there", async () => {
    fake.path = "/change-over";
    const fill = vi.fn();
    const unregister = registerGateVoiceForm({ read: () => ({ pagePath: "/gate", siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 }), saved: vi.fn(), open: vi.fn(), fill });
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const session = fake.sessions[0];
      act(() => session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "dash", transcript: "Check in Bob Smith." }));
      await flush();
      expect(fake.push).toHaveBeenCalledWith("/(tabs)/gate");
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(fill).not.toHaveBeenCalled();
      fake.path = "/gate"; rerender(); await flush();
      expect(session.close).not.toHaveBeenCalled();
      expect(fill).toHaveBeenCalledWith(expect.objectContaining({ firstName: "Bob", lastName: "Smith" }));
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { unregister(); }
  });
  it("checks a visitor in and out from another page for whoever holds the watch, and says why a save was refused", async () => {
    fake.path = "/askv";
    let refuse = true;
    fake.api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
      if (path === "/api/gate-change-over/operating-context") return { operatingGate: { stationId: "outer", siteId: 414, gateName: "Outer Circle", siteName: "Longhorn" }, reason: null };
      if (path === "/api/visits/gate/check-in") { if (refuse) throw new Error("Your company is not assigned to this site."); return { id: 90, conflictReason: "Tag already on site with an open visit for Pat First" }; }
      if (path.startsWith("/api/visits?")) return [{ id: 90, firstName: "Alan", lastName: "Webb", company: "Webb's Towing", vehiclePlate: "ABC123", plateState: "OK" }];
      if (path === "/api/visits/gate/90/check-out") return { id: 90, checkOutTime: "2026-11-27T23:00:00.000Z" };
      throw new Error(`unexpected ${init?.method} ${path}`);
    });
    const posts = () => fake.api.mock.calls.filter(call => call[1]?.method === "POST").map(call => [call[0], JSON.parse(call[1].body)]);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = async (item_id: string, transcript: string) => { act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript })); await flush(); };
      await hear("all", "Check in Alan Webb, Webb's Towing, Oklahoma tag ABC 123.");
      expect(result.current.checkInReview).toMatchObject({ ready: true, missing: [], firstName: "Alan", lastName: "Webb", vehiclePlate: "ABC123", plateState: "OK" });
      expect(readGateVoiceDraft()).toMatchObject({ watchForm: true, gateStationName: "Outer Circle" });
      await hear("yes", "Yes.");
      expect(result.current.checkInError).toBe("Not saved: Your company is not assigned to this site.");
      expect(result.current.checkInReview).toMatchObject({ ready: true, firstName: "Alan" });
      refuse = false;
      await act(async () => { await result.current.confirmCheckIn(result.current.checkInReview!.key); });
      await flush();
      expect(posts().at(-1)).toEqual(["/api/visits/gate/check-in", expect.objectContaining({ firstName: "Alan", lastName: "Webb", company: "Webb's Towing", vehiclePlate: "ABC123", plateState: "OK", siteLocationId: 414, gateStationId: "outer" })]);
      expect(result.current.checkInError).toBeNull();
      expect(result.current.checkInReview).toBeNull();
      // A tag that is already on site is saved and flagged, and V says so before she sleeps.
      expect(fake.speak).toHaveBeenLastCalledWith("Alan Webb is checked in. Flagged: Tag already on site with an open visit for Pat First.", "en-US", true);
      expect(result.current.asleep).toBe(true);
      // "Check out ..." while she sleeps is a Gate command: it wakes her in the same breath.
      await hear("out", "Check out Alan Webb.");
      expect(result.current.asleep).toBe(false);
      expect(fake.speak).toHaveBeenLastCalledWith("Alan Webb. Say yes to check out.", "en-US", true);
      expect(posts()).toHaveLength(2);
      await hear("approve", "Yes.");
      expect(posts().at(-1)).toEqual(["/api/visits/gate/90/check-out", { gateStationId: "outer" }]);
      expect(fake.speak).toHaveBeenLastCalledWith("Alan Webb is checked out.", "en-US", true);
      expect(fake.push).not.toHaveBeenCalled();
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(fake.sessions[0].sendMessage).not.toHaveBeenCalled();
    } finally { await act(async () => { await result.current.stop(); }); }
    expect(readGateVoiceDraft()).toBeUndefined();
  });
  it("shows a refused check-out as not saved, says the plain reason, and stays open", async () => {
    fake.path = "/askv";
    fake.api.mockImplementation(async (path: string) => {
      if (path === "/api/gate-change-over/operating-context") return { operatingGate: { stationId: "outer", siteId: 414, gateName: "Outer Circle", siteName: "Longhorn" }, reason: null };
      if (path.startsWith("/api/visits?")) return [{ id: 90, firstName: "Alan", lastName: "Webb", company: "Webb's Towing", vehiclePlate: "ABC123", plateState: "OK" }];
      throw new Error("Your company is not assigned to this site.");
    });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = async (item_id: string, transcript: string) => { act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript })); await flush(); };
      await hear("out", "Check out Alan Webb.");
      expect(fake.speak).toHaveBeenLastCalledWith("Alan Webb. Say yes to check out.", "en-US", true);
      await hear("approve", "Yes.");
      expect(result.current.checkInError).toBe("Not saved: Your company is not assigned to this site.");
      expect(fake.speak).toHaveBeenLastCalledWith("Your company is not assigned to this site.", "en-US", true);
      expect(result.current.asleep).toBe(false);
      // A lookup that finds nobody is not a failed save.
      await hear("nobody", "Check out Zed Nobody.");
      expect(result.current.checkInError).toBe("No matching visitor found.");
    } finally { await act(async () => { await result.current.stop(); }); }
  });
  it("checks a visitor out by voice without the chat model, approving with the spoken yes", async () => {
    fake.path = "/gate";
    const tools = ["prepare_visitor_check_out", "confirm_visitor_check_out"].map(name => ({ name, description: name, parameters: { type: "object", properties: {} } }));
    let confirms = 0;
    fake.fetch.mockImplementation(async (url: string, init?: { body?: string }) => {
      if (url.endsWith("/session")) return new Response(JSON.stringify({ ...config, tools }));
      if (!url.endsWith("/voice/actions")) return new Response(JSON.stringify({ conversationId: 11, messageId: 22 }));
      const body = JSON.parse(init!.body!);
      if (body.name === "prepare_visitor_check_out") return new Response(JSON.stringify({ ok: true, output: JSON.stringify({ ok: true, matches: [{ id: 55 }] }) }));
      return new Response(JSON.stringify(++confirms === 1 ? { ok: false, requiresConfirmation: true, idempotencyKey: "out-stage" }
        : { ok: true, output: JSON.stringify({ ok: true, action: "visitor_checked_out", verification: "canonical_readback" }) }));
    });
    const unregister = registerGateVoiceForm({ read: () => ({ siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 }), saved: vi.fn(), open: vi.fn(), fill: vi.fn() });
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    try {
      await act(async () => result.current.startConversation());
      const hear = async (item_id: string, transcript: string) => {
        act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript }));
        await flush(); await flush();
      };
      const actions = () => fake.fetch.mock.calls.filter(([url]: any[]) => url.endsWith("/voice/actions")).map(([, init]: any[]) => JSON.parse(init.body));
      await hear("out", "Check out Alan Webb.");
      expect(actions().map(body => body.name)).toEqual(["prepare_visitor_check_out", "confirm_visitor_check_out"]);
      expect(actions()[0].arguments).toMatchObject({ query: "Alan Webb", siteLocationId: 9 });
      expect(actions()[1]).toMatchObject({ arguments: { visitId: 55, gateStationId: "selected-gate" }, utterance: { eventId: "out", text: "Check out Alan Webb." } });
      await hear("yes", "Yes.");
      expect(actions()).toHaveLength(3);
      expect(actions()[2]).toMatchObject({ name: "confirm_visitor_check_out", idempotencyKey: "out-stage", arguments: { visitId: 55 }, utterance: { eventId: "yes", text: "Yes." } });
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(fake.speak.mock.calls.every(call => call[2] === true)).toBe(true);
    } finally { unregister(); }
  });
  it("keeps the same note identity from staging through confirmation on native", async () => {
    const definition = { name: "manage_gate_shift", description: "Add note", parameters: { type: "object", properties: {} } };
    fake.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify(url.endsWith("/session") ? { ...config, tools: [definition] } : url.endsWith("/actions") ? { ok: false, requiresConfirmation: true, idempotencyKey: "note-stage" } : { conversationId: 11, messageId: 22 })));
    const { result } = renderHook(useAskVVoiceSession, { wrapper }); await act(async () => result.current.startConversation());
    const args = { action: "add_shift_note", stationId: "11111111-1111-4111-8111-111111111111", expectedWatchId: "22222222-2222-4222-8222-222222222222", text: "East gate arm is sticking." };
    await act(async () => fake.sessions[0].agent.options.tools[0].execute({ ...args, operationId: "model-first" }, undefined, { toolCall: { callId: "note1" } }));
    await act(async () => fake.sessions[0].agent.options.tools[0].execute({ ...args, operationId: "model-second" }, undefined, { toolCall: { callId: "note2" } }));
    const requests = fake.fetch.mock.calls.filter(([url]) => url.endsWith("/actions")).map(([, init]) => JSON.parse(init.body));
    expect(requests[0].arguments.operationId).toMatch(/^[a-f0-9-]{36}$/i);
    expect(requests[1].arguments.operationId).toBe(requests[0].arguments.operationId);
    expect(requests[1].idempotencyKey).toBe("note-stage");
  });
  it("fills the native check-in with the current OCR plate and selected gate before staging", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { voiceMode: "check-in", siteLocationId: 9, gateStationId: "selected-gate", vehiclePlate: "ABCD14", plateState: "OK" };
    const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, fill: values => { draft = { ...draft, ...values }; } });
    try {
      fake.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ...config, tools: [{ name: "confirm_visitor_check_in", description: "Stage check-in", parameters: { type: "object", properties: {} } }] })));
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      await act(async () => result.current.startConversation(undefined, undefined, { gateFocus: false }));
      fake.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, requiresConfirmation: true, idempotencyKey: "focus-stage" })));
      await act(async () => fake.sessions[0].agent.options.tools[0].execute({ firstName: "Bob", lastName: "Smith", company: "Bob's Trucking" }, undefined, { toolCall: { callId: "focus-stage" } }));
      expect(readGateVoiceDraft()).toMatchObject({ firstName: "Bob", lastName: "Smith", vehiclePlate: "ABCD14", plateState: "OK", siteLocationId: 9, gateStationId: "selected-gate" });
      const call = fake.fetch.mock.calls.find(([url]: any[]) => url.endsWith("/voice/actions"));
      expect(call).toBeDefined();
      expect(JSON.parse(call![1].body).arguments).toMatchObject({ vehiclePlate: "ABCD14", plateState: "OK", siteLocationId: 9 });
    } finally { unregister(); }
  });
  it("cancels a native Focus draft instead of finding an active visitor", async () => {
    fake.path = "/gate";
    let draft: Record<string, unknown> = { voiceMode: "check-in", siteLocationId: 9, firstName: "Bob" };
    const unregister = registerGateVoiceForm({ read: () => draft, saved: () => {}, cancel: () => { draft = { voiceMode: "check-in", siteLocationId: 9 }; } });
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      await act(async () => result.current.startConversation());
      act(() => fake.sessions[0].emit("history_updated", [{ type: "message", itemId: "cancel-focus", role: "user", status: "completed", content: [{ type: "input_audio", transcript: "Cancel that check-in" }] }]));
      expect(readGateVoiceDraft()).not.toHaveProperty("firstName");
      expect(fake.fetch.mock.calls.filter(([url]: any[]) => url.endsWith("/voice/actions"))).toHaveLength(0);
    } finally { unregister(); }
  });
  it("loads and navigates with the microphone off even when Across VNDRLY was saved on", async () => {
    fake.acrossPreference.mockResolvedValue(true);
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
    expect(result.current.acrossVndrly).toBe(true); expect(fake.mic).not.toHaveBeenCalled(); expect(fake.fetch).not.toHaveBeenCalled();
    fake.path = "/gate"; rerender(); await flush();
    expect(fake.mic).not.toHaveBeenCalled(); expect(result.current.state).toBe("stopped");
  });
  it("treats Across VNDRLY as a continuation preference rather than a Start V command", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
    act(() => result.current.setAcrossVndrly(true)); await flush();
    expect(fake.mic).not.toHaveBeenCalled(); expect(fake.fetch).not.toHaveBeenCalled();
    await act(async () => result.current.startConversation()); expect(fake.mic).toHaveBeenCalledOnce();
  });
  it("does not turn the microphone back on when the app returns to the foreground", async () => {
    const changes = vi.spyOn(AppState, "addEventListener");
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      act(() => result.current.setAcrossVndrly(true)); await act(async () => result.current.startConversation());
      const listener = changes.mock.calls.find(call => call[0] === "change")![1];
      act(() => listener("background")); await flush(); act(() => listener("active")); await flush();
      expect(fake.mic).toHaveBeenCalledOnce(); expect(result.current.state).toBe("stopped");
    } finally { changes.mockRestore(); }
  });
  it("stays on while the app is briefly inactive (Control Centre, a call banner) and still ends in the background", async () => {
    const changes = vi.spyOn(AppState, "addEventListener");
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      await act(async () => result.current.startConversation());
      const listener = changes.mock.calls.find(call => call[0] === "change")![1];
      act(() => listener("inactive")); await flush(); act(() => listener("active")); await flush();
      expect(fake.sessions).toHaveLength(1); expect(result.current.state).toBe("listening");
      expect(fake.mic).toHaveBeenCalledOnce(); expect(metrics()).toEqual([]);
      act(() => listener("inactive")); act(() => listener("background")); await flush();
      expect(result.current.state).toBe("stopped");
      expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "background" })]);
    } finally { changes.mockRestore(); }
  });
  it("moves to a fresh session with the half-entered visitor when a call gives the audio back, and leaves V alone during the call", async () => {
    fake.path = "/askv";
    fake.api.mockImplementation(async (path: string) => {
      if (path === "/api/gate-change-over/operating-context") return { operatingGate: { stationId: "outer", siteId: 414, gateName: "Outer Circle", siteName: "Longhorn" }, reason: null };
      throw new Error(`unexpected ${path}`);
    });
    // The call takes the microphone: no audio leaves the phone while it lasts.
    let packetsSent = 0, onCall = false;
    fake.micProgress = vi.fn(async () => ({ packetsSent: onCall ? packetsSent : (packetsSent += 250), energy: 1 }));
    const changes = vi.spyOn(AppState, "addEventListener");
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      await act(async () => result.current.startConversation()); await later(0);
      const listener = changes.mock.calls.find(call => call[0] === "change")![1];
      act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "in", transcript: "Check in John Smith." })); await flush();
      onCall = true;
      act(() => { listener("inactive"); fake.audioInterruption?.("began"); });
      await later(60_000);
      expect(fake.sessions).toHaveLength(1); expect(result.current.error).toBeNull(); expect(metrics()).toEqual([]);
      // The call ends: V starts over on a fresh microphone, with the visitor she was entering.
      onCall = false;
      act(() => { fake.audioInterruption?.("ended"); listener("active"); }); await later(0);
      expect(fake.sessions).toHaveLength(2); expect(result.current.state).toBe("listening");
      expect(result.current.checkInReview).toMatchObject({ firstName: "John", lastName: "Smith" });
      expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "interruption" })]);
      // Becoming active again with no call behind it changes nothing.
      act(() => { listener("inactive"); listener("active"); }); await later(0);
      expect(fake.sessions).toHaveLength(2);
    } finally { vi.useRealTimers(); changes.mockRestore(); }
  });
  it("starts over when the app is active again after a call whose end iOS never reported", async () => {
    const changes = vi.spyOn(AppState, "addEventListener");
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
      await act(async () => result.current.startConversation());
      const listener = changes.mock.calls.find(call => call[0] === "change")![1];
      act(() => { listener("inactive"); fake.audioInterruption?.("began"); }); await flush();
      expect(fake.sessions).toHaveLength(1);
      act(() => listener("active"));
      await act(async () => { await vi.waitFor(() => expect(fake.sessions).toHaveLength(2)); }); await flush();
      expect(result.current.state).toBe("listening");
    } finally { changes.mockRestore(); }
  });
  it("delivers another screen's help request into the existing conversation", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper }); await act(async () => result.current.startConversation());
    await act(async () => result.current.startConversation("Explain this Gate map"));
    expect(fake.sessions).toHaveLength(1); expect(fake.typedSend).toHaveBeenCalledWith("Explain this Gate map", "ios_voice", undefined, true);
  });
  it("shares current Next Steps and focused control with the same live SDK session", async () => {
    let guidance: any = { companyId: 22, state: "ready", active: { key: "gate-vehicle-check-in", title: "Check in" }, available: [], control: { prompt: "Enter the plate", targetId: "plate" } };
    const unregister = registerGateVoiceGuidance(() => guidance);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await act(async () => result.current.startConversation());
      expect(fake.sessions[0].agent.options.instructions).toContain("Enter the plate");
      guidance = { ...guidance, control: { prompt: "Enter the first name", targetId: "firstName" } };
      act(() => notifyGateVoiceGuidanceChanged());
      expect(fake.sessions[0].updateAgent.mock.calls.at(-1)[0].options.instructions).toContain("Enter the first name");
      expect(fake.fetch).toHaveBeenCalledOnce();
    } finally { unregister(); }
  });
  it("carries selected integrations and returns workflow offers to the actual Gate guide", async () => {
    fake.context = { taskId: "task", selectedConnection: { connectionId: "calendar", scope: "company" } };
    const offer = { kind: "gate_workflow_offer", companyId: 22, workflowKey: "gate-vehicle-check-in", context: {} };
    const receive = vi.fn(), unsubscribe = subscribeGateVoiceWorkflowResult(receive);
    fake.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify(url.endsWith("/session") ? { ...config, tools: [{ name: "offer_gate_workflow", description: "Help", parameters: { type: "object", properties: {} } }] } : url.endsWith("/actions") ? { ok: true, output: JSON.stringify(offer) } : { conversationId: 11 })));
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper }); await act(async () => result.current.startConversation());
      await act(async () => fake.sessions[0].agent.options.tools[0].execute({}, undefined, { toolCall: { callId: "guide" } }));
      const action = fake.fetch.mock.calls.find((call: any[]) => call[0].endsWith("/actions"));
      expect(action).toBeDefined(); expect(JSON.parse(action![1].body)).toMatchObject(fake.context);
      expect(receive).toHaveBeenCalledWith(expect.objectContaining({ gateWorkflowOffer: offer }));
    } finally { unsubscribe(); }
  });
  it("keeps personal calendar speech out of company transcript storage", async () => {
    fake.context = { selectedConnection: { connectionId: "private", scope: "personal", personalPermission: true, savePersonalContentToCompany: false } };
    const { result } = renderHook(useAskVVoiceSession, { wrapper }); await act(async () => result.current.startConversation());
    act(() => fake.sessions[0].emit("history_updated", [{ type: "message", itemId: "private-result", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Private appointment" }] }]));
    await flush(); expect(result.current.assistant.messages.at(-1)?.content).toBe("Private appointment");
    expect(fake.fetch).toHaveBeenCalledOnce();
  });
  it("opens the mic while both preferences and the token exchange are still pending", async () => {
    fake.path = "/gate";
    const preferences = pending<boolean>(), token = pending<Response>();
    fake.preference.mockReturnValue(preferences.promise); fake.fetch.mockReturnValue(token.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    let starting!: Promise<void>;
    act(() => { starting = result.current.startConversation(); }); await flush();
    expect(fake.mic).toHaveBeenCalledTimes(1);
    expect(fake.fetch).toHaveBeenCalledWith("https://example.test/api/assistant/voice/session", expect.anything());
    token.resolve(new Response(JSON.stringify(config))); await act(async () => starting);
    expect(result.current.state).toBe("listening");
    preferences.resolve(true); await flush();
    expect(result.current.muted).toBe(false);
    expect(result.current.state).toBe("listening");
  });
  it("connects one SDK session for overlapping taps, without a greeting or history prerequisite", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => Promise.all([result.current.startConversation(), result.current.startConversation()]));
    expect(fake.mic).toHaveBeenCalledTimes(1); expect(fake.sessions).toHaveLength(1);
    expect(fake.fetch).toHaveBeenCalledTimes(1);
    expect(fake.sessions[0].connect).toHaveBeenCalledWith({ apiKey: "ek_sdk" });
    expect(fake.sessions[0].sendMessage).not.toHaveBeenCalled();
  });
  it("stops capture immediately even if the token request has not returned", async () => {
    const token = pending<Response>(); fake.fetch.mockReturnValue(token.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    let starting!: Promise<void>; act(() => { starting = result.current.startConversation(); }); await flush();
    await act(async () => result.current.stop());
    expect(fake.track.stop).toHaveBeenCalled();
    token.resolve(new Response(JSON.stringify(config))); await act(async () => starting);
    expect(fake.sessions).toHaveLength(0);
  });
  it("stops a microphone that resolves after Stop", async () => {
    const mic = pending<any>(); fake.mic.mockReturnValue(mic.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    let starting!: Promise<void>; act(() => { starting = result.current.startConversation(); }); await flush();
    await act(async () => result.current.stop());
    mic.resolve({ getTracks: () => [fake.track] }); await act(async () => starting);
    expect(fake.track.stop).toHaveBeenCalled(); expect(fake.sessions).toHaveLength(0);
  });
  it("routes connected typed turns through the same reasoning path as offline typing", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    await act(async () => result.current.assistant.send("hello"));
    expect(fake.sessions[0].sendMessage).not.toHaveBeenCalled();
    expect(fake.typedSend).toHaveBeenCalledWith("hello", "ios_text", undefined, false);
  });
  it("delegates spoken work to the text reasoning route and reads its short result", async () => {
    fake.path = "/gate";
    const response = pending<void>();
    fake.typedSend.mockReturnValue(response.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const session = fake.sessions[0];
    act(() => session.emit("transport_event", {
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "shift-question", transcript: "Who's on shift at Outer Circle?",
    }));
    await flush();
    expect(fake.typedSend).toHaveBeenCalledWith("Who's on shift at Outer Circle?", "ios_voice", undefined, true);
    expect(session.options.transport.sent).not.toHaveBeenCalledWith({ type: "conversation.item.delete", item_id: "shift-question" });
    act(() => session.emit("transport_event", { type: "conversation.item.retrieved", item: { id: "shift-question" } }));
    expect(session.options.transport.sent).toHaveBeenCalledWith({ type: "conversation.item.delete", item_id: "shift-question" });
    expect(session.options.transport.sent).not.toHaveBeenCalledWith({ type: "response.create" });
    expect(result.current.state).toBe("thinking");
    act(() => fake.onReply?.("John is on shift at Outer Circle."));
    expect(fake.speak).toHaveBeenCalledWith("John is on shift at Outer Circle.", "en-US", true, expect.any(Function));
    expect(result.current.state).toBe("speaking");
    act(() => fake.speak.mock.calls.at(-1)?.[3]());
    expect(result.current.state).toBe("listening");
    await act(async () => response.resolve());
  });
  it("blocks a second Realtime answer path while leaving transcription events available", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const transport = fake.sessions[0].options.transport;
    act(() => {
      transport.sendEvent({ type: "response.create" });
      transport.sendEvent({ type: "conversation.item.delete", item_id: "completed-transcript" });
    });
    expect(transport.sent).not.toHaveBeenCalledWith({ type: "response.create" });
    expect(transport.sent).toHaveBeenCalledWith({ type: "conversation.item.delete", item_id: "completed-transcript" });
    expect(fake.typedSend).not.toHaveBeenCalled();
  });
  it("waits for a typed answer before sending a spoken request", async () => {
    fake.path = "/gate";
    fake.typedStreaming = true;
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => fake.sessions[0].emit("transport_event", {
      type: "conversation.item.input_audio_transcription.completed",
      item_id: "queued-question", transcript: "Who is on shift?",
    }));
    await flush();
    expect(fake.typedSend).not.toHaveBeenCalled();
    fake.typedStreaming = false;
    rerender();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 100)); });
    expect(fake.typedSend).toHaveBeenCalledWith("Who is on shift?", "ios_voice", undefined, true);
  });
  it("keeps consecutive spoken requests in order through the reasoning engine", async () => {
    const first = pending<void>();
    fake.typedSend.mockImplementationOnce(() => first.promise).mockResolvedValue(undefined);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const hear = (item_id: string, transcript: string) => act(() => fake.sessions[0].emit("transport_event", {
      type: "conversation.item.input_audio_transcription.completed", item_id, transcript,
    }));
    hear("first", "Who is on shift?");
    hear("second", "Which gate is open?");
    await flush();
    expect(fake.typedSend).toHaveBeenCalledTimes(1);
    expect(fake.typedSend).toHaveBeenNthCalledWith(1, "Who is on shift?", "ios_voice", undefined, true);
    await act(async () => first.resolve());
    await flush();
    expect(fake.typedSend).toHaveBeenNthCalledWith(2, "Which gate is open?", "ios_voice", undefined, true);
  });
  it("ignores a stale speech completion after a newer spoken request starts", async () => {
    const first = pending<void>();
    const second = pending<void>();
    fake.typedSend.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const hear = (item_id: string, transcript: string) => act(() => fake.sessions[0].emit("transport_event", {
      type: "conversation.item.input_audio_transcription.completed", item_id, transcript,
    }));
    hear("first", "Who is on shift?"); await flush();
    act(() => fake.onReply?.("John is on shift."));
    const oldDone = fake.speak.mock.calls.at(-1)?.[3];
    await act(async () => first.resolve());
    hear("second", "Which gate is open?"); await flush();
    expect(result.current.state).toBe("thinking");
    expect(fake.stopSpeech).toHaveBeenCalled();
    act(() => oldDone?.());
    expect(result.current.state).toBe("thinking");
    await act(async () => second.resolve());
  });
  it("keeps replying while transcript persistence is stalled", async () => {
    const history = pending<Response>();
    fake.fetch.mockImplementation(async (url: string) => url.endsWith("/session") ? new Response(JSON.stringify(config)) : history.promise);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => fake.sessions[0].emit("history_updated", [
      { type: "message", itemId: "a1", role: "assistant", status: "completed", content: [{ type: "output_audio", transcript: "Hello" }] },
    ])); await flush();
    await act(async () => result.current.assistant.send("another question"));
    expect(fake.typedSend).toHaveBeenCalledWith("another question", "ios_text", undefined, false);
    expect(result.current.assistant.messages).toEqual(expect.arrayContaining([expect.objectContaining({ content: "Hello" })]));
  });
  it("names the cause in the drop log once when a session ends", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    expect(metrics()).toEqual([]);
    act(() => result.current.setMuted(true)); await flush();
    expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "muted", clientSurface: "ios", durationMs: expect.any(Number) })]);
  });
  it("records a page change as the reason V stopped", async () => {
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    fake.path = "/tickets"; rerender(); await flush();
    expect(result.current.state).toBe("stopped");
    expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "navigation" })]);
  });
  const dropLink = async () => { act(() => fake.sessions.at(-1).options.transport.on.mock.calls.find((call: unknown[]) => call[0] === "connection_change")[1]("disconnected")); await later(0); };
  it("connects again after each drop, waiting longer each time, and reports the failure only when every reconnect has dropped", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      // The first drop reconnects at once.
      await dropLink();
      expect(fake.sessions).toHaveLength(2); expect(result.current.state).toBe("listening");
      expect(metrics()).toContainEqual(expect.objectContaining({ event: "session_end", reason: "network" }));
      // Each drop after that waits longer before the next reconnect.
      for (const [index, wait] of [1_000, 2_000, 4_000, 8_000, 15_000, 30_000].entries()) {
        await dropLink();
        expect(result.current.state).toBe("connecting"); expect(result.current.error).toBeNull();
        await later(wait - 1);
        expect(fake.sessions).toHaveLength(index + 2);
        await later(1);
        expect(fake.sessions).toHaveLength(index + 3); expect(result.current.state).toBe("listening");
      }
      await dropLink();
      expect(fake.sessions).toHaveLength(8); expect(result.current.state).toBe("error");
      expect(result.current.error).toBe("The voice connection ended. Tap AskV to retry.");
    } finally { vi.useRealTimers(); }
  });
  it("starts the waits over after a link that held for 30 seconds", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      await dropLink();
      expect(fake.sessions).toHaveLength(2);
      await later(30_000);
      // This link held, so its drop is treated as the first: she is back at once.
      await dropLink();
      expect(fake.sessions).toHaveLength(3); expect(result.current.state).toBe("listening");
    } finally { vi.useRealTimers(); }
  });
  it("keeps trying when a reconnect cannot reach the server, and stops at once when the server refuses or the operator stops V", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      const answer = fake.fetch.getMockImplementation()!;
      // The link drops and the reconnect cannot reach the server: V waits and tries again.
      fake.fetch.mockImplementation(async (url: string) => { if (url.endsWith("/session")) throw new TypeError("Network request failed"); return answer(url); });
      await dropLink();
      expect(fake.sessions).toHaveLength(1); expect(result.current.state).toBe("connecting"); expect(result.current.error).toBeNull();
      fake.fetch.mockImplementation(answer);
      await later(1_000);
      expect(fake.sessions).toHaveLength(2); expect(result.current.state).toBe("listening");
      // The server answers the next reconnect with a refusal: that is final, and shown as given.
      fake.fetch.mockImplementation(async (url: string) => url.endsWith("/session") ? new Response(JSON.stringify({ message: "Voice is not available for this account." }), { status: 403 }) : answer(url));
      await later(30_000);
      await dropLink();
      expect(result.current.state).toBe("error");
      await later(60_000);
      expect(fake.sessions).toHaveLength(2);
      // Started again by the operator, dropped twice, then stopped during the wait: nothing reconnects afterwards.
      fake.fetch.mockImplementation(answer);
      await act(async () => result.current.startConversation()); await later(0);
      await dropLink(); await dropLink();
      expect(fake.sessions).toHaveLength(4); expect(result.current.state).toBe("connecting");
      await act(async () => { await result.current.stop(); });
      await later(60_000);
      expect(fake.sessions).toHaveLength(4); expect(result.current.state).toBe("stopped");
    } finally { vi.useRealTimers(); }
  });
  it("reconnects when the link stops receiving without ever reporting that it closed, and leaves a receiving link alone", async () => {
    let received = 0, sending = true;
    fake.linkReceived = vi.fn(async () => sending ? (received += 50) : received);
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      await later(60_000);
      expect(fake.sessions).toHaveLength(1); expect(metrics()).toEqual([]);
      // The far end goes silent; the link still says it is connected.
      sending = false;
      await later(6_000);
      expect(fake.sessions).toHaveLength(1);
      await later(3_000);
      expect(fake.sessions).toHaveLength(2); expect(result.current.state).toBe("listening"); expect(result.current.error).toBeNull();
      expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "network" })]);
    } finally { vi.useRealTimers(); }
  });
  it("moves to a fresh session before the 60-minute limit at a quiet moment, and logs it as a refresh, not a drop", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      await later(50 * 60_000 - 3_000);
      expect(fake.sessions).toHaveLength(1);
      await later(3_000);
      expect(fake.sessions).toHaveLength(2); expect(result.current.state).toBe("listening"); expect(result.current.error).toBeNull();
      expect(metrics()).toEqual([expect.objectContaining({ event: "session_end", reason: "refresh" })]);
    } finally { vi.useRealTimers(); }
  });
  it("waits for active audio before refreshing, but not past 57 minutes", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation()); await later(0);
      await later(49 * 60_000);
      act(() => fake.sessions[0].emit("transport_event", { type: "response.created" }));
      expect(result.current.state).toBe("thinking");
      act(() => fake.sessions[0].emit("transport_event", { type: "output_audio_buffer.started" }));
      await later(2 * 60_000);
      expect(fake.sessions).toHaveLength(1);
      // She finishes: the move happens at the next check.
      act(() => fake.sessions[0].emit("transport_event", { type: "output_audio_buffer.stopped" }));
      await later(3_000);
      expect(fake.sessions).toHaveLength(2);
      // The next session is still answering when its time is up: it moves anyway.
      await later(49 * 60_000);
      act(() => fake.sessions[1].emit("transport_event", { type: "response.created" }));
      act(() => fake.sessions[1].emit("transport_event", { type: "output_audio_buffer.started" }));
      await later(8 * 60_000 - 3_000);
      expect(fake.sessions).toHaveLength(2);
      await later(3_000);
      expect(fake.sessions).toHaveLength(3);
    } finally { vi.useRealTimers(); }
  });
  it("stays connected when the voice service refuses one request, and reconnects when the session itself expires", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    fake.sessions[0].options.transport.status = "connected";
    const fail = (index: number, code: string) => act(() => fake.sessions[index].emit("error", { type: "error", error: { type: "error", error: { code, message: "refused" } } }));
    fail(0, "response_cancel_not_active"); await flush();
    expect(fake.sessions).toHaveLength(1); expect(result.current.state).toBe("listening");
    expect(metrics()).not.toContainEqual(expect.objectContaining({ event: "session_end" }));
    fail(0, "session_expired");
    await act(async () => { await vi.waitFor(() => expect(fake.sessions).toHaveLength(2)); }); await flush();
    expect(result.current.state).toBe("listening");
    expect(metrics()).toContainEqual(expect.objectContaining({ event: "session_end", reason: "error" }));
  });
  it("connects again when the microphone stops sending audio", async () => {
    fake.micProgress = vi.fn(async () => ({ packetsSent: 100, energy: 1 }));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      for (let check = 0; check < 3; check++) { await act(async () => { vi.advanceTimersByTime(5_000); }); await flush(); }
      vi.useRealTimers();
      await act(async () => { await vi.waitFor(() => expect(fake.sessions).toHaveLength(2)); });
      expect(metrics()).toContainEqual(expect.objectContaining({ event: "session_end", reason: "microphone" }));
    } finally { vi.useRealTimers(); }
  });
  it("leaves a working microphone alone", async () => {
    let packetsSent = 0;
    fake.micProgress = vi.fn(async () => ({ packetsSent: packetsSent += 250, energy: 1 }));
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      for (let check = 0; check < 12; check++) { await act(async () => { vi.advanceTimersByTime(5_000); }); await flush(); }
      expect(fake.sessions).toHaveLength(1); expect(result.current.state).toBe("listening");
    } finally { vi.useRealTimers(); }
  });
  it("gives up on a spoken request that never answers and takes the next one", async () => {
    fake.typedSend.mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(undefined);
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const hear = (item_id: string, transcript: string) => act(() => fake.sessions[0].emit("transport_event", {
        type: "conversation.item.input_audio_transcription.completed", item_id, transcript,
      }));
      hear("first", "Who is on shift?"); hear("second", "Which gate is open?"); await flush();
      expect(result.current.state).toBe("thinking");
      await act(async () => { vi.advanceTimersByTime(60_000); }); await flush();
      expect(fake.stopGeneration).toHaveBeenCalledOnce();
      expect(fake.speak).toHaveBeenCalledWith("I didn't get that. Please say it again.", "en-US", true);
      expect(metrics()).toContainEqual(expect.objectContaining({ event: "turn", reason: "timeout" }));
      expect(fake.typedSend).toHaveBeenNthCalledWith(2, "Which gate is open?", "ios_voice", undefined, true);
    } finally { vi.useRealTimers(); }
  });
  it("recovers a failed final transcript without submitting partial words", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => {
      fake.sessions[0].emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "failed" });
      fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.failed", item_id: "failed" });
    });
    expect(result.current.state).toBe("listening");
    expect(result.current.error).toBe("I couldn't transcribe that. Please say it again.");
    expect(fake.typedSend).not.toHaveBeenCalled();
  });
  it("expires a missing final transcript so late words cannot become a second request", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      act(() => fake.sessions[0].emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "late" }));
      await later(60_000);
      expect(result.current.state).toBe("listening");
      expect(result.current.error).toBe("I couldn't transcribe that. Please say it again.");
      expect(fake.typedSend).not.toHaveBeenCalled();
      for (let i = 0; i < 2; i++) act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "late", transcript: "Who is on shift?" }));
      await flush();
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it("does not save a late Confirm after its transcription timeout", async () => {
    vi.useFakeTimers(CLOCK);
    fake.path = "/gate";
    let draft: Record<string, unknown> = { siteLocationId: 9, gateStationId: "gate", entryRevision: 0, silentCheckIn: true };
    const confirm = vi.fn(async () => {});
    const unregister = registerGateVoiceForm({ read: () => draft, saved: vi.fn(), open: vi.fn(), fillCheckIn: values => { draft = { ...draft, ...values }; }, confirmCheckIn: confirm });
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      const emit = (event: Record<string, unknown>) => act(() => fake.sessions[0].emit("transport_event", event));
      emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "visitor", transcript: "Check in Maya Stone, Red Rock, Oklahoma tag ABC123." });
      await later(1300);
      expect(result.current.checkInReview?.ready).toBe(true);
      emit({ type: "input_audio_buffer.speech_stopped", item_id: "approval" });
      await later(60_000);
      act(() => result.current.setPaused(false));
      emit({ type: "conversation.item.input_audio_transcription.completed", item_id: "approval", transcript: "Confirm." });
      await flush();
      expect(confirm).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); unregister(); }
  });
  it("does not time out ongoing speech or report a transcription failure after stop", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      act(() => fake.sessions[0].emit("transport_event", { type: "input_audio_buffer.speech_started", item_id: "long" }));
      await later(60_000);
      expect(result.current.error).toBeNull();
      expect(fake.typedSend).not.toHaveBeenCalled();
      act(() => fake.sessions[0].emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "long" }));
      await act(async () => result.current.stop());
      await later(60_000);
      expect(result.current.state).toBe("stopped");
      expect(result.current.error).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it("bounds a spoken turn waiting behind a stuck text stream", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      fake.typedStreaming = true;
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "queued", transcript: "Who is on shift?" }));
      await flush();
      await later(60_000);
      expect(fake.stopGeneration).toHaveBeenCalledOnce();
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(result.current.error).toContain("Who is on shift?");
    } finally { vi.useRealTimers(); }
  });
  it("shows thinking, not listening, while an answer is still being worked on", async () => {
    fake.typedStreaming = true;
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    expect(result.current.state).toBe("thinking");
  });
  describe("pause and resume", () => {
    let draft: Record<string, unknown>;
    const gateForm = () => {
      fake.path = "/gate";
      draft = { siteLocationId: 9, gateStationId: "selected-gate", entryRevision: 0 };
      return registerGateVoiceForm({
        read: () => draft, saved: vi.fn(), open: () => { draft.silentCheckIn = true; },
        fillCheckIn: values => { draft = { ...draft, ...values }; }, confirmCheckIn: vi.fn(async () => {}),
      });
    };
    const hearOn = (index: number) => (item_id: string, transcript: string) => act(() => {
      fake.sessions[index].emit("transport_event", { type: "input_audio_buffer.speech_started", item_id });
      fake.sessions[index].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id, transcript });
      if (vi.isFakeTimers()) vi.advanceTimersByTime(1300);
    });
    const said = () => fake.speak.mock.calls.map(call => call[0]);
    it("pauses on a spoken hold-on, treats what follows as background, and picks the check-in back up when called", async () => {
      const unregister = gateForm();
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        await act(async () => result.current.startConversation());
        vi.useFakeTimers();
        const hear = hearOn(0);
        hear("start", "Check in."); hear("first", "Alan."); hear("last", "Webb.");
        hear("hold", "Hold on a sec.");
        expect(result.current.paused).toBe(true);
        expect(said().at(-1)).toBe("Paused.");
        hear("driver", "Halliburton."); hear("chatter", "Go ahead and pull up to the scale.");
        expect(draft.company).toBeUndefined();
        expect(said().at(-1)).toBe("Paused.");
        expect(result.current.paused).toBe(true);
        hear("back", "Alright V, let's finish the check-in.");
        expect(result.current.paused).toBe(false);
        expect(said().at(-1)).toBe("Alan Webb. Company?");
        hear("company", "Halliburton.");
        expect(draft.company).toBe("Halliburton");
        expect(fake.typedSend).not.toHaveBeenCalled();
        expect(fake.sessions).toHaveLength(1);
      } finally { vi.useRealTimers(); unregister(); }
    });
    it("pauses an open check-in by itself after 30 quiet seconds and continues it on request", async () => {
      const unregister = gateForm();
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        await act(async () => result.current.startConversation());
        vi.useFakeTimers();
        const hear = hearOn(0);
        hear("start", "Check in."); hear("first", "Alan.");
        act(() => { vi.advanceTimersByTime(25_000); });
        expect(result.current.paused).toBe(false);
        act(() => { vi.advanceTimersByTime(5_000); });
        expect(result.current.paused).toBe(true);
        // She pauses quietly: the banner says so.
        expect(said().at(-1)).toBe("Last name?");
        hear("noise", "Webb.");
        expect(draft.lastName).toBeUndefined();
        hear("resume", "Continue.");
        expect(result.current.paused).toBe(false);
        expect(said().at(-1)).toBe("Alan. Last name?");
        hear("last", "Webb.");
        expect(draft.lastName).toBe("Webb");
      } finally { vi.useRealTimers(); unregister(); }
    });
    it("leaves a Gate page with no check-in open listening, however quiet it is", async () => {
      const unregister = gateForm();
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        await act(async () => result.current.startConversation());
        act(() => { vi.advanceTimersByTime(120_000); });
        expect(result.current.paused).toBe(false);
      } finally { vi.useRealTimers(); unregister(); }
    });
    it("wakes on a Gate command and on the toggle, which also says where the check-in stands", async () => {
      const unregister = gateForm();
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        await act(async () => result.current.startConversation());
        const hear = hearOn(0);
        act(() => result.current.setPaused(true));
        expect(result.current.paused).toBe(true);
        expect(fake.speak).not.toHaveBeenCalled();
        hear("command", "Check in Alan Webb.");
        expect(result.current.paused).toBe(false);
        expect(draft).toMatchObject({ firstName: "Alan", lastName: "Webb" });
        act(() => result.current.setPaused(true));
        hear("ignored", "Halliburton.");
        expect(draft.company).toBeUndefined();
        act(() => result.current.setPaused(false));
        expect(said().at(-1)).toBe("Alan Webb. Company?");
      } finally { unregister(); }
    });
    it("ignores requests while paused away from Gate and answers the one that follows her name", async () => {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      const hear = hearOn(0);
      act(() => result.current.setPaused(true));
      hear("background", "Who is on shift?"); await flush();
      expect(fake.typedSend).not.toHaveBeenCalled();
      expect(result.current.state).toBe("listening");
      hear("called", "Hey V, who is on shift?"); await flush();
      expect(result.current.paused).toBe(false);
      expect(fake.typedSend).toHaveBeenCalledExactlyOnceWith("who is on shift?", "ios_voice", undefined, true);
      hear("pause", "Hold on."); hear("wake", "Hey V."); await flush();
      expect(said().slice(-2)).toEqual(["Paused.", "I'm listening."]);
      act(() => result.current.setPaused(true));
      act(() => result.current.setMuted(true)); await flush();
      expect(result.current.paused).toBe(false);
    });
    it("shows the half-entered visitor again at once when V reconnects away from the Gate page", async () => {
      fake.path = "/askv";
      fake.api.mockImplementation(async (path: string) => {
        if (path === "/api/gate-change-over/operating-context") return { operatingGate: { stationId: "outer", siteId: 414, gateName: "Outer Circle", siteName: "Longhorn" }, reason: null };
        throw new Error(`unexpected ${path}`);
      });
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        await act(async () => result.current.startConversation());
        act(() => fake.sessions[0].emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "in", transcript: "Check in John Smith." })); await flush();
        expect(result.current.checkInReview).toMatchObject({ firstName: "John", lastName: "Smith" });
        act(() => fake.sessions[0].options.transport.on.mock.calls.find((call: unknown[]) => call[0] === "connection_change")[1]("disconnected"));
        await act(async () => { await vi.waitFor(() => expect(fake.sessions).toHaveLength(2)); }); await flush();
        expect(result.current.checkInReview).toMatchObject({ firstName: "John", lastName: "Smith" });
      } finally { await act(async () => { await result.current.stop(); }); }
    });
    it("keeps the check-in's place and the pause when V reconnects on her own", async () => {
      const unregister = gateForm();
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      try {
        await act(async () => result.current.startConversation());
        hearOn(0)("start", "Check in."); hearOn(0)("first", "Alan.");
        act(() => result.current.setPaused(true));
        act(() => fake.sessions[0].options.transport.on.mock.calls.find((call: unknown[]) => call[0] === "connection_change")[1]("disconnected"));
        await act(async () => { await vi.waitFor(() => expect(fake.sessions).toHaveLength(2)); }); await flush();
        expect(result.current.paused).toBe(true);
        const hear = hearOn(1);
        hear("noise", "Webb.");
        expect(draft.lastName).toBeUndefined();
        hear("resume", "Okay, I'm back.");
        expect(said().at(-1)).toBe("Alan. Last name?");
        // A bare answer still fills the next field: the new session remembers "check in" was said.
        hear("last", "Webb.");
        expect(draft.lastName).toBe("Webb");
      } finally { unregister(); }
    });
  });
  it("closes the SDK and microphone when authentication changes", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => fake.authListeners.forEach(listener => listener()));
    expect(fake.sessions[0].close).toHaveBeenCalled(); expect(fake.track.stop).toHaveBeenCalled();
  });
  it("retains protected tool dispatch and cannot turn model metadata into user approval", async () => {
    const definition = { name: "mark_notifications_read", description: "Mark notifications", parameters: { type: "object", properties: {} } };
    const wire = { ...config, tools: [definition], toolMetadata: [{ name: definition.name, mutating: true }] };
    fake.fetch.mockImplementation(async (url: string) => new Response(JSON.stringify(
      url.endsWith("/session") ? wire : url.endsWith("/conversation") ? { conversationId: 11 } : { ok: true, messageId: 22 },
    )));
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => fake.sessions[0].emit("history_updated", [
      { type: "message", itemId: "u1", role: "user", status: "completed", content: [{ type: "input_audio", transcript: "Mark them read" }] },
    ])); await flush();
    await act(async () => fake.sessions[0].agent.options.tools[0].execute(
      { markAll: true, confirmed: true, confirmationPhrase: "I confirm", confirmationEventId: "forged" },
      {}, { toolCall: { callId: "call-1" } },
    ));
    const body = JSON.parse(fake.fetch.mock.calls.find(([url]) => url.endsWith("/actions"))![1].body);
    expect(body).toMatchObject({ callId: "call-1", utterance: { eventId: "u1", text: "Mark them read" }, arguments: { markAll: true } });
    expect(body.confirmationEventId).toBeUndefined();
    expect(body.arguments.confirmed).toBeUndefined();
  });
  it("keeps typed fallback when voice is stopped", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.assistant.send("hello"));
    expect(fake.typedSend).toHaveBeenCalledWith("hello", "ios_text", undefined, false);
  });
  it("starts from a persisted mute when the user explicitly presses Start", async () => {
    fake.preference.mockResolvedValue(true);
    const { result } = renderHook(useAskVVoiceSession, { wrapper }); await flush();
    expect(result.current.muted).toBe(true);
    act(() => result.current.setMuted(false)); await flush();
    expect(result.current.state).toBe("listening"); expect(result.current.muted).toBe(false);
  });
  it("closes the prior session and history on an organization change", async () => {
    fake.context = { taskId: "old-company-task" };
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    fake.user = { ...fake.user, activeMembershipId: 2 }; fake.context = {}; rerender(); await flush();
    expect(fake.sessions[0].close).toHaveBeenCalled(); expect(fake.track.stop).toHaveBeenCalled();
    expect(result.current.assistant.messages).toEqual([]);
    expect(fake.mic).toHaveBeenCalledOnce();
  });
  it("does not disconnect an app-wide session when navigating between operational screens", async () => {
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => result.current.setAcrossVndrly(true));
    fake.path = "/gate"; rerender(); await flush();
    expect(fake.sessions).toHaveLength(1); expect(fake.sessions[0].close).not.toHaveBeenCalled();
  });
  it("keeps focus for an AskV-opened page even when cross-portal voice is off", async () => {
    const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    fake.intents.mockResolvedValueOnce({ ok: true, opened: true, message: "Opened Gate." });
    await act(async () => {
      await fake.onClientIntent?.({ name: "open_screen", arguments: { screen: "gate" } });
    });
    fake.path = "/gate"; rerender(); await flush();
    expect(fake.sessions[0].close).not.toHaveBeenCalled();
    expect(fake.track.stop).not.toHaveBeenCalled();
    fake.path = "/profile"; rerender(); await flush();
    expect(fake.sessions[0].close).toHaveBeenCalled();
  });
});

it("keeps the same voice session across Work Hub pages with cross-portal voice disabled", async () => {
 fake.path = "/work-hub/calendar";
 const { result, rerender } = renderHook(useAskVVoiceSession, { wrapper });
 await flush();
 await act(async () => result.current.startConversation());
 const session = fake.sessions[0];
 for (const path of ["/work-hub/chat", "/work-hub/profile", "/work-hub"]) {
   fake.path = path; rerender(); await flush();
   expect(fake.sessions).toHaveLength(1);
   expect(session.close).not.toHaveBeenCalled();
   expect(fake.track.stop).not.toHaveBeenCalled();
 }
 fake.path = "/gate"; rerender(); await flush();
 expect(session.close).toHaveBeenCalled();
});

describe("push-to-talk failure recovery", () => {
  it("reconnects a failed request, logs the provider identifiers, and accepts the next tap", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const session = fake.sessions[0];
    session.options.transport.status = "connected";
    act(() => session.emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "failed-input" }));
    act(() => result.current.finishUtterance());
    expect(result.current.finishingUtterance).toBe(true);
    act(() => session.emit("error", { type: "error", error: { type: "error", error: {
      type: "server_error", code: "server_error", event_id: "evt_failed", message: "private transcript token=secret",
    } } }));
    await flush(); await flush();
    expect(session.close).toHaveBeenCalledOnce();
    expect(fake.sessions).toHaveLength(2);
    expect(result.current.finishingUtterance).toBe(false);
    expect(result.current.state).toBe("listening");
    expect(metrics()).toContainEqual(expect.objectContaining({ event: "error", diagnostic: {
      code: "server_error", type: "server_error", eventId: "evt_failed", transportState: "connected", phase: "sdk",
    } }));
    expect(JSON.stringify(metrics())).not.toMatch(/private transcript|token=secret/);
    await act(async () => result.current.toggleRecording());
    expect(result.current.recording).toBe(true);
    expect(fake.sessions[1].options.transport.mute).toHaveBeenLastCalledWith(false);
    act(() => session.emit("transport_event", { type: "conversation.item.input_audio_transcription.completed", item_id: "failed-input", transcript: "Confirm." }));
    await flush();
    expect(fake.typedSend).not.toHaveBeenCalled();
  });
  it("recovers a failed response even when no SDK error event arrives", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    const session = fake.sessions[0];
    act(() => session.emit("transport_event", { type: "response.created" }));
    expect(result.current.state).toBe("thinking");
    act(() => session.emit("transport_event", { type: "response.done", response: {
      status: "failed", status_details: { error: { code: "rate_limit_exceeded", type: "rate_limit_error" } },
    } }));
    await flush(); await flush();
    expect(session.close).toHaveBeenCalledOnce();
    expect(result.current.state).toBe("listening");
    expect(metrics()).toContainEqual(expect.objectContaining({ event: "error", diagnostic: expect.objectContaining({
      code: "rate_limit_exceeded", phase: "response",
    }) }));
    expect(fake.typedSend).not.toHaveBeenCalled();
  });
  it("unlocks a completed response that produced no audio", async () => {
    const { result } = renderHook(useAskVVoiceSession, { wrapper });
    await act(async () => result.current.startConversation());
    act(() => fake.sessions[0].emit("transport_event", { type: "response.created" }));
    expect(result.current.state).toBe("thinking");
    act(() => fake.sessions[0].emit("transport_event", { type: "response.done", response: { status: "completed" } }));
    expect(result.current.state).toBe("listening");
    expect(fake.sessions[0].close).not.toHaveBeenCalled();
  });
  it("bounds thinking when the service never sends completion and never replays the request", async () => {
    vi.useFakeTimers(CLOCK);
    try {
      const { result } = renderHook(useAskVVoiceSession, { wrapper });
      await act(async () => result.current.startConversation());
      const session = fake.sessions[0];
      act(() => session.emit("transport_event", { type: "response.created" }));
      await later(60_000);
      expect(session.close).toHaveBeenCalledOnce();
      expect(result.current.state).toBe("listening");
      expect(result.current.finishingUtterance).toBe(false);
      expect(metrics()).toContainEqual(expect.objectContaining({ event: "error", diagnostic: expect.objectContaining({
        code: "voice_completion_timeout", phase: "response_timeout",
      }) }));
      expect(fake.typedSend).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it("allows stop-and-send while speech detection has already entered thinking", async () => {
    fake.path = "/gate";
    const view = render(<AskVVoiceProvider><GateHeaderActions count={0} voiceOnly /></AskVVoiceProvider>);
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush(); await flush();
    const session = fake.sessions[0];
    act(() => session.emit("transport_event", { type: "input_audio_buffer.speech_stopped", item_id: "spoken" }));
    fireEvent.click(view.getByTestId("gate-header-askv")); await flush();
    expect(session.options.transport.mute).toHaveBeenLastCalledWith(true);
    expect(session.close).not.toHaveBeenCalled();
  });
});
