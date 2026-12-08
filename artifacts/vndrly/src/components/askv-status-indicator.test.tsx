import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { voice, toggleRecording } = vi.hoisted(() => {
 const toggleRecording = vi.fn();
 return {toggleRecording,voice:{state:"idle",recording:false,toggleRecording}};
});
vi.mock("@/hooks/use-askv-voice-session", () => ({useAskVVoiceSession:()=>voice}));
import AskVStatusIndicator from "./askv-status-indicator";
describe("AskV VWin push-to-talk button",()=>{
 beforeEach(()=>{toggleRecording.mockClear();Object.assign(voice,{state:"idle",recording:false});});
 afterEach(cleanup);
 it.each(["idle","connecting","listening","thinking","speaking","stopped","error"])("uses recording, not connection state, for %s",state=>{
 Object.assign(voice,{state});
 const {rerender}=render(<AskVStatusIndicator placement="top-strip"/>);
 const slider=screen.getByRole("button",{name:"Start recording for V"});
 expect(slider.getAttribute("aria-pressed")).toBe("false");
 fireEvent.click(slider);expect(toggleRecording).toHaveBeenCalledTimes(1);
 voice.recording=true;rerender(<AskVStatusIndicator placement="top-strip"/>);
 const sending=screen.getByRole("button",{name:"Send recording to V"});
 expect(sending.getAttribute("aria-pressed")).toBe("true");
 fireEvent.click(sending);expect(toggleRecording).toHaveBeenCalledTimes(2);
 expect(sending.querySelector(".askv-ptt-ring circle")?.getAttribute("stroke-width")).toBe("2");
 expect(sending.querySelector("svg path")?.getAttribute("d")).toBe("M 1,7 V 11 M 5,3 V 15 M 9,6 V 12 M 13,1 V 17 M 17,4 V 14 M 21,7 V 11");
 expect(sending.textContent).toBe("");
 expect(screen.queryByTestId("askv-audio-trace")).toBeNull();
 });
 it("uses the same button in both placements without opening a separate panel",()=>{
 const opened=vi.fn();window.addEventListener("askv:open-panel",opened);
 const {rerender}=render(<AskVStatusIndicator placement="top-strip"/>);
 const classes=screen.getByRole("button").className;
 fireEvent.click(screen.getByRole("button"));expect(opened).not.toHaveBeenCalled();
 rerender(<AskVStatusIndicator/>);expect(screen.getByRole("button").className).toBe(classes);
 window.removeEventListener("askv:open-panel",opened);
 });
});
