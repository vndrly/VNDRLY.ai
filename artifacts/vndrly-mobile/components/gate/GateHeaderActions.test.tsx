import React, { useEffect } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GateHeaderActions, { GateHeaderActionsProvider, useGateHeaderActions } from "./GateHeaderActions";

const page = vi.hoisted(() => ({ path: "/gate" }));
vi.mock("expo-router", () => ({ usePathname: () => page.path }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#00a8b8" }) }));
const voice = vi.hoisted(() => ({ state: "stopped", muted: false, setMuted: vi.fn(), startConversation: vi.fn(), finishUtterance: vi.fn(), finishingUtterance: false, paused: false, asleep: false, setPaused: vi.fn() }));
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
  fireEvent.click(screen.getByRole("button", { name: "Start AskV" }));
  expect(voice.setMuted).toHaveBeenCalledWith(false);
  expect(voice.startConversation).toHaveBeenCalledOnce();
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Next Steps" }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenNthCalledWith(1);
  fireEvent.click(screen.getByTestId("notification-bell"));
  expect(notifications).toHaveBeenCalledOnce();
  screen.rerender(ui(false));
  expect(screen.queryByRole("button", { name: "Next Steps" })).toBeNull();
});

it("finishes listening at Gate while other pages and thinking retain stop semantics", () => {
  voice.state="listening";
  const view=render(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByRole("button",{name:"Finish speaking to AskV"}));
  expect(voice.finishUtterance).toHaveBeenCalledOnce();
  expect(voice.setMuted).not.toHaveBeenCalled();
  page.path="/shift-notes";view.rerender(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByRole("button",{name:"Stop AskV"}));
  expect(voice.setMuted).toHaveBeenLastCalledWith(true);
  page.path="/gate";voice.state="thinking";view.rerender(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByRole("button",{name:"Stop AskV"}));
  expect(voice.finishUtterance).toHaveBeenCalledOnce();
  expect(voice.setMuted).toHaveBeenCalledTimes(2);
});

it.each([false,true])("resumes the paused Gate header before finishing speech (asleep=%s)", asleep => {
  voice.state="listening";voice.paused=true;voice.asleep=asleep;
  const view=render(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByRole("button",{name:"Resume AskV"}));
  expect(voice.setPaused).toHaveBeenCalledExactlyOnceWith(false);
  expect(voice.setMuted).not.toHaveBeenCalled();
  expect(voice.finishUtterance).not.toHaveBeenCalled();
  voice.paused=false;voice.asleep=false;view.rerender(<GateHeaderActions count={0} voiceOnly />);
  fireEvent.click(view.getByRole("button",{name:"Finish speaking to AskV"}));
  expect(voice.finishUtterance).toHaveBeenCalledOnce();
  expect(voice.setMuted).not.toHaveBeenCalled();
});
