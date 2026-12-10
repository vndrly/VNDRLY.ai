import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  act,
  renderHook,
  within,
} from "@testing-library/react";
import {
  catalogPayload,
  monthlyCost,
  subscriptionFields,
  utf8Base64,
  textFromBase64,
} from "./model";
vi.mock("react-native", () => ({
  NativeModules: {},
  NativeEventEmitter: class {},
  Text: ({ children }: any) => <span>{children}</span>,
  View: ({ children }: any) => <div>{children}</div>,
  ScrollView: ({ children }: any) => <div>{children}</div>,
  Pressable: ({children,onPress,accessibilityState,accessibilityLabel,disabled,testID}:any) => <button data-testid={testID} onClick={onPress} aria-label={accessibilityLabel} aria-expanded={accessibilityState?.expanded} disabled={disabled}>{children}</button>,
  TextInput: ({value,onChangeText,accessibilityLabel,placeholder}:any) => <textarea aria-label={accessibilityLabel} value={value ?? ""} placeholder={placeholder} onChange={(event)=>onChangeText?.(event.target.value)} />,
  Image: () => null,
  StyleSheet: { create: (value: any) => value },
}));
const state = vi.hoisted(() => ({
  get: vi.fn(),
  request: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  store: new Map<string, string>(),
  navigate: vi.fn(),
  contextKey: "fixture",
  recoveryKey: "fixture-origin|1|vendor:7|membership:9",
  uuid: vi.fn(),
  pickFile: vi.fn(),
  releaseSelection: vi.fn(),
  cropImage: vi.fn(),
  uploadFile: vi.fn(),
  printDocument: vi.fn(),
  identity: {
    userId: 1,
    role: "vendor",
    vendorId: 7,
    activeMembershipId: 9,
    orgName: "Fixture Company",
    membershipRole: "admin",
    displayName: "Fixture Admin",
  },
}));
vi.mock("../../shared/context", () => ({
  useAdmin: () => ({
    api: state,
    identity: state.identity,
    contextKey: state.contextKey,
    recoveryKey: state.recoveryKey,
    locale: "en",
    brand: { primary: "#3273aa" },
    features: { semanticServiceMarketplaceEnabled: false },
    navigate: state.navigate,
    uploadFile: state.uploadFile,
  }),
  createOperationId: () => state.uuid(),
  secureStore: {
    get: async (key: string) => state.store.get(key) ?? null,
    set: async (key: string, value: string) => {
      state.store.set(key, value);
    },
    remove: async (key: string) => {
      state.store.delete(key);
    },
  },
  pickFile: state.pickFile,
  releaseSelection: state.releaseSelection,
  cropImage: state.cropImage,
  getCurrentLocation: vi.fn(),
  openExternal: vi.fn(),
  saveFile: vi.fn(),
  printDocument: state.printDocument,
  requireHost: () => ({ close: vi.fn() }),
}));
vi.mock("../../shared/ui", () => {
  const container = ({ children, title, testID, actions }: any) => (
    <section data-testid={testID}>
      {title && <h2>{title}</h2>}
      {actions}
      {children}
    </section>
  );
  return {
    Page: container,
    Icon: () => null,
    Card: container,
    Subcard: container,
    Row: container,
    Grid: container,
    Column: container,
    Modal: ({ visible, children, title, actions }: any) =>
      visible ? (
        <section role="dialog">
          <h2>{title}</h2>
          {children}
          {actions}
        </section>
      ) : null,
    TextLine: ({ label, value }: any) => (
      <p>
        {label}: {value}
      </p>
    ),
    Button: ({ children, onPress, disabled, busy }: any) => (
      <button disabled={disabled || busy} onClick={onPress}>
        {children}
      </button>
    ),
    Field: ({ label, value, onChangeText, editable = true }: any) => (
      <label>
        {label}
        <input
          aria-label={label}
          value={value}
          disabled={!editable}
          onChange={(event) => onChangeText(event.target.value)}
        />
      </label>
    ),
    Select: ({ label, value, onChangeValue, options, disabled }: any) => (
      <label>
        {label}
        <select
          aria-label={label}
          value={value}
          disabled={disabled}
          onChange={(event) => onChangeValue(event.target.value)}
        >
          {options.map((row: any) => (
            <option key={row.value} value={row.value}>
              {row.label}
            </option>
          ))}
        </select>
      </label>
    ),
    Check: ({ label, value, onChangeValue, disabled }: any) => (
      <label>
        <input
          type="checkbox"
          checked={value}
          disabled={disabled}
          onChange={(event) => onChangeValue(event.target.checked)}
        />
        {label}
      </label>
    ),
    Notice: ({ children }: any) => <div role="alert">{children}</div>,
    useCardSurfaces: () => ({ card: "#19273baf", record: "#172335af", miniCard: "#172335af", border: "#0fb0c7" }),
    Empty: container,
    Loading: () => <p>Loading</p>,
    Logo: ({ uri }: any) => (uri ? <img src={uri} alt="Company logo" /> : null),
    Divider: () => <hr />,
    Metric: container,
    formatDate: (value: any) => value ?? "—",
    formatMoney: (value: any, currency = "USD") => `${currency} ${value}`,
    formatPhone: (value: any) => value ?? "—",
  };
});
import VendorProfile from "./VendorProfile";
import VendorDashboard from "./VendorDashboard";
import TicketPageStatusCard from "./TicketPageStatusCard";
import SafetyProgramCard from "./SafetyProgramCard";
import HotlistCard from "./HotlistCard";
import RecentActivityCard from "./RecentActivityCard";
import TicketPageTrackingCard from "./TicketPageTrackingCard";
import TicketPageVisitCard from "./TicketPageVisitCard";
import TicketPageProofCard from "./TicketPageProofCard";
import { TicketPageAuditCard, TicketPageLogCard, TicketPageTasksCard } from "./TicketPageRest";
import { TicketPageActionsCard, TicketPageCrewTimeCard, TicketPageFlagCard, TicketPageHeader, TicketPageLaborCard, TicketPageNudgeCard } from "./TicketPageLower";
import TicketDetail from "./TicketDetail";
import { TicketSchedule } from "./ticketCrew";
import { AdminRequestError } from "../../shared/api";
import { clearRemoteCache } from "../../shared/data";
import ServicesRates from "./ServicesRates";
import Employees from "./Employees";
import { MarketplaceCards } from "./marketplace";
import { EmployeeLogin, EmployeeCredentials } from "./employeeProfileDetails";
import {
  EmployeeLicenses,
  OutsideTrainingCredit,
} from "./employeeQualifications";
import { Enrollment } from "./employeeExtras";
import { AdministrativeTeam } from "./employeeMemberships";
import { LogoEditor } from "./profileExtras";
import { useFileSelections } from "./fileSelections";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => {
  clearRemoteCache();
  vi.clearAllMocks();
  state.identity.role = "vendor";
  state.identity.vendorId = 7;
  state.contextKey = "fixture";
  state.recoveryKey = "fixture-origin|1|vendor:7|membership:9";
  state.uuid.mockResolvedValue("10000000-0000-4000-8000-000000000001");
  state.pickFile.mockReset();
  state.cropImage.mockReset();
  state.releaseSelection.mockReset().mockResolvedValue(undefined);
  state.uploadFile.mockReset().mockResolvedValue({});
  state.store.clear();
  state.get.mockImplementation(async (path: string) => {
    if (path === "/api/vendors/7")
      return {
        id: 7,
        name: "Fixture Company",
        logoUrl: "/fixture-logo.png",
        physicalAddress: "123 Fixture Road",
        blurb: "Line one\nLine two",
        contactEmail: "office@example.com",
      };
    if (path.endsWith("/ratings"))
      return {
        average: 4,
        count: 1,
        items: [
          {
            id: 1,
            partnerName: "Fixture Partner",
            rating: 4,
            review: "Clear and reliable",
          },
        ],
      };
    if (path.endsWith("/work-types"))
      return {
        items: [
          {
            id: 4,
            name: "Water Hauling",
            category: "Fleet",
            selected: true,
            unitPrice: "100",
            unit: "per_hour",
            currency: "USD",
            partnerId: 10,
          },
        ],
      };
    if (path.endsWith("/work-type-partners"))
      return {
        partners: [{ id: 10, name: "Fixture Partner" }],
        workTypePartners: [{ workTypeId: 4, partnerId: 10 }],
        partnerWorkTypes: [],
      };
    if (path.includes("implementation-a/subscriptions"))
      return {
        canManage: true,
        subscriptions: [],
        employees: [{ key: "person:11", name: "Fixture Worker" }],
      };
    if (path.includes("/finance?"))
      return { permissions: { administer: false } };
    if (path.includes("/people-access"))
      return { eligibleSites: [{ id: 3, name: "Fixture Site" }], people: [] };
    if (path.includes("staff-profile-actions"))
      return {
        ok: true,
        fingerprint: "fixture-fingerprint",
        vendorId: 7,
        actor: {
          userId: 1,
          role: "vendor",
          vendorId: 7,
          activeMembershipId: 9,
        },
      };
    if (path.includes("company-operations"))
      return { categories: ["field", "fleet", "gate"] };
    if (path.includes("/staff-roles"))
      return {
        version: 1,
        canEdit: true,
        entries: [{ id: "office", label: "Office Staff", group: "Office" }],
      };
    if (path.includes("field-employees") || path.includes("vendor-contacts"))
      return [];
    if (path.includes("/members")) return { members: [] };
    return { items: [], accounts: [] };
  });
  state.put.mockResolvedValue({});
  state.request.mockResolvedValue({});
  state.post.mockResolvedValue({});
  state.patch.mockResolvedValue({});
  state.delete.mockResolvedValue({});
});
describe("native Admin business parity", () => {
  it("renders real profile logo and multiline About Us in the approved card order without writes", async () => {
    render(<VendorProfile />);
    await screen.findByText("Line one Line two", { exact: false });
    expect(screen.getByAltText("Company logo").getAttribute("src")).toBe(
      "/fixture-logo.png",
    );
    const titles = screen
      .getAllByRole("heading")
      .map((node) => node.textContent);
    expect(titles.indexOf("Vendor Information")).toBeLessThan(
      titles.indexOf("Ratings & Reviews"),
    );
    expect(titles.indexOf("Ratings & Reviews")).toBeLessThan(
      titles.indexOf("Services & Pricing (1)"),
    );
    expect(state.patch).not.toHaveBeenCalled();
    expect(state.post).not.toHaveBeenCalled();
  });
  it("saves catalog unit/notes/prices through the current bulk contract", async () => {
    render(<ServicesRates />);
    await screen.findByText("Water Hauling");
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "125.50" },
    });
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Night shift" },
    });
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() =>
      expect(state.put).toHaveBeenCalledWith("/api/vendors/7/work-types", {
        items: [
          {
            workTypeId: 4,
            unitPrice: "125.50",
            unit: "per_hour",
            currency: "USD",
            notes: "Night shift",
          },
        ],
      }),
    );
  });
  it("places subscriptions above Manage Groups and retains immutable uncertain subscription retry", async () => {
    render(<Employees />);
    await screen.findByText("Fixture Company Staffing");
    const subscription = screen.getByTestId("employee-subscriptions"),
      groups = screen.getByTestId("manage-groups");
    expect(
      subscription.compareDocumentPosition(groups) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(screen.getByText("Add subscription"));
    fireEvent.change(screen.getByLabelText("Subscription name"), {
      target: { value: "Field Maps" },
    });
    fireEvent.change(screen.getByLabelText("Assigned employee"), {
      target: { value: "person:11" },
    });
    fireEvent.change(screen.getByLabelText("Cost per billing period"), {
      target: { value: "12.34" },
    });
    state.request.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Save subscription"));
    await screen.findByText("Retry original subscription");
    expect(
      (screen.getByLabelText("Subscription name") as HTMLInputElement).disabled,
    ).toBe(true);
    const original = state.request.mock.calls[0];
    fireEvent.click(screen.getByText("Retry original subscription"));
    await waitFor(() => expect(state.request).toHaveBeenCalledTimes(2));
    expect(state.request.mock.calls[1]).toEqual(original);
    expect(original[2].amountCents).toBe(1234);
    expect(original[2].operationId).toBeTruthy();
  });
  it("unlocks a definitely rejected subscription date for correction and cancellation", async () => {
    render(<Employees />);
    await screen.findByText("Fixture Company Staffing");
    fireEvent.click(screen.getByText("Add subscription"));
    fireEvent.change(screen.getByLabelText("Subscription name"), {
      target: { value: "Field Maps" },
    });
    fireEvent.change(screen.getByLabelText("Assigned employee"), {
      target: { value: "person:11" },
    });
    fireEvent.change(screen.getByLabelText("Cost per billing period"), {
      target: { value: "12.34" },
    });
    fireEvent.change(screen.getByLabelText("Next renewal (YYYY-MM-DD)"), {
      target: { value: "2026-02-30" },
    });
    state.request.mockRejectedValueOnce(
      new AdminRequestError(
        "Check the subscription details and employee.",
        400,
        "subscription.invalid_fields",
      ),
    );
    fireEvent.click(screen.getByText("Save subscription"));
    await screen.findByText("Check the subscription details and employee.");
    expect(
      (screen.getByLabelText("Next renewal (YYYY-MM-DD)") as HTMLInputElement)
        .disabled,
    ).toBe(false);
    fireEvent.change(screen.getByLabelText("Next renewal (YYYY-MM-DD)"), {
      target: { value: "2026-03-01" },
    });
    expect((screen.getByText("Cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(state.request).toHaveBeenCalledTimes(1);
  });
  it("rebases an explicitly rejected subscription version to the canonical record", async () => {
    const read = state.get.getMockImplementation()!;
    let version = 1;
    state.get.mockImplementation(async (path: string) =>
      path === "/api/implementation-a/subscriptions"
        ? {
            canManage: true,
            employees: [{ key: "person:11", name: "Fixture Worker" }],
            subscriptions: [
              {
                id: "subscription-1",
                version,
                name: version === 1 ? "Old Maps" : "Current Maps",
                employeeKey: "person:11",
                amountCents: 1500,
                currency: "USD",
                billingInterval: "month",
                status: "active",
              },
            ],
          }
        : read(path),
    );
    render(<Employees />);
    await screen.findByText("Old Maps");
    fireEvent.click(
      within(screen.getByTestId("employee-subscriptions")).getByText("Edit"),
    );
    version = 2;
    state.request.mockRejectedValueOnce(
      new AdminRequestError(
        "This subscription changed.",
        409,
        "subscription.version_conflict",
      ),
    );
    fireEvent.click(screen.getByText("Save subscription"));
    await screen.findByText(
      "This subscription changed. Review the current details before saving again.",
    );
    expect(
      (screen.getByLabelText("Subscription name") as HTMLInputElement).value,
    ).toBe("Current Maps");
    expect(
      (screen.getByLabelText("Subscription name") as HTMLInputElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByText("Save subscription"));
    await waitFor(() => expect(state.request).toHaveBeenCalledTimes(2));
    expect(state.request.mock.calls[1][2]).toMatchObject({
      expectedVersion: 2,
      name: "Current Maps",
    });
  });
  it("prints ticket lines, selected proof, notes and calculated totals using the native structured schema", async () => {
    ticketFixture("submitted");
    const read = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) =>
      path.endsWith("/note-logs")
        ? [{ content: "Verified pressure", createdAt: "2026-12-06" }]
        : read(path),
    );
    render(<TicketDetail id={44} />);
    await screen.findByText("Recorded fixture labor");
    fireEvent.click(screen.getByText("Print"));
    expect(state.printDocument).toHaveBeenCalledTimes(1);
    const [title, doc] = state.printDocument.mock.calls[0];
    expect(title).toBe("Tracking #44");
    expect(doc.heading).toBe("VNDRLY Tracking #44");
    expect(doc.rows).toEqual([
      ["labor", "Recorded fixture labor", "1", "USD 100.00", "USD 100.00"],
    ]);
    expect(doc.paragraphs).toContain(
      "Field note (2026-12-06): Verified pressure",
    );
    expect(doc.paragraphs.join("\n")).toContain("Submitted proof revision 2");
    expect(doc.paragraphs.join("\n")).toContain("fixture-2");
    expect(doc.totals).toEqual([
      { label: "Subtotal", value: "USD 100.00" },
      { label: "Tax", value: "USD 0.00" },
      { label: "Total", value: "USD 100.00" },
    ]);
    expect(doc).not.toHaveProperty("ticket");
    expect(state.request).not.toHaveBeenCalled();
  });
  it("keeps canonical staff fields locked on an uncertain original operation and does not create another command", async () => {
    render(<Employees />);
    await screen.findByText("Fixture Company Staffing");
    fireEvent.click(screen.getByText("Add Employee"));
    await screen.findByLabelText("First name");
    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Fixture" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Worker" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "worker@example.com" },
    });
    state.post.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Save Profile"));
    await screen.findByText("Retry original employee save");
    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).disabled,
    ).toBe(true);
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(1);
    const original = state.post.mock.calls[0];
    fireEvent.click(screen.getByText("Retry original employee save"));
    await waitFor(() => expect(state.post).toHaveBeenCalledTimes(2));
    expect(state.post.mock.calls[1]).toEqual(original);
    expect(original[0]).toBe("/api/vendors/7/staff-profile-actions");
    expect(original[1].expectedFingerprint).toBe("fixture-fingerprint");
  });
  it("sends marketplace acceptance with retained Idempotency-Key and exact reviewed version", async () => {
    const offer = {
      id: 21,
      version: 3,
      status: "vendor_reviewing",
      expiresAt: "2099-01-01",
      scope: "Fixture service",
      commercialSnapshot: { unitPrice: 100, currency: "USD", unit: "per_hour" },
    };
    const get = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) =>
      path.includes("/job-offers")
        ? path.endsWith("/21")
          ? offer
          : { items: [offer] }
        : get(path),
    );
    render(<MarketplaceCards vendorId={7} />);
    await screen.findByText("Review offer");
    fireEvent.click(screen.getByText("Review offer"));
    await screen.findByText("Confirm Accept");
    state.request.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Confirm Accept"));
    await screen.findByText("Retry original acceptance");
    const original = state.request.mock.calls[0];
    state.request.mockResolvedValueOnce({ ticketId: 99 });
    fireEvent.click(screen.getByText("Retry original acceptance"));
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith("/tickets/99"),
    );
    expect(state.request.mock.calls[1]).toEqual(original);
    expect(original).toEqual([
      "POST",
      "/api/service-marketplace/job-offers/21/accept",
      { version: 3 },
      {
        headers: { "Idempotency-Key": "10000000-0000-4000-8000-000000000001" },
      },
    ]);
  });
  it("keeps vendor dashboard ticket journeys grouped and recent activity linked without writes", async () => {
    const get = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) =>
      path === "/api/dashboard/ticket-journeys"
        ? {
            tickets: [
              {
                id: 33,
                status: "in_progress",
                siteName: "Fixture Well",
                partnerName: "Fixture Partner",
                vendorId: 7,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                paid: false,
              },
            ],
          }
        : path === "/api/dashboard/recent-activity"
          ? [
              {
                id: 44,
                ticketId: 33,
                siteName: "Fixture Well",
                description: "Field work",
                action: "in_progress",
                timestamp: new Date().toISOString(),
              },
            ]
          : path === "/api/onboarding/me"
            ? { progress: { completedAt: "2026-12-06" } }
            : get(path),
    );
    render(<VendorDashboard />);
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(screen.getByText("Vendor Dashboard")).toBeTruthy();
    expect(screen.getByText("Fixture Company Operations")).toBeTruthy();
    expect(screen.getByText("Open tickets")).toBeTruthy();
    expect(screen.getByText("Safety program")).toBeTruthy();
    expect(screen.getByText("Hotlist")).toBeTruthy();
    expect(screen.getByText("Recent Activity")).toBeTruthy();
    expect(screen.queryByText("Vendor Onboarding")).toBeNull();
    const active = await screen.findByRole("button",{name:'Accepted / Working, 1'});
    expect(active.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(active);
    await screen.findByText("#33 · Fixture Well");
    expect(active.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByText("Open Ticket"));
    expect(state.navigate).toHaveBeenCalledWith("/tickets/33");
    expect(state.post).not.toHaveBeenCalled();
    expect(state.request).not.toHaveBeenCalled();
  });

  it("shows the safety program card with V/WIN figures and does not write", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/safety/metrics") {
        return { data: { daysWithoutRecordable: 12, openEventCount: 2, openHipoCount: 1 } };
      }
      if (path === "/api/safety/maturity") return { data: { score: 64, incomplete: true } };
      if (path === "/api/safety/rubric") {
        return {
          data: {
            active: true,
            score: { earnedPoints: 72.5 },
            recommendations: [{ id: "gap", title: "Close the gap", reason: "Training is missing", href: "/safety-rubric", deltaPoints: 3.5, basis: "rubric" }],
          },
        };
      }
      return {};
    });
    render(<SafetyProgramCard />);
    expect(await screen.findByText("Safety program")).toBeTruthy();
    expect(screen.getByText("72.5")).toBeTruthy();
    expect(screen.getByText("Days without recordable")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("Assessment Incomplete")).toBeTruthy();
    expect(screen.getByText("Close the gap")).toBeTruthy();
    expect(screen.getByText("Potential rubric credit after review: +3.50")).toBeTruthy();
    fireEvent.click(screen.getByText("Library"));
    expect(state.navigate).toHaveBeenCalledWith("/work-hub/library");
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows hotlist jobs in branded V/WIN tiles without writing", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/hotlist/jobs") {
        return {
          jobs: [{
            id: 8,
            title: "Haul water",
            partnerName: "Fixture Partner",
            locationAddress: "Fixture Road",
            deadline: "2026-12-20",
            estimatedDurationDays: 2,
            description: "Bring the tank",
            distanceMiles: 14,
            bidCount: 1,
            myTier: "approved",
          }],
          vendor: { operatingRadiusMiles: 50 },
          catalog: { size: 2, filteredCount: 1 },
        };
      }
      return {};
    });
    render(<HotlistCard />);
    expect(await screen.findByText("Hotlist")).toBeTruthy();
    expect(screen.getByText("Haul water")).toBeTruthy();
    expect(screen.getByText("Bring the tank")).toBeTruthy();
    expect(screen.getByText("Show all")).toBeTruthy();
    expect(screen.getByText("Bid")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows recent activity as V/WIN tiles and opens the ticket without writing", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/dashboard/recent-activity") {
        return [{
          id: 44,
          ticketId: 33,
          action: "in_progress",
          siteName: "Fixture Well",
          vendorName: "Fixture Vendor",
          workTypeName: "Hotshot",
          timestamp: "2026-12-08T18:00:00.000Z",
          lifecycleState: "on_site",
          needsAttention: true,
        }];
      }
      return [];
    });
    render(<RecentActivityCard />);
    expect(await screen.findByText("Recent Activity")).toBeTruthy();
    expect(screen.getByText("Tracking #33")).toBeTruthy();
    expect(screen.getByText("Fixture Well | Fixture Vendor")).toBeTruthy();
    expect(screen.getByText("Hotshot")).toBeTruthy();
    expect(screen.getByText("In Progress")).toBeTruthy();
    expect(screen.getByText("On Site")).toBeTruthy();
    expect(screen.getByText("Needs attention")).toBeTruthy();
    fireEvent.click(screen.getByTestId("activity-item-44"));
    expect(state.navigate).toHaveBeenCalledWith("/tickets/33");
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows the ticket page status stepper for the open ticket", async () => {
    state.get.mockImplementation(async (path: string) =>
      path === "/api/tickets/33"
        ? {
            id: 33,
            status: "in_progress",
            lifecycleState: "on_site",
            updatedAt: "2026-12-08T18:00:00.000Z",
            viewerCanFinalizeLabor: false,
          }
        : {},
    );
    render(<TicketPageStatusCard id={33} />);
    expect(await screen.findByText("Ticket status")).toBeTruthy();
    expect(screen.getByText("In Progress")).toBeTruthy();
    expect(screen.getByText("Approval 1")).toBeTruthy();
    expect(screen.getByText("Approval 3")).toBeTruthy();
    expect(screen.getByText("Field phase: on site")).toBeTruthy();
    expect(screen.queryByText("Freeze ticket for review")).toBeNull();
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows tracking details for the open ticket without writing", async () => {
    const started = new Date("2026-12-08T16:00:00.000Z").toISOString();
    const ended = new Date("2026-12-08T17:30:00.000Z").toISOString();
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/33") {
        return {
          id: 33,
          status: "in_progress",
          partnerName: "Fixture Partner",
          siteName: "Fixture Well",
          vendorName: "Fixture Vendor",
          vendorId: 7,
          workTypeName: "Hotshot",
          afe: "AFE-1",
          createdByName: "Ada",
          fieldEmployeeId: 11,
          fieldEmployeeName: "Bo Hands",
          description: "Move the pipe",
          kickbackReason: "Need a photo",
        };
      }
      if (path === "/api/tickets/33/crew-sessions") {
        return [{ employeeId: 11, employeeName: "Bo Hands", checkInAt: started, checkOutAt: ended }];
      }
      if (path === "/api/field-employees?vendorId=7&ticketId=33") {
        return [{ id: 11, vendorId: 7, isActive: true, firstName: "Bo", lastName: "Hands" }];
      }
      return [];
    });
    render(<TicketPageTrackingCard id={33} />);
    expect(await screen.findByText("Tracking Details")).toBeTruthy();
    expect(screen.getByText("Fixture Well")).toBeTruthy();
    expect(screen.getByText("Fixture Partner")).toBeTruthy();
    expect(screen.getByText("AFE-1")).toBeTruthy();
    await waitFor(() => expect(screen.getByLabelText("Field Employee:").textContent).toContain("Bo Hands"));
    await waitFor(() => expect(screen.getByLabelText("Description:")).toHaveProperty("value", "Move the pipe"));
    expect(screen.getByText("Field Employees on Ticket (1):")).toBeTruthy();
    expect(screen.getAllByText("Bo Hands").length).toBeGreaterThan(0);
    expect(screen.getByText("1.50 hrs")).toBeTruthy();
    expect(screen.getByText("Kickback Reason")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows the site visit summary with V/WIN controls and does not write the ticket", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/33/site-visit-summary") {
        return {
          finished: false,
          site: { name: "Fixture Well", latitude: 31.9, longitude: -102.2 },
          timeline: { enRouteAt: "2026-12-08T16:00:00.000Z", arrivedAt: "2026-12-08T16:40:00.000Z", checkInTime: "2026-12-08T16:45:00.000Z", checkOutTime: null },
          route: [{ id: 1, latitude: 31.9, longitude: -102.2, recordedAt: "2026-12-08T16:45:00.000Z" }],
          people: [{
            key: "lead-11",
            role: "lead",
            employeeId: 11,
            employeeName: "Bo Hands",
            checkInAt: "2026-12-08T16:45:00.000Z",
            checkOutAt: null,
            onSiteMinutes: 75,
            travelMinutes: 40,
            checkInLatitude: 31.9,
            checkInLongitude: -102.2,
            checkInDistanceMeters: 12,
            insideGeofence: true,
            replayDate: "2026-12-08",
          }],
          totals: { peopleCount: 1, onSiteCount: 1, totalOnSiteMinutes: 75 },
          roadDistance: { originName: "Fixture Yard", miles: 18.2, reason: null },
          roadRoute: { origin: { name: "Fixture Yard", latitude: 32.1, longitude: -102.4 }, coordinates: [[-102.4, 32.1], [-102.3, 32.0], [-102.2, 31.9]] },
        };
      }
      if (path === "/api/public-config") return {};
      return {};
    });
    render(<TicketPageVisitCard id={33} />);
    expect(await screen.findByText("Site visit summary")).toBeTruthy();
    expect(screen.getByText("On site")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("1h 15m")).toBeTruthy();
    expect(screen.getByText("18.2 mi")).toBeTruthy();
    expect(screen.getByText("Export CSV")).toBeTruthy();
    expect(screen.getByText("Bo Hands")).toBeTruthy();
    expect(await screen.findByText("Map configuration could not be loaded.")).toBeTruthy();
    fireEvent.click(screen.getByTestId("site-visit-person-11"));
    expect(screen.getByText("Route replay")).toBeTruthy();
    expect(screen.getByText("Check-in on map")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
  });

  it("shows the proof-to-pay packet with V/WIN sections and does not write the ticket", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/33") return { status: "in_progress", notes: "Moved the pipe", checkInTime: "2026-12-08T16:45:00.000Z", checkInLatitude: 31.9, checkInLongitude: -102.2, siteLatitude: 31.9, siteLongitude: -102.2 };
      if (path === "/api/tickets/33/line-items") return [{ type: "labor", quantity: "2", unitPrice: "40" }];
      if (path === "/api/tickets/33/note-logs") return [];
      if (path === "/api/tickets/33/proof-submissions") return { jobId: 9, revision: 1, approvedRevision: null, submissions: [{ revision: 1, ticketId: 33, jobId: 9, afe: "AFE-1", submittedAt: "2026-12-08T18:00:00.000Z", digest: "abc", lineItems: [], notes: [], checkIns: [], gps: [] }] };
      if (path === "/api/tickets/33/gate-proof") return { visits: [] };
      return {};
    });
    render(<TicketPageProofCard id={33} />);
    expect(screen.getByText("Proof-to-Pay Packet")).toBeTruthy();
    expect(screen.getByText("GPS / Time")).toBeTruthy();
    expect(screen.getByText("Gate crossing proof")).toBeTruthy();
    expect(await screen.findByText("Submitted proof sheet · Ticket #33")).toBeTruthy();
    expect(screen.getByText("$80.00 captured")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
  });

  it("renders the seven remaining ticket cards and keeps the log composer on the V/WIN field", async () => {
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/33/comments") return [{ id: 1, content: "Moved the pipe", createdByName: "Bo Hands", createdAt: "2026-12-08T18:00:00.000Z" }];
      if (path === "/api/tickets/33") return { status: "in_progress", siteLocationId: 4, afe: "AFE-1" };
      if (path === "/api/tickets/33/line-items") return [{ id: 2, type: "labor", description: "Welding", quantity: "2", unitPrice: "40" }];
      if (path === "/api/tickets/33/transitions") return [{ id: 3, fromStatus: "draft", toStatus: "in_progress", actorName: "Bo Hands", actorRole: "vendor", createdAt: "2026-12-08T16:00:00.000Z" }];
      if (path === "/api/tickets/33/unlocks") return [];
      if (path === "/api/tickets/33/linked-tasks") return [];
      if (path === "/api/tickets/33/crew-tracker") return { crew: [] };
      return {};
    });
    render(<><TicketPageHeader id={33} /><TicketPageLogCard id={33} /><TicketPageAuditCard id={33} /><TicketPageTasksCard id={33} /><TicketPageCrewTimeCard id={33} /><TicketPageLaborCard id={33} /><TicketPageActionsCard id={33} /><TicketPageNudgeCard id={33} /><TicketPageFlagCard id={33} /></>);
    expect(screen.getByLabelText("Back")).toBeTruthy();
    expect(screen.getByText("Ticket# V-00000033")).toBeTruthy();
    expect(screen.getByLabelText("Add a note")).toBeTruthy();
    expect(screen.getByLabelText("Attach photo or document")).toBeTruthy();
    expect(screen.getByLabelText("Post")).toBeTruthy();
    expect(await screen.findByText("Moved the pipe")).toBeTruthy();
    expect(screen.getByText("Audit Trail")).toBeTruthy();
    expect(screen.getByText("Export")).toBeTruthy();
    expect(screen.getByText("Linked tasks")).toBeTruthy();
    expect(screen.getByText("Crew & Time")).toBeTruthy();
    expect(screen.getByText("Parts & Labor")).toBeTruthy();
    expect(screen.getByText("Actions")).toBeTruthy();
    expect(screen.getByText("Safety reports")).toBeTruthy();
    expect(screen.getByText("Changes made to ticket after submission")).toBeTruthy();
    expect(screen.getByText("Workflow nudge")).toBeTruthy();
    expect(screen.getByText("Flag ticket")).toBeTruthy();
    expect(await screen.findByText("Welding")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
  });
  it("creates employee portal login using the actual POST contract without changing an existing password implicitly", async () => {
    state.get.mockResolvedValue({ hasLogin: false, portalLoginEnabled: false });
    render(
      <EmployeeLogin
        employeeId={11}
        email="worker@example.com"
        disabled={false}
      />,
    );
    await screen.findByText("Save Login");
    await waitFor(() => expect(state.get).toHaveBeenCalled());
    fireEvent.click(screen.getByLabelText("Enable web portal and app login"));
    fireEvent.change(screen.getByLabelText("Temporary password"), {
      target: { value: "Fixture-only-123!" },
    });
    fireEvent.click(screen.getByText("Save Login"));
    await waitFor(() =>
      expect(state.post).toHaveBeenCalledWith(
        "/api/field-employees/11/login",
        expect.objectContaining({
          email: "worker@example.com",
          portalLoginEnabled: true,
          password: "Fixture-only-123!",
        }),
      ),
    );
    expect(state.put).not.toHaveBeenCalled();
  });
  it("verifies employee certification using PATCH with preserved saved fields", async () => {
    state.get.mockImplementation(async (path: string) =>
      path.includes("certification-names")
        ? ["PEC"]
        : [
            {
              id: 12,
              name: "PEC",
              issuer: "Fixture Issuer",
              certNumber: "FIX-12",
              issuedDate: "2026-01-01",
              expirationDate: "2027-01-01",
              documentUrl: "/api/storage/fixture",
              documentPath: "/fixture",
              vendorVerified: false,
            },
          ],
    );
    render(<EmployeeCredentials employeeId={11} disabled={false} />);
    await screen.findByText("Verify credential");
    fireEvent.click(screen.getByText("Verify credential"));
    await waitFor(() =>
      expect(state.patch).toHaveBeenCalledWith(
        "/api/field-employees/11/certifications/12",
        expect.objectContaining({
          name: "PEC",
          certNumber: "FIX-12",
          vendorVerified: true,
          documentPath: "/fixture",
        }),
      ),
    );
  });
  it("opens canonical ticket cards and saves a reviewed parts/labor item with the actual string quantity contract", async () => {
    ticketFixture("draft");
    render(<TicketDetail id={44} />);
    await screen.findByText("Tracking Details");
    expect(screen.getByTestId("ticket-proof-packet")).toBeTruthy();
    expect(screen.getByTestId("ticket-visit-summary")).toBeTruthy();
    expect(screen.getByTestId("ticket-crew-time")).toBeTruthy();
    expect(state.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Add line item"));
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "Fixture rental" },
    });
    fireEvent.change(screen.getByLabelText("Quantity"), {
      target: { value: "2.5" },
    });
    fireEvent.change(screen.getByLabelText("Unit price"), {
      target: { value: "100.25" },
    });
    fireEvent.click(screen.getByText("Add Line Item"));
    await waitFor(() =>
      expect(state.post).toHaveBeenCalledWith("/api/tickets/44/line-items", {
        type: "labor",
        description: "Fixture rental",
        quantity: "2.5",
        unitPrice: "100.25",
      }),
    );
  });
  it("allows review only on the selected latest proof revision and sends its revision header", async () => {
    state.identity.role = "admin";
    ticketFixture("submitted");
    render(<TicketDetail id={44} />);
    await screen.findByText("Tracking Details");
    expect(screen.queryByText("Edit Details")).toBeNull();
    const revision = await screen.findByLabelText("Submission revision");
    fireEvent.change(revision, { target: { value: "1" } });
    expect(
      (screen.getByText("Approve Ticket") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(revision, { target: { value: "2" } });
    fireEvent.click(screen.getByText("Approve Ticket"));
    fireEvent.click(screen.getByText("Confirm Approve Ticket"));
    await waitFor(() =>
      expect(state.post).toHaveBeenCalledWith(
        "/api/tickets/44/approve",
        undefined,
        { headers: { "X-Submission-Revision": "2" } },
      ),
    );
  });
  it("retains the exact payment command after uncertain response and verifies the same outcome before unlocking", async () => {
    state.identity.role = "admin";
    const fixture = ticketFixture("approved");
    render(<TicketDetail id={44} />);
    await screen.findByText("Disperse Funds");
    fireEvent.click(screen.getByText("Disperse Funds"));
    fireEvent.change(screen.getByLabelText("Payment reference"), {
      target: { value: "FIXTURE-44" },
    });
    state.post.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Confirm Disperse Funds"));
    await screen.findByText("Retry Original Approval");
    expect(
      (screen.getByLabelText("Payment reference") as HTMLInputElement).disabled,
    ).toBe(true);
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(1);
    const original = state.post.mock.calls[0];
    cleanup();
    state.contextKey = "restarted-payment-host";
    render(<TicketDetail id={44} />);
    await screen.findByText("Retry Original Approval");
    state.post.mockImplementationOnce(async () => {
      fixture.status = "funds_dispersed";
      fixture.paymentReference = "FIXTURE-44";
      return fixture;
    });
    fireEvent.click(screen.getByText("Retry Original Approval"));
    await waitFor(() => expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(0));
    expect(state.post.mock.calls[1]).toEqual(original);
    expect(original[0]).toBe("/api/tickets/44/disperse-funds");
    expect(original[1]).toEqual({
      paymentMethod: "etf",
      paymentReference: "FIXTURE-44",
      note: null,
      paymentReceiptUrl: null,
    });
  });
  it("requires explicit admin confirmation before applying a server-certified scheduling override", async () => {
    state.identity.role = "admin";
    state.get.mockImplementation(async (path: string) =>
      path.endsWith("/schedule")
        ? {
            scheduledStartAt: "2026-12-10T10:00:00.000Z",
            scheduledDurationMinutes: 120,
            foremanUserId: 1,
            crew: [{ employeeId: 11 }],
            warningKinds: ["1h"],
          }
        : path.includes("/certifications")
          ? []
          : {},
    );
    render(
      <TicketSchedule
        visible
        ticket={{ id: 44, siteName: "Fixture Well", vendorId: 7 }}
        employees={[
          {
            id: 11,
            vendorId: 7,
            userId: 1,
            firstName: "Fixture",
            lastName: "Worker",
          },
        ]}
        onClose={vi.fn()}
        onSaved={async () => {}}
      />,
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Duration (hours)") as HTMLInputElement).value,
      ).toBe("2"),
    );
    state.post.mockRejectedValueOnce(
      Object.assign(Error("Required credentials missing"), {
        status: 400,
        details: {
          error: "certifications_blocked",
          blockingCertifications: ["PEC"],
          blockingMissing: [
            {
              employeeId: 11,
              employeeName: "Fixture Worker",
              missing: ["PEC"],
            },
          ],
          canOverride: true,
        },
      }),
    );
    fireEvent.click(screen.getByText("Save Schedule"));
    await screen.findByText("Confirm Admin Certification Override");
    expect(state.post.mock.calls[0][1].overrideBlockingCerts).toBeUndefined();
    expect(state.post.mock.calls[0][1].force).toBe(false);
    state.post.mockResolvedValueOnce({
      certWarnings: [],
      certExpiringSoon: [],
    });
    fireEvent.click(screen.getByText("Confirm Admin Certification Override"));
    await waitFor(() => expect(state.post).toHaveBeenCalledTimes(2));
    expect(state.post.mock.calls[1][1]).toEqual({
      ...state.post.mock.calls[0][1],
      overrideBlockingCerts: true,
    });
  });
  it("never grants vendor users a platform-only certification override even when a response claims it", async () => {
    state.get.mockImplementation(async (path: string) =>
      path.endsWith("/schedule")
        ? {
            scheduledStartAt: "2026-12-10T10:00:00.000Z",
            scheduledDurationMinutes: 120,
            foremanUserId: null,
            crew: [],
            warningKinds: ["1h"],
          }
        : {},
    );
    render(
      <TicketSchedule
        visible
        ticket={{ id: 44, siteName: "Fixture Well", vendorId: 7 }}
        employees={[]}
        onClose={vi.fn()}
        onSaved={async () => {}}
      />,
    );
    await waitFor(() =>
      expect(
        (screen.getByLabelText("Duration (hours)") as HTMLInputElement).value,
      ).toBe("2"),
    );
    state.post.mockRejectedValueOnce(
      Object.assign(Error("Required credentials missing"), {
        status: 400,
        details: {
          error: "certifications_blocked",
          blockingCertifications: ["PEC"],
          blockingMissing: [],
          canOverride: true,
        },
      }),
    );
    fireEvent.click(screen.getByText("Save Schedule"));
    await screen.findByText("Blocking Certifications");
    expect(
      screen.queryByText("Confirm Admin Certification Override"),
    ).toBeNull();
    expect(state.post.mock.calls[0][1].overrideBlockingCerts).toBeUndefined();
  });
  it("resolves retained labor finalization from its canonical receipt before any replay", async () => {
    const fixture = ticketFixture("pending_review"),
      operationId = "10000000-0000-4000-8000-000000000001";
    state.store.set(
      `${state.recoveryKey}:finalize-labor:44`,
      JSON.stringify({ operationId, expectedUpdatedAt: fixture.updatedAt }),
    );
    const get = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) =>
      path.includes("/close/operations/")
        ? {
            receipt: {
              ticketId: 44,
              operationId,
              actorUserId: 1,
              expectedUpdatedAt: fixture.updatedAt,
              updatedAt: "2026-12-06T18:01:00.000Z",
              closedAt: "2026-12-06T18:01:00.000Z",
              closedById: 1,
              autoLaborLineCount: 1,
              status: "applied",
              physicalWorkVerified: false,
              submitted: false,
            },
          }
        : get(path),
    );
    render(<TicketDetail id={44} />);
    await screen.findByText("Check Saved Request");
    fireEvent.click(screen.getByText("Check Saved Request"));
    await screen.findByText("Recorded labor totals saved and frozen.");
    expect(state.post).not.toHaveBeenCalled();
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(0);
  });
  it("saves an employer equipment authorization through the canonical license schema without manufacturing a government license", async () => {
    state.get.mockResolvedValue([]);
    render(<EmployeeLicenses employeeId={11} disabled={false} />);
    fireEvent.click(screen.getByText("Add Record"));
    fireEvent.change(screen.getByLabelText("Record type"), {
      target: { value: "equipment-authorization" },
    });
    fireEvent.change(screen.getByLabelText("Authorizing employer"), {
      target: { value: "Fixture Company" },
    });
    fireEvent.change(
      screen.getByLabelText("Equipment classes / models / capacities"),
      { target: { value: "Fixture forklift" } },
    );
    fireEvent.click(screen.getByText("Save Record"));
    await waitFor(() =>
      expect(state.request).toHaveBeenCalledWith(
        "POST",
        "/api/field-employees/11/licenses",
        expect.objectContaining({
          type: "equipment-authorization",
          issuer: "Fixture Company",
          scope: "Fixture forklift",
          noExpiration: false,
          number: "",
        }),
      ),
    );
  });
  it("records only explicitly selected outside-training topics and review evidence", async () => {
    state.get.mockResolvedValue([
      {
        familyId: "FIX-1",
        title: "Fixture Topic",
        purpose: "Fixture coverage",
        practicalBoundary: "Separate practical authorization",
      },
    ]);
    render(
      <OutsideTrainingCredit
        employeeId={11}
        certificate={{ id: 12 }}
        disabled={false}
        onSaved={async () => {}}
      />,
    );
    fireEvent.click(screen.getByText("Review outside training credit"));
    await screen.findByText("FIX-1 | Fixture Topic");
    fireEvent.click(screen.getByLabelText("Verified complete coverage"));
    fireEvent.change(
      screen.getByLabelText(
        "Evidence reviewed (syllabus, version, and verification source)",
      ),
      { target: { value: "Fixture syllabus and issuer record checked." } },
    );
    fireEvent.click(screen.getByText("Save Review"));
    await waitFor(() =>
      expect(state.put).toHaveBeenCalledWith(
        "/api/field-employees/11/certifications/12/training-credit",
        {
          familyIds: ["FIX-1"],
          reviewNote: "Fixture syllabus and issuer record checked.",
        },
      ),
    );
  });
  it("uses the canonical enrollment email preview without sending an invitation and safely decodes the host HTML envelope", async () => {
    state.get.mockImplementation(async (path: string) =>
      path.includes("/preview?")
        ? {
            base64: utf8Base64(
              "<html><style>hidden-css</style><p>Canonical fixture invitation for José</p><script>never-execute</script></html>",
            ),
            mimeType: "text/html",
          }
        : {
            entries: {
              "person:11": {
                state: "unsent",
                email: "worker@example.com",
                expired: false,
                hasLogin: false,
              },
            },
          },
    );
    render(
      <Enrollment
        vendorId={7}
        personKey="person:11"
        name="José Fixture"
        email="worker@example.com"
      />,
    );
    await screen.findByText("SEND");
    fireEvent.click(screen.getByText("SEND"));
    fireEvent.click(screen.getByText("Preview email"));
    await screen.findByText("Canonical fixture invitation for José");
    expect(screen.queryByText("never-execute")).toBeNull();
    expect(state.post).not.toHaveBeenCalled();
    expect(textFromBase64(utf8Base64("José ✓"))).toBe("José ✓");
  });
  it("polls ticket reads every 30 seconds, stops on 429, and resumes only after manual refresh", async () => {
    const fixture = ticketFixture("draft"),
      get = state.get.getMockImplementation()!;
    let ticketReads = 0,
      rateLimit = true;
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/44") {
        ticketReads++;
        if (ticketReads === 2 && rateLimit)
          throw new AdminRequestError("Slow down", 429);
      }
      return get(path);
    });
    vi.useFakeTimers();
    await act(async () => {
      render(<TicketDetail id={44} />);
    });
    expect(ticketReads).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(ticketReads).toBe(2);
    expect(screen.getByText(/Automatic refresh is paused/)).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90000);
    });
    expect(ticketReads).toBe(2);
    rateLimit = false;
    await act(async () => {
      fireEvent.click(screen.getByText("Refresh", { exact: true }));
    });
    expect(ticketReads).toBe(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(ticketReads).toBe(4);
    expect(state.post).not.toHaveBeenCalled();
  });
  it("keeps draft comments intact and pauses all automatic ticket reads while composing", async () => {
    ticketFixture("draft");
    let reads = 0;
    const get = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) => {
      if (path === "/api/tickets/44") reads++;
      return get(path);
    });
    vi.useFakeTimers();
    await act(async () => {
      render(<TicketDetail id={44} />);
    });
    fireEvent.change(screen.getByLabelText("Comment"), {
      target: { value: "Unsent fixture draft" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60000);
    });
    expect(reads).toBe(1);
    expect((screen.getByLabelText("Comment") as HTMLInputElement).value).toBe(
      "Unsent fixture draft",
    );
    fireEvent.change(screen.getByLabelText("Comment"), {
      target: { value: "" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(reads).toBe(2);
    expect(state.post).not.toHaveBeenCalled();
  });
  it("requires an explicit owner transfer confirmation and prevents self membership removal", async () => {
    state.get.mockResolvedValue({
      ownerUserId: 1,
      members: [
        {
          membershipId: 9,
          userId: 1,
          displayName: "Fixture Owner",
          username: "owner@example.com",
          role: "admin",
        },
        {
          membershipId: 10,
          userId: 2,
          displayName: "Fixture Successor",
          username: "next@example.com",
          role: "admin",
        },
      ],
    });
    render(
      <AdministrativeTeam
        vendorId={7}
        pendingProfiles={[]}
        onEdit={vi.fn()}
        onEditPending={vi.fn()}
        onRemovePending={vi.fn()}
        onAdd={vi.fn()}
      />,
    );
    await screen.findByText("Transfer Ownership");
    const remove = screen.getAllByText(
      "Remove Company Access",
    ) as HTMLButtonElement[];
    expect(remove[0].disabled).toBe(true);
    fireEvent.click(screen.getByText("Transfer Ownership"));
    expect(state.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Confirm Transfer Ownership"));
    await waitFor(() =>
      expect(state.post).toHaveBeenCalledWith(
        "/api/orgs/vendor/7/transfer-ownership",
        { userId: 2, confirmOwnership: true },
      ),
    );
  });
  it("restores an uncertain employee operation across a new host nonce without generating another operation ID", async () => {
    render(<Employees />);
    await screen.findByText("Fixture Company Staffing");
    fireEvent.click(screen.getByText("Add Employee"));
    await screen.findByLabelText("First name");
    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Restart" },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "Fixture" },
    });
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "restart@example.com" },
    });
    state.post.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Save Profile"));
    await screen.findByText("Retry original employee save");
    const original = state.post.mock.calls[0];
    expect(state.uuid).toHaveBeenCalledTimes(1);
    cleanup();
    state.contextKey = "new-host-nonce";
    render(<Employees />);
    await screen.findByText("Fixture Company Staffing");
    fireEvent.click(screen.getByText("Add Employee"));
    await screen.findByText("Retry original employee save");
    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).value,
    ).toBe("Restart");
    expect(
      (screen.getByLabelText("First name") as HTMLInputElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByText("Retry original employee save"));
    await waitFor(() => expect(state.post).toHaveBeenCalledTimes(2));
    expect(state.post.mock.calls[1]).toEqual(original);
    expect(state.uuid).toHaveBeenCalledTimes(1);
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:"))[0]).toBe(
      `${state.recoveryKey}:staff-profile:7`,
    );
  });
  it("recovers the original marketplace acceptance after restart while a different company sees no retained approval", async () => {
    const offer = {
      id: 21,
      version: 3,
      status: "vendor_reviewing",
      expiresAt: "2099-01-01",
      scope: "Fixture service",
      commercialSnapshot: { unitPrice: 100, currency: "USD", unit: "per_hour" },
    };
    const get = state.get.getMockImplementation()!;
    state.get.mockImplementation(async (path: string) =>
      path.includes("/vendors/8/job-offers")
        ? { items: [] }
        : path.includes("/job-offers")
          ? path.endsWith("/21")
            ? offer
            : { items: [offer] }
          : get(path),
    );
    render(<MarketplaceCards vendorId={7} />);
    await screen.findByText("Review offer");
    fireEvent.click(screen.getByText("Review offer"));
    await screen.findByText("Confirm Accept");
    state.request.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Confirm Accept"));
    await screen.findByText("Retry original acceptance");
    const original = state.request.mock.calls[0],
      originalRecovery = state.recoveryKey;
    expect(state.uuid).toHaveBeenCalledTimes(1);
    cleanup();
    state.contextKey = "company-eight-nonce";
    state.identity.vendorId = 8;
    state.recoveryKey = "fixture-origin|1|vendor:8|membership:9";
    render(<MarketplaceCards vendorId={8} />);
    await screen.findByText("No job offers.");
    expect(screen.queryByText("Retry original acceptance")).toBeNull();
    expect(state.request).toHaveBeenCalledTimes(1);
    expect(state.store.has(`${originalRecovery}:marketplace-accept:7`)).toBe(
      true,
    );
    cleanup();
    state.identity.vendorId = 7;
    state.recoveryKey = originalRecovery;
    state.contextKey = "fresh-vendor-seven-nonce";
    render(<MarketplaceCards vendorId={7} />);
    await screen.findByText("Retry original acceptance");
    state.request.mockResolvedValueOnce({ ticketId: 99 });
    fireEvent.click(screen.getByText("Retry original acceptance"));
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith("/tickets/99"),
    );
    expect(state.request.mock.calls[1]).toEqual(original);
    expect(state.uuid).toHaveBeenCalledTimes(1);
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(0);
  });
  it("restores an uncertain accepted-job shift ticket with its exact dates and Idempotency-Key", async () => {
    const offer = {
      id: 21,
      status: "accepted",
      version: 3,
      createdTicketId: 99,
      scope: "Fixture service",
      afeReference: "AFE-FIX",
      scheduledStartAt: "2026-12-10T00:00:00Z",
      scheduledEndAt: "2026-12-11T00:00:00Z",
    };
    state.get.mockImplementation(async (path: string) =>
      path.includes("/vendors/7/job-offers")
        ? { items: [offer] }
        : path.endsWith("/job-offers/21/tickets")
          ? { items: [] }
          : { items: [] },
    );
    render(<MarketplaceCards vendorId={7} />);
    await screen.findByLabelText("Shift start (local date and time)");
    fireEvent.change(
      screen.getByLabelText("Shift start (local date and time)"),
      { target: { value: "2026-12-10T10:00:00Z" } },
    );
    fireEvent.change(screen.getByLabelText("Shift end (local date and time)"), {
      target: { value: "2026-12-10T12:00:00Z" },
    });
    state.request.mockRejectedValueOnce(Error("Network request failed"));
    fireEvent.click(screen.getByText("Create shift ticket"));
    await screen.findByText("Retry original ticket");
    const original = state.request.mock.calls[0];
    cleanup();
    state.contextKey = "restart-shift-nonce";
    render(<MarketplaceCards vendorId={7} />);
    await screen.findByText("Retry original ticket");
    expect(
      (
        screen.getByLabelText(
          "Shift start (local date and time)",
        ) as HTMLInputElement
      ).disabled,
    ).toBe(true);
    state.request.mockResolvedValueOnce({ ticketId: 100 });
    fireEvent.click(screen.getByText("Retry original ticket"));
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith("/tickets/100"),
    );
    expect(state.request.mock.calls[1]).toEqual(original);
    expect(state.uuid).toHaveBeenCalledTimes(1);
    expect([...state.store.keys()].filter(key => !key.startsWith("vwin-card:")).length).toBe(0);
  });
  it("does not consume logo bytes on upload HTTP success when finalization is uncertain; explicit close releases the lease", async () => {
    state.pickFile.mockResolvedValue({
      selectionId: "fixture-file-1",
      name: "fixture.png",
      mimeType: "image/png",
      size: 4,
    });
    state.post.mockImplementation(async (path: string) => {
      if (path.endsWith("/request-url"))
        return {
          uploadURL: "https://fixture.invalid/upload",
          objectPath: "/objects/fixture",
        };
      throw Error("Network request failed");
    });
    render(<LogoEditor vendorId={7} value={{}} onSaved={async () => {}} />);
    fireEvent.click(screen.getByText("Upload company logo"));
    await screen.findByText("Unable to upload the logo. Please try again.");
    expect(state.uploadFile).toHaveBeenCalledTimes(1);
    expect(state.patch).not.toHaveBeenCalled();
    expect(state.releaseSelection).not.toHaveBeenCalled();
    cleanup();
    await waitFor(() =>
      expect(state.releaseSelection).toHaveBeenCalledWith("fixture-file-1"),
    );
  });
  it("releases the logo selection only after upload, finalization, and the vendor update all complete", async () => {
    const events: string[] = [];
    state.pickFile.mockResolvedValue({
      selectionId: "fixture-file-2",
      name: "fixture.png",
      mimeType: "image/png",
      size: 4,
    });
    state.uploadFile.mockImplementation(async () => {
      events.push("upload");
      return {};
    });
    state.post.mockImplementation(async (path: string) => {
      if (path.endsWith("/request-url"))
        return {
          uploadURL: "https://fixture.invalid/upload",
          objectPath: "/objects/fixture",
        };
      events.push("finalize");
      return {};
    });
    state.patch.mockImplementation(async () => {
      events.push("update");
      return {};
    });
    state.releaseSelection.mockImplementation(async () => {
      events.push("release");
    });
    const saved = vi.fn(async () => {});
    render(<LogoEditor vendorId={7} value={{}} onSaved={saved} />);
    fireEvent.click(screen.getByText("Upload company logo"));
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(events).toEqual(["upload", "finalize", "update", "release"]);
    expect(state.releaseSelection).toHaveBeenCalledWith("fixture-file-2");
  });
  it("releases replaced and discarded file selections and rejects a picker that finishes after its form closes", async () => {
    state.pickFile
      .mockResolvedValueOnce({
        selectionId: "one",
        name: "one.png",
        mimeType: "image/png",
        size: 4,
      })
      .mockResolvedValueOnce({
        selectionId: "two",
        name: "two.png",
        mimeType: "image/png",
        size: 4,
      });
    const hook = renderHook(() => useFileSelections());
    await act(async () => {
      await hook.result.current.pick("photo", "image");
    });
    expect(state.releaseSelection).not.toHaveBeenCalled();
    await act(async () => {
      await hook.result.current.pick("photo", "image");
    });
    expect(state.releaseSelection).toHaveBeenCalledWith("one");
    await act(async () => {
      await hook.result.current.clear();
    });
    expect(state.releaseSelection).toHaveBeenCalledWith("two");
    let finish!: (value: any) => void;
    state.pickFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const late = hook.result.current.pick("late", "image");
    hook.unmount();
    finish({
      selectionId: "late",
      name: "late.png",
      mimeType: "image/png",
      size: 4,
    });
    await expect(late).rejects.toThrow("file form closed");
    expect(state.releaseSelection).toHaveBeenCalledWith("late");
  });
  it("preserves partner-scoped catalog updates and exact cents/monthly equivalents", () => {
    expect(
      catalogPayload(
        {
          1: {
            selected: true,
            unitPrice: "",
            unit: "",
            currency: "USD",
            notes: "",
          },
          2: {
            selected: true,
            unitPrice: "25",
            unit: "per_job",
            currency: "USD",
            notes: "",
          },
        },
        [
          { id: 1, partnerId: 10 },
          { id: 2, partnerId: 20 },
        ],
        "10",
      ),
    ).toEqual({
      items: [
        {
          workTypeId: 1,
          unitPrice: null,
          unit: null,
          currency: "USD",
          notes: null,
        },
      ],
      partnerId: 10,
    });
    expect(
      subscriptionFields({
        name: " License ",
        employeeKey: "person:1",
        amount: "0.29",
        currency: "USD",
        billingInterval: "year",
        category: "",
        purpose: "",
        status: "active",
      }).amountCents,
    ).toBe(29);
    expect(
      monthlyCost({
        amountCents: 12000,
        billingInterval: "year",
        status: "active",
      }),
    ).toBe(1000);
    expect(
      monthlyCost({
        amountCents: 12000,
        billingInterval: "year",
        status: "paused",
      }),
    ).toBe(0);
    expect(
      monthlyCost({
        amountCents: 12000,
        billingInterval: "month",
        status: "cancelled",
      }),
    ).toBe(0);
    expect(() =>
      subscriptionFields({
        name: "x",
        employeeKey: "person:1",
        amount: "1.001",
        currency: "USD",
      }),
    ).toThrow();
  });
});

function ticketFixture(status: string) {
  const ticket: any = {
    id: 44,
    siteName: "Fixture Well",
    siteLocationId: 3,
    partnerName: "Fixture Partner",
    partnerId: 10,
    vendorId: 7,
    vendorName: "Fixture Company",
    workTypeId: 4,
    workTypeName: "Fixture Service",
    status,
    lifecycleState: "on_site",
    updatedAt: "2026-12-06T18:00:00.000Z",
    viewerCanDisperseFunds: true,
    description: "Fixture scope",
    notes: "",
    viewerCanFinalizeLabor: false,
  };
  state.get.mockImplementation(async (path: string) => {
    if (path === "/api/tickets/44") return { ...ticket };
    if (path.endsWith("/line-items"))
      return [
        {
          id: 1,
          type: "labor",
          description: "Recorded fixture labor",
          quantity: "1",
          unitPrice: "100",
        },
      ];
    if (path.endsWith("/proof-submissions"))
      return {
        revision: 2,
        approvedRevision: null,
        submissions: [1, 2].map((revision) => ({
          revision,
          ticketId: 44,
          submittedAt: "2026-12-06",
          ticket: {},
          lineItems: [],
          notes: [],
          checkIns: [],
          gps: [],
          digest: `fixture-${revision}`,
        })),
      };
    if (path.endsWith("/site-visit-summary"))
      return { site: null, totals: {}, people: [], route: [] };
    if (path.endsWith("/gate-proof")) return { visits: [] };
    if (path.endsWith("/flag")) return { flagged: false };
    if (path.endsWith("/labor-summary")) return { people: [], totals: {} };
    if (
      path.includes("/field-employees") ||
      path.includes("crew-") ||
      path.endsWith("/comments") ||
      path.endsWith("/comments-participants") ||
      path.endsWith("/note-logs") ||
      path.endsWith("/transitions") ||
      path.endsWith("/unlocks") ||
      path.endsWith("/linked-tasks") ||
      path.endsWith("/nudges")
    )
      return [];
    return {};
  });
  return ticket;
}
