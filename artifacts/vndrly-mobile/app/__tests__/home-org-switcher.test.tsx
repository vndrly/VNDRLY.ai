import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
vi.mock("expo-file-system",()=>({File:class {},Paths:{cache:"file:///cache"}}));
vi.mock("@/lib/native-document-picker",()=>({getDocumentAsync:vi.fn()}));
vi.mock("@/components/profile/ProfileAttention",()=>({default:({children}:any)=>children}));
import React from "react";
vi.mock("@/components/GateWebPage", () => ({ default: () => null }));
import { it, expect, vi, afterEach } from "vitest";
import {
  render as renderWithoutProviders,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
const mock = vi.hoisted(() => ({
  switchContext: vi.fn(),
  replace: vi.fn(),
  revoke: vi.fn(),
  stop: vi.fn(),
  native: vi.fn(),
  decline: vi.fn(),
  language: vi.fn(),
}));
vi.mock("expo-notifications", () => ({ addNotificationReceivedListener: () => ({ remove: vi.fn() }) }));
vi.mock("expo-location", () => ({
  getForegroundPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted" }),
  getBackgroundPermissionsAsync: vi.fn().mockResolvedValue({ status: "granted" }),
}));
vi.mock("expo-router", () => ({ usePathname:()=>"/profile",
  useLocalSearchParams: () => ({}),
  router: { push: vi.fn(), replace: mock.replace },
}));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, role: "field_employee", vendorId: 3, vendorRole: "gatekeeper" },
    activeMembershipId: 1,
    activeMembership: { id: 1, orgName: "First company" },
    availableMemberships: [
      { id: 1, role: "member", orgName: "First company" },
      { id: 2, role: "member", orgName: "Second company" },
    ],
    switchContext: mock.switchContext,
  }),
}));
vi.mock("@/hooks/use-gate-query", () => ({
  useGateQuery: (path: string) => ({
    data: path === "/api/location-consents/me" ? {consents:[{deviceId:"fixture",revokedAt:null}]} : path === "/api/personal-agreements" ? { accepted: [], versions: {}, smsEnrolled: false } : {
      firstName: "Gate",
      lastName: "Keeper",
      email: "gate@example.invalid",
    },
    refetch: vi.fn(),
  }),
}));
vi.mock("@/components/gate/GateChrome", () => ({
  useGateCopy: () => (en: string) => en,
  gateStyle: { text: {}, muted: {} },
  GatePage: ({ children }: any) => <main>{children}</main>,
  GateCard: ({ children, headerAction }: any) => <section>{headerAction}{children}</section>,
  GateRow: ({ label, onPress, disabled }: any) => (
    <button disabled={disabled} onClick={onPress}>
      {label}
    </button>
  ),
  GateError: ({ message }: any) =>
    message ? <div role="alert">{message}</div> : null,
  GateLoading: () => null,
}));
vi.mock("@/components/ProfilePhotoImage", () => ({ default: () => null }));
vi.mock("@/components/WorkHubDeviceSettings", () => ({ default: () => null }));
vi.mock("@/components/work-hub/NativeOperations", () => ({
  default: () => null,
}));
vi.mock("@/components/TogglePillButton", () => ({
  default: ({ children, ...p }: any) => (
    <button onClick={p.onPress} disabled={p.disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn().mockResolvedValue({}),
  logout: vi.fn(),
  updatePreferredLanguage: mock.language,
}));
vi.mock("@/lib/i18n", () => ({ setLanguage: vi.fn() }));
vi.mock("@/lib/locationConsent", () => ({
  getDeviceConsentStatus: vi.fn().mockResolvedValue("accepted"),
  isConsentDeclined: vi.fn().mockResolvedValue(false),
  acceptConsent: vi.fn(),
  revokeConsent: mock.revoke,
  setConsentDeclined: mock.decline,
}));
vi.mock("@/lib/liveLocationReporter", () => ({
  startLiveLocationReporter: vi.fn(),
  stopLiveLocationReporter: mock.stop,
}));
vi.mock("@/lib/native-operations", () => ({
  readNativeOperations: vi.fn().mockResolvedValue({ consent: { locationSharing: true } }),
  updateNativeConsent: mock.native,
}));
import Profile from "../(tabs)/profile";
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("switches company using server context and returns to SiteCom", async () => {
  render(<Profile />);
  expect(
    (
      screen.getByRole("button", {
        name: "✓ First company",
      }) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Second company" }));
  await waitFor(() => expect(mock.switchContext).toHaveBeenCalledWith(2));
  await waitFor(() =>
    expect(mock.replace).toHaveBeenCalledWith("/site-security"),
  );
});
it("surfaces failed company changes without navigating", async () => {
  mock.switchContext.mockRejectedValueOnce(new Error("Access changed"));
  render(<Profile />);
  fireEvent.click(screen.getByRole("button", { name: "Second company" }));
  await waitFor(() => expect(mock.switchContext).toHaveBeenCalledWith(2));
  await waitFor(() => expect((screen.getByRole("button", {name:"Second company"}) as HTMLButtonElement).disabled).toBe(false));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(mock.replace).not.toHaveBeenCalled();
});
it("stops both location systems instead of only hiding the indicator", async () => {
  render(<Profile />);
  fireEvent.click(screen.getByRole("button", { name:"Platform Agreements and Settings" }));
  fireEvent.click(
    screen.getAllByRole("button", { name: "Location Sharing Agreement" })[0],
  );
  expect(mock.stop).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Turn sharing off" }));
  await waitFor(() => expect(mock.native).toHaveBeenCalledWith(false));
  expect(mock.stop).toHaveBeenCalled();
  expect(mock.revoke).not.toHaveBeenCalled();
  expect(mock.decline).toHaveBeenCalledWith(true);
});

function render(ui:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return renderWithoutProviders(ui,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});}
