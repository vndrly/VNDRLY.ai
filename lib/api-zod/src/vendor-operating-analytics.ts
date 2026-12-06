export type OperatingMetric = { count: number; amount: number };
export type VendorOperatingAnalytics = {
  asOf: string;
  period: { days: number | null; from: string | null; tickets: number };
  queue: {
    awaitingAcceptance: number;
    ready: number;
    working: number;
    review: OperatingMetric;
    corrections: OperatingMetric;
    approved: OperatingMetric;
    reviewOlder7Days: number;
  };
  cash: {
    open: number;
    overdue: number;
    overdueCount: number;
    missingDueDateCount: number;
    paidInPeriod: number;
    paidInvoiceCount: number;
    buckets: { label: string; amount: number }[];
  };
  delivery: {
    closedTickets: number;
    recordedHours: number;
    completedSessions: number;
    invalidSessions: number;
    activePeople: number;
    gpsObserved: number;
    gpsEligible: number;
    reviewedTickets: number;
    returnedTickets: number;
    firstPassRate: number | null;
  };
  coverage: {
    totalTickets: number;
    pricedTickets: number;
    ticketsWithSessions: number;
    ticketsWithHistory: number;
    scheduledTickets: number;
    validGps: number;
    activeSites: number;
  };
  attention: {
    kind: "review" | "correction" | "invoice";
    id: number;
    label: string;
    customer: string;
    ageDays: number;
    amount: number;
    dated: boolean;
  }[];
  trend: { month: string; tickets: number; closed: number }[];
  customers: {
    id: number;
    name: string;
    tickets: number;
    charges: number;
    review: number;
  }[];
  sites: {
    id: number;
    name: string;
    tickets: number;
    charges: number;
    review: number;
  }[];
  services: { name: string; tickets: number; charges: number }[];
};
