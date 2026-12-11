import React, { useEffect } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GateHeaderActions, { GateHeaderActionsProvider, useGateHeaderActions } from "./GateHeaderActions";

const page = vi.hoisted(() => ({ path: "/gate" }));
vi.mock("expo-router", () => ({ usePathname: () => page.path }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#00a8b8" }) }));
const voice = vi.hoisted(() => ({ recording: false, toggleRecording: vi.fn(), state: "stopped", muted: false, setMuted: vi.fn(), startConversation: vi.fn(), finishUtterance: vi.fn(), finishingUtterance: false, paused: false, asleep: false, setPaused: vi.fn() }));
vi.mock("@/hooks/use-askv-voice-session", () => ({ useAskVVoiceSession: () => voice }));
vi.mock("@/components/AskVNavLogo", () => ({ default: () => null }));
beforeEach(() => { vi.clearAllMocks(); voice.state="stopped";voice.finishingUtterance=false;voice.paused=false;voice.asleep=false;page.path="/gate"; });
afterEach(cleanup);

it("opens guidance on the registered page and clears it when the page leaves", () => {
  const open = vi.fn(), notifications = vi.fn();
  function Page() {
    const header = useGateHeaderActions()!;
    useEffect(() => {
      const unregister = header.register(open);
      header.update({ enabled: true, count: 2, open: false });
      return unregister;
    }, [header.register, header.update]);
    return null;
  }
  const ui = (page: boolean) => <GateHeaderActionsProvider><GateHeaderActions count={4} onNotifications={notifications} />{page && <Page />}</GateHeaderActionsProvider>;
  const screen = render(ui(true));
  expect(screen.queryByTestId("gate-header-askv")).toBeNull();
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Next Steps" }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenNthCalledWith(1);
  expect(screen.queryByTestId("notification-bell")).toBeNull();
  expect(notifications).not.toHaveBeenCalled();
  screen.rerender(ui(false));
  expect(screen.queryByRole("button", { name: "Next Steps" })).toBeNull();
});

it("uses one two-tap action from the logo or PTT on every page", () => {
  const view = render(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getAllByRole("button", { name: "Tap to speak to V" })[0]);
  expect(voice.toggleRecording).toHaveBeenCalledTimes(1);
  voice.recording = true;
  voice.state = "listening";
  page.path = "/shift-notes";
  view.rerender(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByTestId("gate-header-askv"));
  expect(voice.toggleRecording).toHaveBeenCalledTimes(2);
  expect(view.getByTestId("gate-header-askv").getAttribute("aria-label")).toBe("Stop and send to V");
  expect(voice.setMuted).not.toHaveBeenCalled();
  expect(voice.startConversation).not.toHaveBeenCalled();
});

it("disables duplicate sends while committing", () => {
  voice.recording = false; voice.finishingUtterance = true;
  const view = render(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByTestId("gate-header-askv"));
  expect(voice.toggleRecording).not.toHaveBeenCalled();
});

it("keeps logo and PTT only in the fullscreen voice-only header", () => {
 const view = render(<GateHeaderActions count={0} />);
 expect(view.queryByTestId("gate-header-askv")).toBeNull();
 view.rerender(<GateHeaderActions count={0} voiceOnly />);
 expect(view.getByTestId("gate-header-askv")).toBeTruthy();
});
