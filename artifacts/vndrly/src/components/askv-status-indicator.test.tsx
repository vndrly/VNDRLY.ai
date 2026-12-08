import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { voice, toggleRecording } = vi.hoisted(() => {
 const toggleRecording = vi.fn();
 return {toggleRecording,voice:{state:"idle",recording:false,toggleRecording}};
});
vi.mock("@/hooks/use-askv-voice-session", () => ({useAskVVoiceSession:()=>voice}));
import AskVStatusIndicator from "./askv-status-indicator";
describe("AskV push-to-talk switch",()=>{
 beforeEach(()=>{toggleRecording.mockClear();Object.assign(voice,{state:"idle",recording:false});});
 afterEach(cleanup);
 it.each(["idle","connecting","listening","thinking","speaking","stopped","error"])("uses recording, not connection state, for %s",state=>{
 Object.assign(voice,{state});
 const {rerender}=render(<AskVStatusIndicator placement="top-strip"/>);
 const slider=screen.getByRole("switch",{name:"Start recording for V"});
 expect(slider.getAttribute("aria-checked")).toBe("false");
 fireEvent.click(slider);expect(toggleRecording).toHaveBeenCalledTimes(1);
 voice.recording=true;rerender(<AskVStatusIndicator placement="top-strip"/>);
 const sending=screen.getByRole("switch",{name:"Send recording to V"});
 expect(sending.getAttribute("aria-checked")).toBe("true");
 fireEvent.click(sending);expect(toggleRecording).toHaveBeenCalledTimes(2);
 expect(sending.querySelector(".workday-switch-dot")).not.toBeNull();
 expect(screen.queryByTestId("askv-audio-trace")).toBeNull();
 });
 it("uses the same switch in both placements without opening a separate panel",()=>{
 const opened=vi.fn();window.addEventListener("askv:open-panel",opened);
 const {rerender}=render(<AskVStatusIndicator placement="top-strip"/>);
 const classes=screen.getByRole("switch").className;
 fireEvent.click(screen.getByRole("switch"));expect(opened).not.toHaveBeenCalled();
 rerender(<AskVStatusIndicator/>);expect(screen.getByRole("switch").className).toBe(classes);
 window.removeEventListener("askv:open-panel",opened);
 });
});
