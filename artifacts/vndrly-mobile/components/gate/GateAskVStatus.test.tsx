import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GateAskVStatus from "./GateAskVStatus";
import { registerGateVoiceForm } from "@workspace/gate-booth";
vi.mock("expo-router", () => ({ router: {push: vi.fn()} }));
vi.mock("@/lib/api", () => ({getApiBase:()=>"https://example.test"}));
vi.mock("@/lib/askv-client-tools", () => ({openAuthorizedAssistantLink:vi.fn()}));
// Embedded Gate pages must keep the native top readback even with shared guidance registered.
vi.mock("./GateHeaderActions", () => ({ useGateHeaderActions: () => ({ sharedCompanion: true }) }));

vi.mock("@/components/AskVConversation", () => ({ default: ({onClose}: any) => <button onClick={onClose}>Conversation back</button> }));
vi.mock("@/components/DismissibleModal", () => ({ default: ({visible, children}: any) => visible ? <div data-testid="v-dialogue">{children}</div> : null }));
const voice = vi.hoisted(() => ({ recording: true, toggleRecording: vi.fn(), finishingUtterance: false, muted: false, state: "listening", error: null as string | null,
  checkInReview: null as ReturnType<typeof import("@/hooks/use-askv-voice-session").useAskVVoiceSession>["checkInReview"],
  shiftNoteDraft: null as ReturnType<typeof import("@/hooks/use-askv-voice-session").useAskVVoiceSession>["shiftNoteDraft"],
  checkInSaving: false, checkInError: null, confirmCheckIn: vi.fn(), sendShiftNoteText: vi.fn(),
  setMuted: vi.fn(), paused: false, asleep: false, setPaused: vi.fn(), assistant: { streaming: false, send: vi.fn(), messages: [
    { role: "assistant", content: "Review this crossing", pending: false, confirmationReference: "server-confirmation" },
  ] } }));
vi.mock("@/hooks/use-askv-voice-session", () => ({ useAskVVoiceSession: () => voice }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#00a8b8" }) }));
vi.mock("./GateChrome", () => ({ useGateCopy: () => (en: string) => en }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { exists: (key: string) => key.startsWith("askv.") } }) }));
afterEach(cleanup);
it("keeps the full-screen map composer available with voice stopped", () => {
  const previous = { muted: voice.muted, state: voice.state, messages: voice.assistant.messages };
  try {
    voice.muted = true;
    voice.state = "stopped";
    voice.assistant.messages = [];
    voice.assistant.send.mockClear();
    const view = render(<GateAskVStatus gatePage={false} fullscreenDrawer />);
    fireEvent.change(view.getByLabelText("Ask V on this page"), { target: { value: "Show the outer gate" } });
    fireEvent.click(view.getByRole("button", { name: "Send to V" }));
    expect(voice.assistant.send).toHaveBeenCalledWith("Show the outer gate", "ios_text", undefined, true);
  } finally {
    voice.muted = previous.muted;
    voice.state = previous.state;
    voice.assistant.messages = previous.messages;
  }
});
it("shows checkout details in the pane and routes confirmation to checkout", () => {
 const unregister=registerGateVoiceForm({read:()=>({checkoutReview:{firstName:"John",lastName:"Smith",company:"John's Trucking",plateState:"OK",vehiclePlate:"ABC123"}}),saved:()=>{}});
 try {
  const view=render(<GateAskVStatus/>);
  expect(view.getByText("Check out:")).toBeTruthy();
  expect(view.getByText("John Smith")).toBeTruthy();
  expect(view.getByText("John's Trucking")).toBeTruthy();
  expect(view.getByText("OK ABC123")).toBeTruthy();
  fireEvent.click(view.getByText("Confirm?"));
  expect(voice.assistant.send).toHaveBeenCalledWith("Confirm","ios_text","server-confirmation",true);
  expect(voice.confirmCheckIn).not.toHaveBeenCalled();
 }finally{cleanup();unregister();}
});
beforeEach(() => { vi.clearAllMocks(); voice.checkInReview = null; voice.shiftNoteDraft = null; voice.muted = false; voice.paused = false; voice.asleep = false; voice.error = null; voice.checkInSaving = false; voice.checkInError = null; voice.state = "listening"; voice.recording = false; voice.assistant.streaming = false; voice.assistant.messages = [{ role: "assistant", content: "Review this crossing", pending: false, confirmationReference: "server-confirmation" }]; });
it("renders tables and tool-backed comparisons inside the top pane", () => {
 voice.assistant.messages = [{role:"assistant",content:"| Site | Visits |\n| --- | --- |\n| North | 12 |",pending:false,toolCalls:["last_year","ytd"].map((preset,index)=>({name:"query_revenue_summary",input:{preset,breakdown:"site"},output:JSON.stringify({role:"vendor",preset,breakdown:"site",periodLabel:index?"2026 YTD":"2025",rows:[{siteName:"North",amount:index?"20":"10"}]})}))}] as any;
 const view=render(<GateAskVStatus gatePage={false}/>);
 expect(view.getByText(/\| Site \| Visits \|/)).toBeTruthy();
 expect(view.getByTestId("askv-compact-dialogue").style.webkitLineClamp).toBe("4");
});
it("keeps an unfinished check-in visible when capture is muted", () => {
 voice.checkInReview={key:"review",firstName:"Jo",lastName:"Perez",company:"Example",vehiclePlate:"ABC123",plateState:"OK",destinationName:"",destinationNeedsReview:false,details:[],ready:true,savable:true,missing:[]};
 const view=render(<GateAskVStatus/>);
 expect(view.queryByLabelText("Gate details or correction")).toBeNull();
 voice.muted=true; view.rerender(<GateAskVStatus/>);
 expect(view.getByTestId("gate-askv-check-in")).toBeTruthy();
 voice.muted=false; view.rerender(<GateAskVStatus/>);
 expect(view.getByTestId("gate-askv-check-in")).toBeTruthy();
});

it("shows the exact shift note in the top panel and hides generic submit", () => {
  voice.shiftNoteDraft = { text: "Barrier damaged at 5:15", status: "ready" };
  const screen = render(<GateAskVStatus fullscreenDrawer />);
  expect(screen.getByText("Shift note: Barrier damaged at 5:15 Confirm?")).toBeTruthy();
  expect(screen.queryByText("Submit", { exact: true })).toBeNull();
});
it("routes typed shift-note corrections through the same draft flow", () => {
  voice.shiftNoteDraft = { text: "Barrier damaged at 5:15", status: "ready" };
  const screen = render(<GateAskVStatus fullscreenDrawer />);
  fireEvent.change(screen.getByLabelText("Ask V on this page"), { target: { value: "Change 5:15 to 5:50" } });
  fireEvent.click(screen.getByRole("button", { name: "Send to V" }));
  expect(voice.sendShiftNoteText).toHaveBeenCalledWith("Change 5:15 to 5:50");
  expect(voice.assistant.send).not.toHaveBeenCalled();
});
it("keeps a shift-note draft visible during transient voice inactivity", () => {
  voice.shiftNoteDraft = { text: "Barrier damaged at 5:15", status: "ready" };
  voice.state = "stopped";
  const screen = render(<GateAskVStatus />);
  expect(screen.getByText("Shift note: Barrier damaged at 5:15 Confirm?")).toBeTruthy();
});

it("shows the check-in in review order and confirms the displayed draft on tap", () => {
  voice.checkInReview = { key: "review", firstName: "John", lastName: "Elleryk", company: "John's Trucking", vehiclePlate: "ABC123", plateState: "OK", destinationName: "Wildcat 2", destinationNeedsReview: false, details: ["Red truck"], ready: true, savable: true, missing: [] };
  const screen = render(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in").textContent).toBe("Check in:John EllerykJohn's TruckingOK ABC123Confirm?MoreClose");
  fireEvent.click(screen.getByRole("button", { name: "Confirm?" }));
  expect(voice.confirmCheckIn).toHaveBeenCalledExactlyOnceWith("review");
  expect(voice.assistant.send).not.toHaveBeenCalled();
});

it("says what a save now would be flagged for, that it is saving, and why a save failed", () => {
  voice.checkInReview = { key: "review", firstName: "John", lastName: "Smith", company: "", vehiclePlate: "", plateState: "", destinationName: "", destinationNeedsReview: false, details: [], ready: false, savable: true, missing: ["company", "vehiclePlate", "plateState"] };
  const screen = render(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in-status").textContent).toBe("Missing: company, tag, state.");
  // Nothing but the gate holds a save: Confirm is never dimmed for a missing detail.
  fireEvent.click(screen.getByRole("button", { name: "Confirm?" }));
  expect(voice.confirmCheckIn).toHaveBeenCalledExactlyOnceWith("review");
  voice.checkInReview = { ...voice.checkInReview, company: "Halliburton", vehiclePlate: "ABC123", plateState: "TX", ready: true, savable: true, missing: [] };
  screen.rerender(<GateAskVStatus />);
  expect(screen.queryByTestId("gate-askv-check-in-status")).toBeNull();
  voice.checkInSaving = true; screen.rerender(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in-status").textContent).toBe("Saving…");
  voice.checkInSaving = false; voice.checkInError = "Not saved: Your company is not assigned to this site." as any; screen.rerender(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in-status").textContent).toBe("Not saved: Your company is not assigned to this site.");
});

it("names the operator's watch gate when the entry is made away from the Gate page", () => {
  const unregister = registerGateVoiceForm({ read: () => ({ watchForm: true, gateStationName: "Outer Circle" }), saved: () => {} });
  try {
    voice.checkInReview = { key: "review", firstName: "John", lastName: "Smith", company: "Halliburton", vehiclePlate: "ABC123", plateState: "TX", destinationName: "", destinationNeedsReview: false, details: [], ready: true, savable: true, missing: [] };
    const screen = render(<GateAskVStatus gatePage={false} />);
    expect(screen.getByText("Check in at Outer Circle:")).toBeTruthy();
  } finally { unregister(); }
});

it("uses the shared PTT while preserving an unfinished review", () => {
  voice.checkInReview = { key: "review", firstName: "John", lastName: "", company: "", vehiclePlate: "", plateState: "", destinationName: "", destinationNeedsReview: false, details: [], ready: false, savable: true, missing: ["lastName", "company", "vehiclePlate", "plateState"] };
  const screen = render(<GateAskVStatus />);
  fireEvent.click(screen.getByTestId("askv-ptt"));
  expect(voice.toggleRecording).toHaveBeenCalledOnce();
  expect(screen.getByText("John")).toBeTruthy();
  expect(screen.queryByText("Pause")).toBeNull();
  expect(screen.queryByText("Stop V")).toBeNull();
});

it("confirms the server-bound readback", () => {
  const screen = render(<GateAskVStatus />);
  fireEvent.click(screen.getByText("Submit", { exact: true }));
  expect(voice.assistant.send).toHaveBeenCalledWith("Confirmed", "ios_text", "server-confirmation", true);
});

it.each(["listening", "thinking"])("shows %s with the shared controls", state => {
  voice.state = state; voice.recording = state === "listening"; voice.assistant.messages = [];
  const screen = render(<GateAskVStatus />);
  expect(screen.getByText(state === "thinking" ? "V is sending your request" : "V is listening")).toBeTruthy();
  expect(screen.queryByText("Pause")).toBeNull();
  expect(screen.queryByText("Stop V")).toBeNull();
});

it("collapses Close without muting or clearing the conversation", () => {
 const screen = render(<GateAskVStatus pagePath="/gate" />);
 fireEvent.click(screen.getByText("Close"));
 expect(voice.setMuted).not.toHaveBeenCalled();
 screen.rerender(<GateAskVStatus gatePage={false} pagePath="/work-hub/calendar" />);
 expect(screen.getByTestId("gate-askv-status")).toBeTruthy();
 expect(screen.queryByLabelText("Any other details?")).toBeNull();
 expect(screen.getByTestId("askv-ptt")).toBeTruthy();
 expect(voice.assistant.messages[0].content).toBe("Review this crossing");
});
it("stages optional details for a new readback instead of confirming the old draft", async () => {
 const screen = render(<GateAskVStatus fullscreenDrawer />);
 fireEvent.change(screen.getByLabelText("Any other details?"), {target:{value:"Delivering supplies"}});
 fireEvent.click(screen.getByText("Review details"));
 expect(voice.assistant.send).toHaveBeenCalledWith("Update this pending crossing with these additional details: Delivering supplies", "ios_text", undefined, true);
});
it("uses page-neutral wording for a pending action outside Gate", () => {
 const screen = render(<GateAskVStatus gatePage={false} fullscreenDrawer />);
 fireEvent.change(screen.getByLabelText("Any other details?"), {target:{value:"Use the north entrance"}});
 fireEvent.click(screen.getByText("Review details"));
 expect(voice.assistant.send).toHaveBeenCalledWith("Update this pending request with these additional details: Use the north entrance", "ios_text", undefined, true);
 expect(screen.getByTestId("gate-askv-status")).toBeTruthy();
});
it("keeps the idle reserved pane to the logo and PTT row", () => {
 voice.assistant.messages = []; voice.recording = false; voice.state = "stopped";
 const screen = render(<GateAskVStatus gatePage={false} pagePath="/work-hub/calendar" />);
 expect(screen.getByTestId("askv-ptt-row")).toBeTruthy();
 expect(screen.queryByLabelText("Ask V on this page")).toBeNull();
 expect(screen.queryByRole("button", {name: "Send to V"})).toBeNull();
 expect(screen.queryByTestId("askv-compact-dialogue")).toBeNull();
 expect(screen.queryByText("More")).toBeNull();
 expect(screen.queryByText("Close")).toBeNull();
});

it("opens More on the same page and closes without stopping the voice session", () => {
 const screen = render(<GateAskVStatus />);
 const path = window.location.href;
 fireEvent.click(screen.getByText("More"));
 expect(screen.getByTestId("v-dialogue")).toBeTruthy();
 fireEvent.click(screen.getByText("Conversation back"));
 expect(screen.queryByTestId("v-dialogue")).toBeNull();
 expect(window.location.href).toBe(path);
 expect(voice.setMuted).not.toHaveBeenCalled();
});

const blank = { key: "review", firstName: "", lastName: "", company: "", vehiclePlate: "", plateState: "", destinationName: "", destinationNeedsReview: false, details: [], ready: false, savable: true, missing: ["firstName", "lastName", "company", "vehiclePlate", "plateState"] as ("gate" | "firstName" | "lastName" | "company" | "vehiclePlate" | "plateState")[] };
it("shows the entry as soon as check in was said, and nothing for an untouched Gate form", () => {
  voice.checkInReview = blank;
  expect(render(<GateAskVStatus />).queryByTestId("gate-askv-check-in")).toBeNull();
  cleanup();
  const unregister = registerGateVoiceForm({ read: () => ({ silentCheckIn: true }), saved: () => {} });
  try {
    expect(render(<GateAskVStatus />).getByTestId("gate-askv-check-in-status").textContent).toBe("Missing: first name, last name, company, tag, state.");
  } finally { cleanup(); unregister(); }
});
it("says the gate is not chosen, and still lets Confirm ask for it", () => {
  voice.checkInReview = { ...blank, firstName: "John", savable: false, missing: ["gate", "lastName", "company", "vehiclePlate", "plateState"] };
  const screen = render(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in-status").textContent).toBe("Gate not chosen. Missing: last name, company, tag, state.");
  fireEvent.click(screen.getByRole("button", { name: "Confirm?" }));
  expect(voice.confirmCheckIn).toHaveBeenCalledExactlyOnceWith("review");
});
it("retains the dialogue strip while the microphone sleeps after a save", () => {
  voice.checkInReview = { ...blank, firstName: "John" };
  const screen = render(<GateAskVStatus />);
  expect(screen.getByTestId("gate-askv-check-in")).toBeTruthy();
  voice.asleep = true; voice.paused = true; screen.rerender(<GateAskVStatus />);
  expect(screen.queryByTestId("gate-askv-check-in")).toBeNull();
  expect(screen.getByTestId("gate-askv-status")).toBeTruthy();
});
it("says why V did not start, with a way to Settings when the microphone is off", () => {
  voice.state = "error"; voice.assistant.messages = [];
  voice.error = "No connection. Tap AskV to retry.";
  const screen = render(<GateAskVStatus />);
  expect(screen.getByText("No connection. Tap AskV to retry.")).toBeTruthy();
  expect(screen.queryByTestId("gate-askv-open-settings")).toBeNull();
  voice.error = "Failed to fetch"; screen.rerender(<GateAskVStatus />);
  expect(screen.getByText("No connection. Try again.")).toBeTruthy();
  voice.error = "askv.microphoneDenied"; screen.rerender(<GateAskVStatus />);
  expect(screen.getByText("askv.microphoneDenied")).toBeTruthy();
  expect(screen.getByTestId("gate-askv-open-settings")).toBeTruthy();
});


it("keeps the last result after sending and places logo left of PTT at the right edge", () => {
 voice.recording = false; voice.asleep = true; voice.paused = true;
 voice.assistant.messages = [{role: "assistant", content: "Maya Stone is checked in.", pending: false, confirmationReference: ""}];
 const view = render(<GateAskVStatus />);
 const row = view.getByTestId("askv-ptt-row");
 expect(row.style.justifyContent).toBe("space-between");
 expect(row.lastElementChild).toBe(view.getByTestId("askv-ptt"));
 expect(view.getByTestId("askv-compact-dialogue").textContent).toBe("Maya Stone is checked in.");
 expect(view.getByTestId("askv-compact-dialogue").style.webkitLineClamp).toBe("4");
 fireEvent.click(view.getByText("Close"));
 expect(view.getByTestId("askv-compact-dialogue").textContent).toBe("Maya Stone is checked in.");
 expect(view.queryByLabelText("Ask V on this page")).toBeNull();
 fireEvent.click(view.getByText("More"));
 expect(view.getByTestId("v-dialogue")).toBeTruthy();
 expect(voice.setMuted).not.toHaveBeenCalled();
});

it("retains what V heard beside the saved result, and keeps the receipt when collapsed", () => {
 voice.recording=false;voice.asleep=true;voice.paused=false;
 voice.assistant.messages=[{role:"user",content:"Check in Maya Stone",pending:false,confirmationReference:""},{role:"assistant",content:"Maya Stone is checked in.",pending:false,confirmationReference:""}];
 const view=render(<GateAskVStatus/>);
 expect(view.getByTestId("askv-compact-dialogue").textContent).toBe("Check in Maya Stone\nMaya Stone is checked in.");
 fireEvent.click(view.getByText("Close"));
 expect(view.getByTestId("askv-compact-dialogue").textContent).toBe("Maya Stone is checked in.");
});
