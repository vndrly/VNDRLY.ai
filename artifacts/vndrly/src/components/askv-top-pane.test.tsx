import { registerGateVoiceForm, notifyGateVoiceDraftChanged } from "@workspace/gate-booth";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const env = vi.hoisted(() => ({ startHelper: vi.fn(() => true), startVoice: vi.fn(), sendText: vi.fn(), state: "listening", page: "/gate", error: null as string | null, paused: false, asleep: false, recording: false, toggleRecording: vi.fn(), messages: [] as any[], setPaused: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, role: "vendor", vendorRole: "office", vendorId: 22 } }) }));
vi.mock("./next-steps", () => ({ useNextSteps: () => ({ enabled: true, scope: "22:7", count: 0, selected: null, startHelper: env.startHelper }) }));
vi.mock("wouter", () => ({ useLocation: () => [env.page, vi.fn()] }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key, i18n: { language: "en" } }) }));
vi.mock("./askv-status-indicator", () => ({ default: () => <span data-testid="voice-modulator"/> }));
vi.mock("./askv-logo", () => ({ AskVFloatingLauncherMark: () => null, ASKV_LAUNCHER_HEIGHT: 32, ASKV_LAUNCHER_WIDTH: 64 }));
vi.mock("./assistant-panel", () => ({ AssistantPanel: ({open,onOpenChange}: {open:boolean;onOpenChange:(open:boolean)=>void}) => open ? <div data-testid="shared-assistant-panel">Shared conversation<button onClick={()=>onOpenChange(false)}>Close modal</button></div> : null }));
vi.mock("./assistant-markdown", () => ({ AssistantMarkdown: ({ text }: { text: string }) => <p>{text}</p> }));
vi.mock("@/hooks/use-askv-voice-session", () => ({ useAskVVoiceSession: () => ({ recording: env.recording, toggleRecording: env.toggleRecording, state: env.state, error: env.error, paused: env.paused, asleep: env.asleep, setPaused: env.setPaused, focusMode: true, sendText: env.sendText, startConversation: env.startVoice, muted: false, setMuted: vi.fn(), closePanel: vi.fn(), assistant: { messages: env.messages } }) }));
const sampleMessages = [
  { id: "u1", role: "user", content: "Guide this check-in" },
  { id: "a1", role: "assistant", content: "I can guide you", gateWorkflowOffer: { kind: "gate_workflow_offer", companyId: 22, workflowKey: "gate-vehicle-check-in", context: { siteId: 9 } } },
];
import { registerGateHelper } from "@/lib/gate-helper-registry";
import CombinedAskVControl, { AskVCompanion as AskVTopPane } from "./askv-top-pane";
import { FullscreenAskV } from "./gate-map-fullscreen-askv";
import {selectGuidance} from "./guidance-surface";
beforeEach(()=>{env.messages=[...sampleMessages];env.recording=false;env.toggleRecording.mockClear();env.state="listening";env.page="/gate";env.error=null;env.paused=false;env.asleep=false;env.setPaused.mockClear();env.sendText.mockClear();env.startVoice.mockClear();env.startHelper.mockClear();selectGuidance("askv");});
afterEach(()=>{cleanup();window.history.replaceState({},"","/");});
function mountOpen(){const view=render(<><CombinedAskVControl/><AskVTopPane/></>);act(()=>window.dispatchEvent(new Event("vndrly-guidance-askv")));return view;}
it("opens a full-screen map drawer with typing and voice controls while voice is stopped", async () => {
  env.page = "/gate/map";
  env.state = "stopped";
  render(<><AskVTopPane /><FullscreenAskV /></>);
  expect(screen.queryByRole("textbox", { name: "Ask V about the map" })).toBeNull();
  const toggle = screen.getByRole("button", { name: "Open Ask V" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByTestId("voice-modulator")).toBeTruthy();
  fireEvent.change(screen.getByRole("textbox", { name: "Ask V about the map" }), { target: { value: "Show the outer gate" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
  expect(env.sendText).toHaveBeenCalledWith("Show the outer gate");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("textbox", { name: "Ask V about the map" })).toBeNull();
});
it("shows only the requested check-in summary inside the header during voice capture", async () => {
 const unregister=registerGateVoiceForm({read:()=>({silentCheckIn:true,siteLocationId:9,firstName:"Matt",lastName:"Smith",company:"Matt's Trucking",plateState:"OK",vehiclePlate:"ABC123"}),saved:()=>{}});
 try {
  mountOpen();await act(async()=>{});
  const summary=screen.getByTestId("askv-live-check-in");
  expect(screen.getByTestId("askv-pane").contains(summary)).toBe(true);
  for(const text of ["Check in:","Matt Smith","Matt's Trucking","OK ABC123"]) expect(summary.textContent).toContain(text);
  expect(screen.getByRole("button",{name:"MORE"})).toBeTruthy();
  expect(screen.getByTestId("askv-top-reply")).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Confirm?"}));
  expect(env.sendText).toHaveBeenCalledWith("confirm");
 }finally{await act(async()=>unregister());}
});
it("says what is missing without holding Confirm, shows why a save failed, and names the watch gate away from the Gate page", async () => {
 env.page="/work-hub";
 let draft:Record<string,unknown>={watchForm:true,silentCheckIn:true,siteLocationId:414,gateStationId:"outer",gateStationName:"Outer Circle",firstName:"Matt",lastName:"Smith",company:"",plateState:null,vehiclePlate:""};
 const unregister=registerGateVoiceForm({read:()=>({...draft}),saved:()=>{}});
 try {
  const view=mountOpen();await act(async()=>{});
  const summary=()=>screen.getByTestId("askv-live-check-in").textContent;
  for(const text of ["Check in at Outer Circle:","Matt Smith","Missing: company, tag, state."]) expect(summary()).toContain(text);
  // Missing details are flagged on the saved record, never a reason to hold the save.
  const confirm=screen.getByRole("button",{name:"Confirm?"}) as HTMLButtonElement;
  expect(confirm.disabled).toBe(false);
  fireEvent.click(confirm);
  expect(env.sendText).toHaveBeenCalledExactlyOnceWith("confirm");
  draft={...draft,company:"Matt's Trucking",plateState:"OK",vehiclePlate:"ABC123"};
  await act(async()=>notifyGateVoiceDraftChanged());
  for(const text of ["Check in at Outer Circle:","Matt Smith","Matt's Trucking","OK ABC123"]) expect(summary()).toContain(text);
  // Whatever V says about a problem is shown as she said it.
  env.error="Not saved: Your company is not assigned to this site.";
  view.rerender(<><CombinedAskVControl/><AskVTopPane/></>);
  expect(screen.getByTestId("askv-check-in-status").textContent).toBe("Not saved: Your company is not assigned to this site.");
 }finally{await act(async()=>unregister());}
});
it("shows the entry right after “Check in” alone, and says the gate is not chosen when only that holds the save", async () => {
 let draft:Record<string,unknown>={silentCheckIn:true,gateChoices:[{id:"a",name:"East Gate"},{id:"b",name:"West Gate"}],firstName:"",lastName:"",company:"",plateState:null,vehiclePlate:""};
 const unregister=registerGateVoiceForm({read:()=>({...draft}),saved:()=>{}});
 try {
  mountOpen();await act(async()=>{});
  expect(screen.getByTestId("askv-check-in-status").textContent).toBe("Gate not chosen. Missing: first name, last name, company, tag, state.");
  draft={...draft,gateChoices:undefined,siteLocationId:9,gateStationId:"a"};
  await act(async()=>notifyGateVoiceDraftChanged());
  expect(screen.getByTestId("askv-check-in-status").textContent).toBe("Missing: first name, last name, company, tag, state.");
 }finally{await act(async()=>unregister());}
});
it("opens the modal from the logo without starting recording", async () => {
 render(<><CombinedAskVControl/><AskVTopPane/></>);
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 const logo=screen.getByTestId("assistant-launcher");fireEvent.click(logo);
 expect(env.toggleRecording).not.toHaveBeenCalled();
 expect(await screen.findByTestId("shared-assistant-panel")).toBeTruthy();
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Close modal"}));
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 expect(env.messages).toHaveLength(2);
 expect(logo.querySelector(".askv-logo-vocoder")).not.toBeNull();
});
it("shows the pending checkout visitor in the header and confirms through voice", async () => {
 const unregister=registerGateVoiceForm({read:()=>({siteLocationId:9,checkoutReview:{firstName:"John",lastName:"Smith",company:"John's Trucking",plateState:"OK",vehiclePlate:"ABC123"}}),saved:()=>{}});
 try {
  mountOpen();await act(async()=>{});
  const summary=screen.getByTestId("askv-live-check-in");
  for(const text of ["Check out:","John Smith","John's Trucking","OK ABC123"]) expect(summary.textContent).toContain(text);
  fireEvent.click(screen.getByRole("button",{name:"Confirm?"}));
  expect(env.sendText).toHaveBeenCalledWith("confirm");
 }finally{await act(async()=>unregister());}
});
it("renders the interaction inside the existing top AskV pane", () => {
 mountOpen();
 expect(screen.getByTestId("askv-pane").contains(screen.getByTestId("askv-top-conversation"))).toBe(true);
 expect(screen.queryByRole("textbox", { name: "Message AskV" })).toBeNull();
});
it('does not open a shared panel merely because voice is listening',()=>{
 env.messages=[];render(<><CombinedAskVControl/><AskVTopPane/></>);
 expect(screen.queryByTestId('askv-top-conversation')).toBeNull();
});
it('does not start the microphone when a restored Gate check-in form mounts or remounts',async()=>{
 env.messages=[];window.history.replaceState({},'', '/gate');
 const unregister=registerGateVoiceForm({read:()=>({voiceMode:'check-in',firstName:'Saved',vehiclePlate:'TEST123'}),saved:()=>{}});
 try{
  const first = render(<AskVTopPane/>);await act(async()=>{});
  expect(env.startVoice).not.toHaveBeenCalled();
  first.unmount();
  render(<AskVTopPane/>);await act(async()=>{});
  expect(env.startVoice).not.toHaveBeenCalled();
  expect(screen.queryByTestId('askv-top-conversation')).toBeNull();
 }finally{await act(async()=>unregister());window.history.replaceState({},'', '/');}
});
it("opens the modal when returning from Next Steps without repeating the reply in the header",async()=>{
 mountOpen();

 act(()=>selectGuidance("steps"));
 expect(screen.queryByRole('textbox',{name:'Message AskV'})).toBeNull();
 fireEvent.click(screen.getByTestId("assistant-launcher"));
 expect(await screen.findByTestId("shared-assistant-panel")).toBeTruthy();
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 expect(env.messages).toHaveLength(2);
});
it("keeps the launcher and voice modulator inside one positioned control",()=>{
 render(<CombinedAskVControl/>);
 const combined=screen.getByTestId('askv-combined-control');
 expect(combined.contains(screen.getByTestId('assistant-launcher'))).toBe(true);
 expect(combined.contains(screen.getByTestId('voice-modulator'))).toBe(true);
});
it("starts the existing Next Steps helper directly from the spoken reply strip", () => {
  registerGateHelper({ key: "gate-vehicle-check-in", title: "Check in a vehicle", description: "Guide the saved visit", access: "gate", keywords: ["check in"], create: () => null });
  mountOpen();
  expect(env.startHelper).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start guided helper" }));
  expect(env.startHelper).toHaveBeenCalledWith("gate-vehicle-check-in", expect.objectContaining({ siteId: 9 }));
});
it("keeps the operator's current check-in turn visible beside V's reply in Focus mode", () => {
  mountOpen();
  expect(screen.queryByText("Guide this check-in")).toBeNull();
  expect(screen.getByText("I can guide you").textContent).toBe("I can guide you");
});


it("retains focus conversation without starting capture, mirrors edits, and preserves messages when collapsed", async () => {
 window.history.replaceState({}, "", "/gate");
 let draft = {voiceMode:"check-in", firstName:"Alex", vehiclePlate:"TEST123", plateState:"OK"};
 const unregister=registerGateVoiceForm({read:()=>draft,saved:()=>{}});
 const view=mountOpen();
 await act(async()=>{});
 expect(screen.getByTestId("askv-top-conversation")).toBeTruthy();
 expect(env.toggleRecording).not.toHaveBeenCalled();
 expect(screen.getByTestId("askv-live-check-in").textContent).toContain("TEST123");
 expect(env.toggleRecording).not.toHaveBeenCalled();
 await act(async()=>{draft={...draft,vehiclePlate:"EDIT456"};notifyGateVoiceDraftChanged();});
 expect(screen.getByTestId("askv-live-check-in").textContent).toContain("EDIT456");
 fireEvent.click(screen.getByRole("button",{name:"Close AskV"}));
 await act(async()=>{draft={...draft,firstName:"Changed"};notifyGateVoiceDraftChanged();});
 for(const state of ["thinking","speaking","listening"]){env.state=state;view.rerender(<><CombinedAskVControl/><AskVTopPane/></>);expect(screen.queryByTestId("askv-top-conversation")).toBeNull();}
 await act(async()=>unregister());
 expect(screen.queryByTestId("askv-live-check-in")).toBeNull();
 window.history.replaceState({}, "", "/");
});

it("keeps passive native replies quiet and closes the explicitly opened modal on navigation",async()=>{
 env.messages=[];const view=render(<><CombinedAskVControl/><AskVTopPane/></>);
 act(()=>window.dispatchEvent(new CustomEvent("gate-companion-state",{detail:{message:"Native reply"}})));
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 fireEvent.click(screen.getByTestId("assistant-launcher"));
 expect(await screen.findByTestId("shared-assistant-panel")).toBeTruthy();
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 env.page="/gate/map";view.rerender(<><CombinedAskVControl/><AskVTopPane/></>);
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 expect(screen.queryByTestId("shared-assistant-panel")).toBeNull();
});

it("preserves an explicitly opened AskV panel between Work Hub pages", () => {
 env.page = "/work-hub/calendar";
 const view = mountOpen();

 for (const path of ["/work-hub/profile", "/work-hub/chat", "/work-hub"]) {
   env.page = path;
   view.rerender(<><CombinedAskVControl/><AskVTopPane/></>);
   expect(screen.getByTestId("askv-top-conversation")).toBeTruthy();
   expect(screen.queryByRole("textbox", { name: "Message AskV" })).toBeNull();
 }
 fireEvent.click(screen.getByRole("button", { name: "Close AskV" }));
 env.page = "/work-hub/settings";
 view.rerender(<><CombinedAskVControl/><AskVTopPane/></>);
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
});

it("MORE expands the shared AssistantPanel and CLOSE collapses without clearing messages",async()=>{
 mountOpen();
 expect(screen.getByText("I can guide you")).toBeTruthy();
 expect(screen.getByRole("log").classList.contains("askv-four-line-dialogue")).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"MORE"}));
 expect(await screen.findByTestId("shared-assistant-panel")).toBeTruthy();
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Close modal"}));
 expect(screen.queryByTestId("shared-assistant-panel")).toBeNull();
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 expect(env.messages).toHaveLength(2);
});

it("keeps retained conversation hidden until explicitly opened",()=>{
 mountOpen();
 expect(screen.queryByText("Guide this check-in")).toBeNull();
 expect(screen.getByText("I can guide you")).toBeTruthy();
 expect(env.toggleRecording).not.toHaveBeenCalled();
});

it("attaches the dialogue when the authenticated header mounts after the root companion", async () => {
 const view = render(<><AskVTopPane />{false}</>);
 expect(screen.queryByTestId("askv-top-conversation")).toBeNull();
 view.rerender(<><AskVTopPane /><CombinedAskVControl /></>);
 act(()=>window.dispatchEvent(new Event("vndrly-guidance-askv")));
 await waitFor(() => expect(screen.getByTestId("askv-pane").contains(screen.getByTestId("askv-top-conversation"))).toBe(true));
 fireEvent.click(screen.getByRole("button", {name: "MORE"}));
 expect(await screen.findByTestId("shared-assistant-panel")).toBeTruthy();
});

it("opens an Autoflow in the modal and submits its guidance request once", async () => {
  env.sendText.mockResolvedValue(undefined);
  render(<AskVTopPane />);
  act(() => window.dispatchEvent(new CustomEvent("vndrly-guidance-askv", { detail: { modal: true, workflowPrompt: "Guide the saved handoff at gate-1" } })));
  await waitFor(() => expect(screen.getByTestId("shared-assistant-panel")).toBeTruthy());
  expect(env.sendText).toHaveBeenCalledExactlyOnceWith("Guide the saved handoff at gate-1");
});
it("launches an embedded iOS workflow through the existing native V conversation", async () => {
 const postMessage=vi.fn();
 Object.defineProperty(window,"ReactNativeWebView",{configurable:true,value:{postMessage}});
 try{
  render(<AskVTopPane/>);
  act(()=>window.dispatchEvent(new CustomEvent("vndrly-guidance-askv",{detail:{modal:true,workflowPrompt:"Guide the selected workflow"}})));
  await waitFor(()=>expect(postMessage).toHaveBeenCalledOnce());
  expect(JSON.parse(postMessage.mock.calls[0][0])).toMatchObject({type:"gate-companion-send",text:"Guide the selected workflow"});
  expect(env.sendText).not.toHaveBeenCalled();
 }finally{delete (window as Window & {ReactNativeWebView?:unknown}).ReactNativeWebView;}
});
