export const DEMO_TEMPLATE_VERSION = 1;

export interface DemoTemplate {
  partner: { key: string; name: string };
  vendor: { key: string; name: string };
  site: { key: string; name: string; address: string; state: "OK"; latitude: number; longitude: number; radiusMeters: number };
  people: readonly { key: string; name: string; role: "primary" | "field" }[];
  certifications: readonly { personKey: string; name: string; status: "current" | "expired"; expirationDate: string }[];
  tickets: readonly { key: string; status: string; lifecycleState: string; description: string }[];
  hotlist: { jobs: readonly object[]; bids: readonly object[] };
  gate: { events: readonly object[] };
  workHub: { channels: readonly object[]; messages: readonly object[]; files: readonly object[]; calendar: readonly object[]; forms: readonly object[]; meetings: readonly object[] };
  invoices: readonly object[];
  notifications: readonly object[];
  ratings: readonly object[];
  gps: readonly object[];
  analytics: { completedJobs: number; onTimePercent: number };
  qr: { payload: string; image: string };
  assets: readonly string[];
}

export const DEMO_TEMPLATE = Object.freeze({
  partner: { key: "partner", name: "Red Mesa Demo Operating" },
  vendor: { key: "vendor", name: "Prairie Lantern Demo Services" },
  site: {
    key: "site",
    name: "Cedar Draw Demo Well 14",
    address: "1400 Demo Lease Road, El Reno, OK 73036",
    state: "OK" as const,
    latitude: 35.5329,
    longitude: -97.9551,
    radiusMeters: 500,
  },
  people: [
    { key: "primary", name: "Morgan Demo", role: "primary" },
    { key: "field", name: "Riley Demo", role: "field" },
  ],
  certifications: [
    { personKey: "field", name: "H2S Awareness — Demo", status: "current", expirationDate: "2030-12-31" },
    { personKey: "field", name: "First Aid — Demo Expired Example", status: "expired", expirationDate: "2024-01-15" },
  ],
  tickets: [
    ["awaiting", "awaiting_acceptance", "pending_arrival"],
    ["initiated", "initiated", "pending_arrival"],
    ["working", "in_progress", "on_site"],
    ["review", "pending_review", "off_site"],
    ["submitted", "submitted", "off_site"],
    ["approved", "approved", "off_site"],
    ["payment", "awaiting_payment", "off_site"],
    ["paid", "funds_dispersed", "off_site"],
  ].map(([key, status, lifecycleState]) => ({
    key,
    status,
    lifecycleState,
    description: `${status.replaceAll("_", " ")} demo service ticket`,
  })),
  hotlist: {
    jobs: [{ key: "hotlist-1", title: "Demo same-day separator inspection", status: "open" }],
    bids: [{ key: "bid-1", jobKey: "hotlist-1", amount: "1850.00" }],
  },
  gate: { events: [{ kind: "arrival", personKey: "field", note: "Demo geofence arrival" }] },
  workHub: {
    channels: [{ key: "operations", name: "Demo Field Operations" }],
    messages: [{ channelKey: "operations", body: "Demo crew confirmed the morning safety meeting." }],
    files: [{ name: "demo-job-plan.pdf", url: "/demo/apple-review/demo-job-plan.svg" }],
    calendar: [{ title: "Demo pre-job meeting", startsAt: "2026-10-01T14:00:00Z" }],
    forms: [{ title: "Demo daily safety checklist", status: "complete" }],
    meetings: [{ title: "Demo operations handoff", status: "complete" }],
  },
  invoices: [{ key: "invoice-1", status: "ready", total: "4825.00" }],
  notifications: [{ kind: "ticket", title: "Demo ticket ready for review" }],
  ratings: [{ score: 5, note: "Demo work completed safely and on time." }],
  gps: [
    { latitude: 35.5327, longitude: -97.9554, phase: "en_route" },
    { latitude: 35.5329, longitude: -97.9551, phase: "on_site" },
  ],
  analytics: { completedJobs: 24, onTimePercent: 96 },
  qr: { payload: "VNDRLY-DEMO-CEDAR-DRAW-14", image: "/demo/apple-review/demo-site-qr.svg" },
  assets: [
    "/demo/apple-review/demo-site-qr.svg",
    "/demo/apple-review/demo-job-plan.svg",
  ],
} satisfies DemoTemplate);
