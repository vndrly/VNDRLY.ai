import { describe, it, expect } from "vitest";
import {
  buildVendorOperatingAnalytics,
  type OperatingTicket,
  type OperatingInvoice,
} from "./vendor-operating-analytics";
const now = new Date("2026-12-06T12:00:00Z");
const ticket = (patch: Partial<OperatingTicket> = {}): OperatingTicket => ({
  id: 1,
  status: "initiated",
  lifecycle: "pending_arrival",
  created: "2026-11-01T12:00:00Z",
  updated: "2026-11-02T12:00:00Z",
  stageAt: null,
  closed: null,
  siteId: 1,
  site: "Site",
  customerId: 2,
  customer: "Customer",
  service: "Gatekeeping",
  charges: 100,
  lineCount: 1,
  scheduled: false,
  gps: false,
  historyCount: 0,
  reviewed: false,
  returned: false,
  ...patch,
});
const invoice = (patch: Partial<OperatingInvoice> = {}): OperatingInvoice => ({
  id: 1,
  number: "INV-1",
  customer: "Customer",
  status: "overdue",
  total: 100,
  paid: 20,
  credited: 30,
  due: "2026-11-01T00:00:00Z",
  paidAt: null,
  ...patch,
});
describe("vendor operating analytics", () => {
  it("keeps overdue invoices visible when a large review backlog is older", () => {
    const rows = Array.from({ length: 20 }, (_, i) =>
      ticket({
        id: i + 1,
        status: "submitted",
        stageAt: "2026-01-01T00:00:00Z",
      }),
    );
    const d = buildVendorOperatingAnalytics(rows, [invoice()], [], 90, now);
    expect(d.attention.filter((r) => r.kind === "review")).toHaveLength(5);
    expect(d.attention.some((r) => r.kind === "invoice")).toBe(true);
  });
  it("keeps current backlog independent of the activity window and excludes pending charges from cash", () => {
    const d = buildVendorOperatingAnalytics(
      [
        ticket({
          status: "submitted",
          created: "2026-01-01T00:00:00Z",
          stageAt: "2026-10-01T00:00:00Z",
        }),
      ],
      [],
      [],
      30,
      now,
    );
    expect(d.period.tickets).toBe(0);
    expect(d.queue.review).toEqual({ count: 1, amount: 100 });
    expect(d.queue.reviewOlder7Days).toBe(1);
    expect(d.cash.open).toBe(0);
    expect(d.cash.paidInPeriod).toBe(0);
  });
  it("ages net invoice balances by due date and does not call undated or void invoices overdue", () => {
    const d = buildVendorOperatingAnalytics(
      [],
      [
        invoice(),
        invoice({ id: 2, due: null, total: 90, paid: 0, credited: 0 }),
        invoice({ id: 3, status: "void" }),
      ],
      [],
      90,
      now,
    );
    expect(d.cash.open).toBe(140);
    expect(d.cash.overdue).toBe(50);
    expect(d.cash.overdueCount).toBe(1);
    expect(d.cash.missingDueDateCount).toBe(1);
    expect(d.cash.buckets.map((b) => b.amount)).toEqual([90, 0, 50, 0]);
  });
  it("leaves rates unknown without evidence and uses distinct reviewed tickets rather than all tickets", () => {
    const empty = buildVendorOperatingAnalytics([ticket()], [], [], 90, now);
    expect(empty.delivery.firstPassRate).toBeNull();
    expect(empty.delivery.gpsObserved).toBe(0);
    expect(empty.delivery.completedSessions).toBe(0);
    const d = buildVendorOperatingAnalytics(
      [
        ticket({ reviewed: true }),
        ticket({ id: 2, reviewed: true, returned: true }),
        ticket({ id: 3 }),
      ],
      [],
      [],
      90,
      now,
    );
    expect(d.delivery.firstPassRate).toBe(50);
    expect(d.delivery.reviewedTickets).toBe(2);
  });
  it("uses paid dates and completed session end dates, excludes partial invoices and invalid sessions", () => {
    const d = buildVendorOperatingAnalytics(
      [ticket()],
      [
        invoice({
          status: "paid",
          paid: 100,
          credited: 0,
          paidAt: "2026-12-01T00:00:00Z",
        }),
        invoice({
          id: 2,
          status: "paid",
          paid: 100,
          paidAt: "2026-01-01T00:00:00Z",
        }),
        invoice({
          id: 3,
          status: "open",
          paid: 50,
          paidAt: "2026-12-01T00:00:00Z",
        }),
      ],
      [
        {
          ticketId: 1,
          employeeId: 8,
          start: "2026-12-01T00:00:00Z",
          end: "2026-12-01T12:00:00Z",
          gps: true,
        },
        {
          ticketId: 1,
          employeeId: 9,
          start: "2026-12-02T00:00:00Z",
          end: null,
          gps: false,
        },
        {
          ticketId: 1,
          employeeId: 10,
          start: "2026-12-03T00:00:00Z",
          end: "2026-12-02T00:00:00Z",
          gps: false,
        },
      ],
      30,
      now,
    );
    expect(d.cash.paidInPeriod).toBe(100);
    expect(d.delivery.recordedHours).toBe(12);
    expect(d.delivery.activePeople).toBe(1);
    expect(d.delivery.invalidSessions).toBe(1);
    expect(d.delivery.gpsObserved).toBe(0); // ticket is outside the 30-day creation cohort
  });
  it("builds work creation and closure trends from separate events and returns oldest actionable records", () => {
    const d = buildVendorOperatingAnalytics(
      [
        ticket({
          created: "2026-10-01T00:00:00Z",
          closed: "2026-11-15T00:00:00Z",
          status: "submitted",
          stageAt: null,
        }),
      ],
      [],
      [],
      90,
      now,
    );
    expect(d.trend.find((m) => m.month === "2026-10")?.tickets).toBe(1);
    expect(d.trend.find((m) => m.month === "2026-11")?.closed).toBe(1);
    expect(d.attention[0].dated).toBe(false);
    expect(d.coverage.ticketsWithHistory).toBe(0);
  });
});
