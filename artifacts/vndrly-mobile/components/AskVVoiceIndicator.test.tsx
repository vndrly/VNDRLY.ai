vi.mock("@/components/AskVNavLogo", () => ({default: () => null}));
vi.mock("@/hooks/use-brand", () => ({useBrand: () => ({primary: "blue"})}));
vi.mock("@expo/vector-icons", () => ({Feather: () => null}));
import React from "react";
import { Text } from "react-native";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  appHeader: false,
  navigate: vi.fn(),
  pathname: "/gate",
  setMuted: vi.fn(), toggleRecording: vi.fn(),
  voice: {
    recording: false, finishingUtterance: false, preferencesReady: true,
    state: "stopped",
    muted: false,
  },
}));

vi.mock("@/components/gate/GateHeaderActions", () => ({ useGateHeaderActions: () => env.appHeader ? {} : null }));
vi.mock("@/lib/ios-page-layout", () => ({ iosPageLayout: true }));
vi.mock("expo-router", () => ({
  router: { push: env.navigate },
  usePathname: () => env.pathname,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0, top: 24 }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-askv-voice-session", () => ({
  useAskVVoiceSession: () => ({ ...env.voice, setMuted: env.setMuted, toggleRecording: env.toggleRecording }),
}));
vi.mock("@/components/LayeredPillButton", () => ({
  default: ({ children, color, inactive, onPress, source, testID }: { children: React.ReactNode; color?: string; inactive?: boolean; onPress: () => void; source?: unknown; testID?: string }) => (
    <div data-color={color ?? "brand"} data-inactive={inactive ? "true" : "false"} data-source={String(source ?? "")} data-testid={testID} onClick={onPress}>{children}</div>
  ),
}));

import AskVVoiceIndicator from "./AskVVoiceIndicator";

afterEach(() => {
  cleanup();
  env.appHeader = false;
  env.pathname = "/gate";
  env.voice.state = "stopped"; env.voice.recording = false; env.toggleRecording.mockReset();
  env.voice.muted = false;
  env.navigate.mockReset();
  env.setMuted.mockReset();
});

describe("AskVVoiceIndicator", () => {
  it("moves the AskV voice control into the AskV title row without leaving a duplicate overlay", () => {
    env.pathname = "/askv";

    const globalScreen = render(<AskVVoiceIndicator />);
    expect(globalScreen.queryByTestId("askv-global-status")).toBeNull();
    globalScreen.unmount();

    const inlineScreen = render(<AskVVoiceIndicator inline />);
    expect(inlineScreen.getByTestId("askv-inline-status")).toBeTruthy();
    expect(inlineScreen.getByTestId("askv-global-mute").getAttribute("aria-label")).toBe("Tap to speak to V");
  });

  it("moves the AskV voice control into the Gate header without leaving a duplicate overlay", () => {
    const globalScreen = render(<AskVVoiceIndicator />);
    expect(globalScreen.queryByTestId("askv-global-status")).toBeNull();
    globalScreen.unmount();

    const inlineScreen = render(<AskVVoiceIndicator inline />);
    expect(inlineScreen.getByTestId("askv-inline-status")).toBeTruthy();
    expect(inlineScreen.getByTestId("askv-global-mute").getAttribute("aria-label")).toBe("Tap to speak to V");
    fireEvent.click(inlineScreen.getByTestId("askv-global-mute"));
    expect(env.toggleRecording).toHaveBeenCalled();
  });

  it("uses the shared stop-and-send action while recording", () => {
    env.pathname = "/schedule"; env.voice.state = "listening"; env.voice.recording = true;
    const screen = render(<AskVVoiceIndicator />);
    expect(screen.getByTestId("askv-global-mute").getAttribute("aria-label")).toBe("Stop and send to V");
    fireEvent.click(screen.getByTestId("askv-global-mute"));
    expect(env.toggleRecording).toHaveBeenCalledOnce();
  });

  it("moves the AskV voice control into the dashboard header without leaving a duplicate overlay", () => {
    env.pathname = "/change-over";

    const globalScreen = render(<AskVVoiceIndicator />);
    expect(globalScreen.queryByTestId("askv-global-status")).toBeNull();
    globalScreen.unmount();

    const inlineScreen = render(<AskVVoiceIndicator inline />);
    expect(inlineScreen.getByTestId("askv-inline-status")).toBeTruthy();
    expect(inlineScreen.getByTestId("askv-inline-status").getAttribute("style")).toContain("align-items: flex-end");
    expect(inlineScreen.getByTestId("askv-inline-status").getAttribute("style")).not.toContain("width: 50%");
    fireEvent.click(inlineScreen.getByTestId("askv-global-mute"));
    expect(env.toggleRecording).toHaveBeenCalled();
  });

  it("moves the AskV voice control into Work Hub page headers without leaving a duplicate overlay", () => {
    env.pathname = "/work-hub/activity";
    const globalScreen = render(<AskVVoiceIndicator />);
    expect(globalScreen.queryByTestId("askv-global-status")).toBeNull();
    globalScreen.unmount();
    const inlineScreen = render(<AskVVoiceIndicator inline />);
    expect(inlineScreen.getByTestId("askv-inline-status")).toBeTruthy();
  });

  it.each(["/", "/fleet", "/fleet/run/1", "/fleet-site-activity", "/fleet-support", "/fleet-run/1", "/gate-history", "/notifications", "/gate-notifications", "/notification-preferences", "/gate-notification-preferences", "/profile", "/edit-profile", "/compliance"])("moves the AskV voice control into the %s header without leaving a duplicate overlay", (pathname) => {
    env.pathname = pathname;
    const globalScreen = render(<AskVVoiceIndicator />);
    expect(globalScreen.queryByTestId("askv-global-status")).toBeNull();
    globalScreen.unmount();
    const inlineScreen = render(<AskVVoiceIndicator inline />);
    expect(inlineScreen.getByTestId("askv-inline-status")).toBeTruthy();
  });
});

it("hides the duplicate iOS voice indicator when the app header owns AskV", () => {
  env.appHeader = true;
  const view = render(<AskVVoiceIndicator inline />);
  expect(view.queryByTestId("askv-inline-status")).toBeNull();
});
