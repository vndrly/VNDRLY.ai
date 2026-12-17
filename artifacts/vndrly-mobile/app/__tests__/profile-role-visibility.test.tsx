import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
vi.mock("@/components/GateWebPage",()=>({default:({path}:any)=><div data-testid="embedded-workflows">{path}</div>}));
vi.mock("expo-file-system",()=>({File:class {},Paths:{cache:"file:///cache"}}));
vi.mock("@/lib/native-document-picker",()=>({getDocumentAsync:vi.fn()}));
vi.mock("@/components/profile/ProfileAttention",()=>({default:({children}:any)=>children}));
vi.mock("@/hooks/use-gate-query", () => ({
  useGateQuery: (path: string) => ({ data: path === "/api/location-consents/me" ? {consents:[]} : path === "/api/personal-agreements" ? mocks.agreements : path === "/api/field/me" ? { firstName: "Test", lastName: "Admin" } : {}, isLoading: false, refetch: vi.fn() }),
}));
vi.mock("@/components/work-hub/NativeRepository", () => ({
  NativeRepository: () => null,
}));
import React from "react";
import { cleanup, render as renderWithoutProviders, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ProfileScreen, { WorkHubProfileCard } from "../(tabs)/profile";
import GateAdminScreen from "../gate-admin";
import { apiFetch } from "@/lib/api";
import CompanyOperationsChoice from "@/components/CompanyOperationsChoice";

const mocks = vi.hoisted(() => ({ push: vi.fn(), partnerOnly: false, agreements: { accepted: [], versions: {}, smsEnrolled: false, workPhoneEnrolled: false, smsPhone: "" } }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => <span /> }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: (key: string) =>
      key === "fleet.agreementEditor" ? "Fleet agreements" : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("expo-router", () => ({ usePathname:()=>"/profile",
  router: { push: mocks.push, replace: vi.fn(), canGoBack: () => false },
  useFocusEffect: () => {},
  useLocalSearchParams: () => ({}),
}));
vi.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: vi.fn(),
  requestBackgroundPermissionsAsync: vi.fn(),
}));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: {
      id: 7,
      role: "admin",
      partnerId: 3,
      vendorId: mocks.partnerOnly ? null : 3,
      username: "test",
      displayName: "Test Admin",
    },
    availableMemberships: [
      { id: 9, role: "admin", orgId: 3, orgName: "Test Company" },
    ],
    activeMembershipId: 9,
    switchContext: vi.fn(),
  }),
}));
vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    text: "black",
    foreground: "black",
    mutedForeground: "gray",
    border: "gray",
    card: "white",
    primary: "green",
  }),
}));
vi.mock("@/lib/api", () => ({
  apiFetch: vi.fn().mockImplementation(async (path: string) => path === "/api/personal-agreements" ? { accepted: [], versions: {}, smsEnrolled: false } : {}),
  logout: vi.fn(),
  updatePreferredLanguage: vi.fn(),
}));
vi.mock("@/lib/locationConsent", () => ({
  hasActiveConsentForThisDevice: vi.fn().mockResolvedValue(false),
  acceptConsent: vi.fn(),
  revokeConsent: vi.fn(),
  setConsentDeclined: vi.fn(),
}));
vi.mock("@/lib/liveLocationReporter", () => ({
  startLiveLocationReporter: vi.fn(),
  stopLiveLocationReporter: vi.fn(),
}));
vi.mock("@/lib/photos", () => ({
  captureAndUploadImage: vi.fn(),
  pickAndUploadImage: vi.fn(),
}));
vi.mock("@/components/work-hub/NativeOperations", () => ({
  default: () => null,
}));
vi.mock("@/components/WorkHubDeviceSettings", () => ({ default: () => null }));
vi.mock("@/lib/ios-page-layout", () => ({ iosPageLayout: true }));
vi.mock("@/components/work-hub/HomeWorkforce", () => ({
  default: ({ admin }: { admin: boolean }) => <h2>{admin ? "Workforce" : "Shifts"}</h2>,
}));
vi.mock("@/components/profile/GateLocationsCard", () => ({
  default: () => null,
}));
vi.mock("@/components/SafetyTrainingBanner", () => ({ default: () => null }));
vi.mock("@/components/AskVVoiceIndicator", () => ({ default: () => null }));
vi.mock("@/components/AskVPttButton", () => ({ default: () => null }));
vi.mock("@/components/BrandTitleRow", () => ({ default: () => null }));
vi.mock("@/components/ProfilePhotoImage", () => ({ default: () => null }));
vi.mock("@/components/ScreenSafeArea", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
vi.mock("@/components/SphereBackButton", () => ({ default: ({accessibilityLabel,onPress}:any) => <button onClick={onPress}>{accessibilityLabel}</button> }));
vi.mock("@/components/work-hub/EmailConnectionWizard", () => ({ default: () => <button>Connect account</button> }));
vi.mock("@/components/profile/ProfileCredentials",()=>({default:({employeeId}:any)=><div data-testid="inline-profile-credentials">{employeeId}</div>}));
vi.mock("@/components/work-hub/CompanyPolicies", () => ({ default: ({children}:any) => children(<button>Company Policies</button>,null) }));
vi.mock("@/components/LayeredPillButton", () => ({
  default: ({
    children,
    onPress,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
  }) => <button onClick={onPress}>{children}</button>,
}));
afterEach(() => {
  cleanup();
  mocks.push.mockReset();
  mocks.partnerOnly = false; mocks.agreements = { accepted: [], versions: {}, smsEnrolled: false, workPhoneEnrolled: false, smsPhone: "" }; vi.mocked(apiFetch).mockClear();
});

it("keeps Profile for account actions without duplicating Fleet operations", () => {
  render(<ProfileScreen />);
  expect(screen.getByText("Test Admin")).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: /Gate administration/i }),
  ).toBeNull();
  expect(screen.queryByRole("button", { name: /Fleet agreement/i })).toBeNull();
});

it("opens the searchable Workflows registry from the legacy native route",()=>{render(<GateAdminScreen/>);expect(screen.getByTestId("embedded-workflows").textContent).toBe("/workflows");});

it("keeps Partner Fleet agreements reachable from Company operations", () => {
  mocks.partnerOnly = true;
  render(<CompanyOperationsChoice />);
  expect(
    screen.getByRole("button", { name: /Fleet agreements/i }),
  ).toBeTruthy();
});

it("allows an enrolled user to change the combined SMS work phone and unsubscribe", async () => {
  mocks.agreements = { accepted: [], versions: {}, smsEnrolled: true, workPhoneEnrolled: true, smsPhone: "+14055550123" };
  render(<ProfileScreen />);
  fireEvent.click(screen.getByRole("button", {name:"Platform Agreements and Settings"}));
  fireEvent.click(screen.getAllByText("SMS Enrollment")[0]);
  const input = screen.getByDisplayValue("(405) 555-0123");
  expect((input as HTMLInputElement).disabled).toBe(false);
  expect(screen.queryByText("Use this as Work Phone")).toBeNull();
  fireEvent.change(input, { target: { value: "4055550124" } });
  fireEvent.click(screen.getByText("Change Number"));
  await screen.findByText(/\(405\) 555-0124 · Saved/);
  expect(apiFetch).toHaveBeenCalledWith("/api/notifications/sms-consent", expect.objectContaining({body: expect.stringContaining('"workPhone":true')}));
  await waitFor(() => expect(screen.getByRole("button", { name: "Unsubscribe" }).getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(screen.getByRole("button", { name: "Unsubscribe" }));
  await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/api/notifications/sms-consent", expect.objectContaining({body: expect.stringContaining('"consent":"no"')})));
});
it("requires the single combined checkbox before initial SMS enrollment", () => {
  render(<ProfileScreen />); fireEvent.click(screen.getByRole("button", {name:"Platform Agreements and Settings"})); fireEvent.click(screen.getAllByText("SMS Enrollment")[0]);
  expect(screen.getByRole("checkbox", {name: "Use this as Work Phone and agree to SMS Enrollment"})).toBeTruthy();
  expect((screen.getByRole("button", {name: "Save"}) as HTMLButtonElement).disabled).toBe(true);
});

it("renders the dashboard identity card without nesting another profile page", () => {
  render(<WorkHubProfileCard />);
  expect(screen.getByText("Profile & Settings")).toBeTruthy();
  expect(screen.getByRole("button", {name:"Connect account"})).toBeTruthy();
  expect(screen.getByRole("button", {name:"Company Policies"})).toBeTruthy();
  expect(screen.getByRole("button", {name:"Platform Agreements and Settings"})).toBeTruthy();
  expect(getComputedStyle(screen.getByTestId("profile-identity-card")).gap).toBe("0px");
  expect(getComputedStyle(screen.getByTestId("profile-user-info")).gap).toBe("0px");
  expect(screen.getByText("Edit Profile & Update Password")).toBeTruthy();
  expect(screen.getByText("My credentials and compliance card")).toBeTruthy();
  expect(screen.queryByText("My Profile")).toBeNull();
  expect(screen.queryByText("Sign out")).toBeNull();
});

function render(ui:React.ReactNode){const client=new QueryClient({defaultOptions:{queries:{retry:false}}});return renderWithoutProviders(ui,{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>});}
