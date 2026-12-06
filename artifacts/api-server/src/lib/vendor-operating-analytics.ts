import type { VendorOperatingAnalytics } from "@workspace/api-zod";

export type OperatingTicket = {
  id: number;
  status: string;
  lifecycle: string | null;
  created: string;
  updated: string;
  stageAt: string | null;
  closed: string | null;
  siteId: number;
  site: string;
  customerId: number;
  customer: string;
  service: string;
  charges: number;
  lineCount: number;
  scheduled: boolean;
  gps: boolean;
  historyCount: number;
  reviewed: boolean;
  returned: boolean;
};
export type OperatingInvoice = {
  id: number;
  number: string;
  customer: string;
  status: string;
  total: number;
  paid: number;
  credited: number;
  due: string | null;
  paidAt: string | null;
};
export type OperatingSession = {
  ticketId: number;
  employeeId: number;
  start: string;
  end: string | null;
  gps: boolean;
};
const reviewStates = new Set(["submitted", "pending_review"]);
const approvedStates = new Set(["approved", "awaiting_payment"]);
const dayMs = 86400000;
const round = (n: number) => Math.round(n * 100) / 100;
export function buildVendorOperatingAnalytics(
  tickets: OperatingTicket[],
  invoices: OperatingInvoice[],
  sessions: OperatingSession[],
  days: number | null,
  now = new Date(),
): VendorOperatingAnalytics {
  const nowMs = now.getTime(),
    from = days === null ? null : new Date(nowMs - days * dayMs);
  const inPeriod = (value: string | null) =>
    !!value &&
    new Date(value).getTime() <= nowMs &&
    (!from || new Date(value) >= from);
  const cohort = tickets.filter((t) => inPeriod(t.created));
  const age = (date: string) =>
    Math.max(0, Math.floor((nowMs - new Date(date).getTime()) / dayMs));
  const review = tickets.filter((t) => reviewStates.has(t.status));
  const corrections = tickets.filter((t) => t.status === "kicked_back");
  const approved = tickets.filter((t) => approvedStates.has(t.status));
  const metric = (rows: OperatingTicket[]) => ({
    count: rows.length,
    amount: round(rows.reduce((n, t) => n + t.charges, 0)),
  });
  const open = invoices.filter(
    (i) =>
      ["open", "sent", "overdue"].includes(i.status) &&
      i.total - i.paid - i.credited > 0,
  );
  const balance = (i: OperatingInvoice) =>
    Math.max(0, round(i.total - i.paid - i.credited));
  const pastDue = (i: OperatingInvoice) =>
    i.due
      ? Math.max(
          0,
          Math.floor(
            (Date.parse(now.toISOString().slice(0, 10)) -
              Date.parse(i.due.slice(0, 10))) /
              dayMs,
          ),
        )
      : 0;
  const overdue = open.filter((i) => pastDue(i) > 0);
  const buckets = [
    { label: "Current", amount: 0 },
    { label: "1–30 days", amount: 0 },
    { label: "31–60 days", amount: 0 },
    { label: "61+ days", amount: 0 },
  ];
  for (const i of open) {
    const d = pastDue(i);
    buckets[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3].amount += balance(i);
  }
  const periodSessions = sessions.filter((s) => inPeriod(s.end));
  const validSessions = periodSessions.filter(
    (s) => s.end && Date.parse(s.end) >= Date.parse(s.start),
  );
  const reviewed = cohort.filter((t) => t.reviewed),
    returned = reviewed.filter((t) => t.returned);
  const group = (key: "customer" | "site") => {
    const groups = new Map<
      number,
      {
        id: number;
        name: string;
        tickets: number;
        charges: number;
        review: number;
      }
    >();
    for (const t of cohort) {
      const id = key === "customer" ? t.customerId : t.siteId;
      const row = groups.get(id) ?? {
        id,
        name: t[key],
        tickets: 0,
        charges: 0,
        review: 0,
      };
      row.tickets++;
      row.charges += t.charges;
      row.review += Number(reviewStates.has(t.status));
      groups.set(id, row);
    }
    return [...groups.values()]
      .map((r) => ({ ...r, charges: round(r.charges) }))
      .sort((a, b) => b.tickets - a.tickets)
      .slice(0, 10);
  };
  const serviceGroups = new Map<
    string,
    { name: string; tickets: number; charges: number }
  >();
  for (const t of cohort) {
    const r = serviceGroups.get(t.service) ?? {
      name: t.service,
      tickets: 0,
      charges: 0,
    };
    r.tickets++;
    r.charges += t.charges;
    serviceGroups.set(t.service, r);
  }
  const oldest = tickets.reduce(
    (d, t) => (t.created < d ? t.created : d),
    now.toISOString(),
  );
  const oldestTickets = (rows: OperatingTicket[]) =>
    [...rows]
      .sort(
        (a, b) =>
          Date.parse(a.stageAt ?? a.updated) -
          Date.parse(b.stageAt ?? b.updated),
      )
      .slice(0, 5);
  const trendStart = from ?? new Date(oldest);
  const months = new Map<
    string,
    { month: string; tickets: number; closed: number }
  >();
  for (
    let d = new Date(
      Date.UTC(trendStart.getUTCFullYear(), trendStart.getUTCMonth(), 1),
    );
    d <= now;
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  ) {
    const month = d.toISOString().slice(0, 7);
    months.set(month, { month, tickets: 0, closed: 0 });
  }
  for (const t of cohort) {
    const month = t.created.slice(0, 7);
    const r = months.get(month);
    if (r) r.tickets++;
  }
  for (const t of tickets) {
    if (inPeriod(t.closed)) {
      const r = months.get(t.closed!.slice(0, 7));
      if (r) r.closed++;
    }
  }
  const ticketIdsWithSessions = new Set(sessions.map((s) => s.ticketId));
  return {
    asOf: now.toISOString(),
    period: { days, from: from?.toISOString() ?? null, tickets: cohort.length },
    queue: {
      awaitingAcceptance: tickets.filter(
        (t) => t.status === "awaiting_acceptance",
      ).length,
      ready: tickets.filter((t) => ["initiated", "draft"].includes(t.status))
        .length,
      working: tickets.filter((t) => t.status === "in_progress").length,
      review: metric(review),
      corrections: metric(corrections),
      approved: metric(approved),
      reviewOlder7Days: review.filter((t) => age(t.stageAt ?? t.updated) >= 7)
        .length,
    },
    cash: {
      open: round(open.reduce((n, i) => n + balance(i), 0)),
      overdue: round(overdue.reduce((n, i) => n + balance(i), 0)),
      overdueCount: overdue.length,
      missingDueDateCount: open.filter((i) => !i.due).length,
      paidInPeriod: round(
        invoices
          .filter((i) => i.status === "paid" && inPeriod(i.paidAt))
          .reduce((n, i) => n + i.paid, 0),
      ),
      paidInvoiceCount: invoices.filter(
        (i) => i.status === "paid" && inPeriod(i.paidAt),
      ).length,
      buckets: buckets.map((b) => ({ ...b, amount: round(b.amount) })),
    },
    delivery: {
      closedTickets: tickets.filter((t) => inPeriod(t.closed)).length,
      recordedHours: round(
        validSessions.reduce(
          (n, s) => n + (Date.parse(s.end!) - Date.parse(s.start)) / 3600000,
          0,
        ),
      ),
      completedSessions: validSessions.length,
      invalidSessions: periodSessions.length - validSessions.length,
      activePeople: new Set(validSessions.map((s) => s.employeeId)).size,
      gpsObserved: cohort.filter(
        (t) => t.gps || sessions.some((s) => s.ticketId === t.id && s.gps),
      ).length,
      gpsEligible: cohort.length,
      reviewedTickets: reviewed.length,
      returnedTickets: returned.length,
      firstPassRate: reviewed.length
        ? round(((reviewed.length - returned.length) / reviewed.length) * 100)
        : null,
    },
    coverage: {
      totalTickets: tickets.length,
      pricedTickets: tickets.filter((t) => t.lineCount > 0).length,
      ticketsWithSessions: ticketIdsWithSessions.size,
      ticketsWithHistory: tickets.filter((t) => t.historyCount > 0).length,
      scheduledTickets: tickets.filter((t) => t.scheduled).length,
      validGps: tickets.filter(
        (t) => t.gps || sessions.some((s) => s.ticketId === t.id && s.gps),
      ).length,
      activeSites: new Set(
        tickets
          .filter(
            (t) =>
              !["cancelled", "denied", "funds_dispersed", "completed"].includes(
                t.status,
              ),
          )
          .map((t) => t.siteId),
      ).size,
    },
    attention: [
      ...oldestTickets(review).map((t) => ({
        kind: "review" as const,
        id: t.id,
        label: `#${t.id} · ${t.site}`,
        customer: t.customer,
        ageDays: age(t.stageAt ?? t.updated),
        amount: t.charges,
        dated: t.stageAt !== null,
      })),
      ...oldestTickets(corrections).map((t) => ({
        kind: "correction" as const,
        id: t.id,
        label: `#${t.id} · ${t.site}`,
        customer: t.customer,
        ageDays: age(t.stageAt ?? t.updated),
        amount: t.charges,
        dated: t.stageAt !== null,
      })),
      ...[...overdue]
        .sort((a, b) => pastDue(b) - pastDue(a))
        .slice(0, 5)
        .map((i) => ({
          kind: "invoice" as const,
          id: i.id,
          label: i.number,
          customer: i.customer,
          ageDays: pastDue(i),
          amount: balance(i),
          dated: true,
        })),
    ].sort((a, b) => b.ageDays - a.ageDays),
    trend: [...months.values()],
    customers: group("customer"),
    sites: group("site"),
    services: [...serviceGroups.values()]
      .map((r) => ({ ...r, charges: round(r.charges) }))
      .sort((a, b) => b.tickets - a.tickets)
      .slice(0, 10),
  };
}
