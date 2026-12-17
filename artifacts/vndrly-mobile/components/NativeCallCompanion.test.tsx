import React, { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NativeCallCompanionProvider, useNativeCallCompanion } from "./NativeCallCompanion";

const mocks = vi.hoisted(() => ({
  request: vi.fn(), dispose: vi.fn(), ring: vi.fn(), stopRing: vi.fn(),
  user: { id: 7, vendorId: 4, activeMembershipId: 12 } as { id: number; vendorId: number; activeMembershipId: number } | null,
  device: { deviceId: "iphone", connectionId: "test-connection" },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "blue", primaryForeground: "white", card: "black", text: "white", muted: "gray" }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
vi.mock("@/hooks/use-work-hub-device-presence", () => ({ nativeWorkHubDeviceIdentity: async () => mocks.device }));
vi.mock("@/lib/api", () => ({ apiFetch: mocks.request }));
vi.mock("@/lib/notificationSounds", () => ({ startIncomingCallRing: mocks.ring, stopIncomingCallRing: mocks.stopRing }));
vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({}), isAuthScopeCurrent: () => true,
  subscribeUser: () => () => {}, subscribeToken: () => () => {},
}));
vi.mock("@/components/TogglePillButton", () => ({
  default: ({ children, onPress }: { children: React.ReactNode; onPress: () => void }) => <button onClick={onPress}>{children}</button>,
}));
vi.mock("@/components/WorkHubAudioRoom", () => ({
  default: ({ autoStartCall }: { autoStartCall: boolean }) => {
    useEffect(() => () => { mocks.dispose(); }, []);
    return <div>{autoStartCall ? "Audio attached" : "Waiting to join audio"}</div>;
  },
}));

it("keeps the root navigator mounted through sign-in, company changes and sign-out", async () => {
  cleanup();
  const signedIn = {id: 7, vendorId: 4, activeMembershipId: 12};
  mocks.user = null;
  mocks.request.mockResolvedValue([]);
  const mounted = vi.fn(), unmounted = vi.fn();
  function RootNavigator() {
    useEffect(() => {mounted(); return () => unmounted();}, []);
    return <div>Root navigator</div>;
  }
  const client = new QueryClient({defaultOptions: {queries: {retry: false}}});
  const App = () => <QueryClientProvider client={client}><NativeCallCompanionProvider><RootNavigator /></NativeCallCompanionProvider></QueryClientProvider>;
  const view = render(<App />);
  mocks.request.mockClear();
  mocks.user = signedIn;
  view.rerender(<App />);
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
  await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/api/work-hub/calls?filter=live", expect.anything()));
  mocks.user = {...signedIn, activeMembershipId: 13};
  view.rerender(<App />);
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
  mocks.user = null;
  view.rerender(<App />);
  expect(mounted).toHaveBeenCalledTimes(1);
  expect(unmounted).not.toHaveBeenCalled();
  view.unmount();
  mocks.user = signedIn;
});

it("answers on the current iOS screen, renders both caption colors, and keeps the room while the screen changes", async () => {
  const call = { id: "call1", occurrenceId: "room1", callerName: "Jordan", incoming: true };
  let status = "ringing";
  mocks.request.mockImplementation(async (path: string) => {
    if (path.endsWith("?filter=live")) return [{ ...call, status }];
    if (path.endsWith("/respond")) { status = "active"; return { selectedAudioOwner: true }; }
    if (path.endsWith("/catch-up")) return { participationMode: "active" };
    if (path.endsWith("/transcription-state")) return { enabled: true };
    if (path.endsWith("/transcript")) return { segments: [
      { id: "a", speakerUserId: 7, speakerName: "Me", text: "Calendar is open." },
      { id: "b", speakerUserId: 8, speakerName: "Jordan", text: "I can hear you." },
    ] };
    throw new Error("Unexpected request: " + path);
  });
  function Screen() {
    const [page, setPage] = useState("Calendar");
    return <main><h1>{page}</h1><button onClick={() => setPage("Files")}>Open Files</button></main>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NativeCallCompanionProvider><Screen /></NativeCallCompanionProvider></QueryClientProvider>);
  expect(await screen.findByText("Jordan is calling")).toBeTruthy();
  expect(mocks.ring).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Accept" }));
  expect(await screen.findByText("Audio attached")).toBeTruthy();
  expect(mocks.stopRing).toHaveBeenCalled();
  expect(screen.getByRole("heading", { name: "Calendar" })).toBeTruthy();
  const mine = await screen.findByText("Calendar is open.");
  const their = await screen.findByText("I can hear you.");
  expect(mine.parentElement?.style.backgroundColor).toBe("rgb(0, 0, 255)");
  expect(their.parentElement?.style.backgroundColor).toBe("rgb(128, 128, 128)");
  fireEvent.click(screen.getByRole("button", { name: "Open Files" }));
  expect(screen.getByRole("heading", { name: "Files" })).toBeTruthy();
  await waitFor(() => expect(screen.getByText("Audio attached")).toBeTruthy());
  expect(mocks.dispose).not.toHaveBeenCalled();
});

it("rings an outgoing call until it is answered, and stops when another device answers", async () => {
  const outgoing = { id: "out", occurrenceId: "room-out", incoming: false, recipientName: "Riley", callerName: "Me", callerUserId: 7, recipientUserId: 8, status: "ringing", createdAt: "" };
  let live = [outgoing];
  mocks.request.mockImplementation(async (path: string) => {
    if (path.endsWith("?filter=live")) return live;
    if (path.endsWith("/respond")) { live = []; return {}; }
    throw new Error("Unexpected request: " + path);
  });
  function Dial() {
    const phone = useNativeCallCompanion();
    return <button onClick={() => phone?.track(outgoing)}>Dial</button>;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NativeCallCompanionProvider><Dial /></NativeCallCompanionProvider></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Dial" }));
  expect(await screen.findByText("Calling Riley…")).toBeTruthy();
  expect(mocks.ring).toHaveBeenCalled();
  live = [{ ...outgoing, status: "active" }];
  client.setQueryData(["native-live-calls", "7:12:4:"], live);
  expect(await screen.findByText("Audio attached")).toBeTruthy();
  expect(mocks.stopRing).toHaveBeenCalled();

  mocks.ring.mockClear();
  mocks.stopRing.mockClear();
  const incoming = { id: "in", occurrenceId: "room-in", incoming: true, callerName: "Jordan", status: "ringing", callerUserId: 8, recipientUserId: 7, createdAt: "" };
  client.setQueryData(["native-live-calls", "7:12:4:"], [incoming]);
  expect(await screen.findByText("Jordan is calling")).toBeTruthy();
  expect(mocks.ring).toHaveBeenCalled();
  client.setQueryData(["native-live-calls", "7:12:4:"], [{ ...incoming, status: "active" }]);
  await waitFor(() => expect(mocks.stopRing).toHaveBeenCalled());
  expect(screen.queryByText("Jordan is calling")).toBeNull();
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
});
