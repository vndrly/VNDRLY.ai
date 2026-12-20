import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import type { VendorOperatingAnalytics } from "@workspace/api-zod";
import VendorAnalytics from "./vendor-operating-analytics";
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { userId: 1, activeMembershipId: 2, role: "admin" },
  }),
}));
vi.mock("@workspace/api-client-react", () => ({
  useGetVendor: () => ({ data: { name: "GateGo" } }),
  getGetVendorQueryKey: () => ["vendor"],
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));
vi.mock("@/components/page-back-button", () => ({ default: () => null }));
vi.mock("recharts", () => ({
  ResponsiveContainer: () => null,
  BarChart: () => null,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Legend: () => null,
}));
const fixture = (): VendorOperatingAnalytics => ({
  asOf: "2026-12-06T12:00:00Z",
  period: { days: 90, from: "2026-09-07T12:00:00Z", tickets: 176 },
  queue: {
    awaitingAcceptance: 0,
    ready: 85,
    working: 0,
    review: { count: 88, amount: 56100 },
    corrections: { count: 1, amount: 0 },
    approved: { count: 0, amount: 0 },
    reviewOlder7Days: 88,
  },
  cash: {
    open: 54118.08,
    overdue: 54118.08,
    overdueCount: 4,
    missingDueDateCount: 0,
    paidInPeriod: 4659.2,
    paidInvoiceCount: 1,
    buckets: [{ label: "Current", amount: 0 }],
  },
  delivery: {
    closedTickets: 7,
    recordedHours: 0,
    completedSessions: 0,
    invalidSessions: 0,
    activePeople: 0,
    gpsObserved: 0,
    gpsEligible: 176,
    reviewedTickets: 0,
    returnedTickets: 0,
    firstPassRate: null,
  },
  coverage: {
    totalTickets: 176,
    pricedTickets: 3,
    ticketsWithSessions: 0,
    ticketsWithHistory: 167,
    scheduledTickets: 162,
    validGps: 0,
    activeSites: 3,
  },
  attention: [
    {
      kind: "invoice",
      id: 9,
      label: "INV-9",
      customer: "GasGo",
      ageDays: 31,
      amount: 500,
      dated: true,
    },
  ],
  trend: [{ month: "2026-10", tickets: 88, closed: 7 }],
  customers: [
    { id: 614, name: "GasGo", tickets: 176, charges: 56100, review: 88 },
  ],
  sites: [
    { id: 399, name: "Antelope Draw", tickets: 61, charges: 22000, review: 29 },
  ],
  services: [{ name: "Gatekeeping", tickets: 176, charges: 56100 }],
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function mount(data = fixture()) {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => data });
  vi.stubGlobal("fetch", fetcher);
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 } },
        })
      }
    >
      <VendorAnalytics vendorId={1115} />
    </QueryClientProvider>,
  );
  return fetcher;
}
it("shows actionable GateGo balances, scoped invoice links, and evidence gaps without perfect scores", async () => {
  mount();
  expect((await screen.findAllByText("$54,118.08")).length).toBe(2);
  expect(screen.getByRole("link", { name: /INV-9/ }).getAttribute("href")).toBe(
    "/invoices/9",
  );
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  expect(screen.queryByText("100%", { exact: true })).toBeNull();
  expect(screen.queryByText("Total Revenue")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sites" }));
  expect(screen.getByText("Antelope Draw")).toBeTruthy();
  expect(screen.queryByText("GasGo", { selector: "td" })).toBeNull();
});
it("requests the selected activity window while keeping current snapshot labels explicit", async () => {
  const fetcher = mount();
  await screen.findByText("Where work stands");
  fireEvent.change(screen.getByLabelText("Activity period"), {
    target: { value: "30" },
  });
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      "/api/analytics/vendor/1115?view=operating&days=30",
      expect.objectContaining({ credentials: "include" }),
    ),
  );
  expect(
    await screen.findByText("Queues & receivables: current snapshot"),
  ).toBeTruthy();
});
it("shows sparse work evidence as unavailable instead of zero performance or compliance", async () => {
  const d = fixture();
  d.period.tickets = 8;
  d.delivery.gpsEligible = 8;
  d.attention = [];
  d.customers = [];
  d.sites = [];
  d.services = [];
  d.trend = [];
  mount(d);
  await screen.findByText(
    "No review backlog, corrections, or overdue invoices recorded.",
  );
  expect(screen.getByText("0 / 8")).toBeTruthy();
  expect(screen.queryByText("100%")).toBeNull();
  expect(screen.getByText("No recorded activity in this period.")).toBeTruthy();
});

it("renders analytics card headings while the request is still pending", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><VendorAnalytics vendorId={1115} /></QueryClientProvider>);
  expect(screen.getByRole("heading", { name: "Needs attention now" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Where work stands" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Delivery evidence" })).toBeTruthy();
  expect(screen.queryByText("$0.00")).toBeNull();
});

it("keeps the card layout available after a failed request", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><VendorAnalytics vendorId={1115} /></QueryClientProvider>);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Invoice collection" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Refresh analytics" }).hasAttribute("disabled")).toBe(false);
});
