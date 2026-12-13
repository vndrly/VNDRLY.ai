vi.mock("expo-router",()=>({router:{push:vi.fn()}}));
import { askVWindowClosed, closeAskVWindow } from "@/components/gate/askv-window";
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const voice = vi.hoisted(() => ({recording: false, finishingUtterance: false, state: "stopped", toggleRecording: vi.fn()}));
vi.mock("@/hooks/use-askv-voice-session", () => ({useAskVVoiceSession: () => voice}));
vi.mock("@/hooks/use-brand", () => ({useBrand: () => ({primary: "#00a8b8"})}));
vi.mock("@/components/AskVNavLogo", () => ({default: () => null}));
import AskVPttButton from "./AskVPttButton";
afterEach(() => {cleanup(); voice.recording = false; vi.clearAllMocks();});
it("reserves the scaled PTT footprint so adjacent controls cannot overlap it", () => {
 const view=render(<AskVPttButton scale={1.5} />);
 const button=view.getByTestId("askv-ptt");
 expect(button.style.width).toBe("72px");
 expect(button.style.height).toBe("72px");
 expect(button.style.transform).toBe("");
 expect((button.firstElementChild as HTMLElement).style.transform).toContain("1.5");
 fireEvent.click(button);
 expect(voice.toggleRecording).toHaveBeenCalledOnce();
});
it("uses VWin's exact waveform, sphere inset and active ring without a text label", () => {
 const view = render(<AskVPttButton />);
 const button = view.getByRole("button", {name: "Tap to speak to V"});
 expect(button.style.width).toBe("48px"); expect(button.style.height).toBe("48px");
 expect(view.getByTestId("askv-voice-sphere").style.width).toBe("40px");
 expect(view.getByTestId("askv-voice-sphere").style.left).toBe("4px");
 expect(button.textContent).toBe("");
 const wave = view.getByTestId("askv-voice-waveform");
 expect(wave.style.position).toBe("absolute"); expect(wave.style.left).toBe("13px"); expect(wave.style.top).toBe("15px"); expect(wave.style.zIndex).toBe("1");
 const path = wave.querySelector("path")!;
 expect(path.getAttribute("d")).toBe("M 1,7 V 11 M 5,3 V 15 M 9,6 V 12 M 13,1 V 17 M 17,4 V 14 M 21,7 V 11");
 expect(path.getAttribute("stroke-width")).toBe("1.8"); expect(path.getAttribute("stroke-linecap")).toBe("round");
 expect(view.queryByTestId("askv-voice-ring")).toBeNull();
 fireEvent.click(button); expect(voice.toggleRecording).toHaveBeenCalledOnce();
 voice.recording = true; view.rerender(<AskVPttButton />);
 expect(view.getByRole("button", {name: "Stop and send to V"})).toBeTruthy();
 expect(view.getByTestId("askv-voice-ring").querySelector("circle")?.getAttribute("stroke-width")).toBe("1");
 fireEvent.click(view.getByTestId("askv-ptt")); expect(voice.toggleRecording).toHaveBeenCalledTimes(2);
});

it("keeps the Ask drawer closed until the operator taps PTT", () => {
 closeAskVWindow();
 const view = render(<AskVPttButton />);
 expect(askVWindowClosed()).toBe(true);
 fireEvent.click(view.getByTestId("askv-ptt"));
 expect(askVWindowClosed()).toBe(false);
 expect(voice.toggleRecording).toHaveBeenCalledOnce();
});
