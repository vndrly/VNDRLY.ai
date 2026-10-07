/** Fictional, storage-independent baseline. Import only through the dedicated demo provisioner. */
export const PUBLIC_DEMO_FIXTURE_VERSION = 1;
const DAY = 86_400_000;
const roles = ["admin", "office", "field_employee", "foreman", "gatekeeper", "gate_supervisor", "driver", "fleet_manager"] as const;
const stages = [
  ["awaiting_acceptance", "pending_arrival"], ["initiated", "en_route"],
  ["initiated", "on_location"], ["in_progress", "on_site"],
  ["pending_review", "off_site"], ["submitted", "off_site"],
  ["approved", "off_site"], ["awaiting_payment", "off_site"],
  ["funds_dispersed", "off_site"], ["kicked_back", "off_site"],
  ["denied", "off_site"], ["cancelled", "off_site"],
] as const;

export function createPublicDemoFixture(start: Date) {
  if (!Number.isFinite(start.getTime())) throw new Error("A valid demo start time is required");
  const at = (days: number) => new Date(start.getTime() + days * DAY).toISOString();
  const people = roles.map((role, index) => ({
    key: `person-${role}`, role, organizationKey: "vendor", name: `Demo ${role.replaceAll("_", " ")}`,
    email: `${role}@example.invalid`, hourlyWageCents: 2800 + index * 250,
    siteKeys: ["site-north", "site-south"], certificationExpiresAt: at(180), active: true,
  }));
  const fixture = {
    version: PUBLIC_DEMO_FIXTURE_VERSION, simulated: true as const, startsAt: start.toISOString(),
    organizations: [
      { key: "vendor", type: "vendor", name: "Demo Prairie Services", onboardingComplete: true },
      { key: "partner", type: "partner", name: "Demo Horizon Energy", onboardingComplete: true },
    ],
    people: [...people, { key: "person-partner-admin", role: "admin", organizationKey: "partner", name: "Demo Partner Administrator", email: "partner@example.invalid", hourlyWageCents: 0, siteKeys: ["site-north", "site-south"], certificationExpiresAt: at(180), active: true }],
    sites: [
      { key: "site-north", partnerKey: "partner", name: "Demo North Well", latitude: 35.2, longitude: -97.4, radiusMeters: 500 },
      { key: "site-south", partnerKey: "partner", name: "Demo South Well", latitude: 35.1, longitude: -97.5, radiusMeters: 500 },
    ],
    services: [
      { key: "service-gate", vendorKey: "vendor", name: "Gate operations", rateCents: 4500 },
      { key: "service-field", vendorKey: "vendor", name: "Field maintenance", rateCents: 9500 },
      { key: "service-hauling", vendorKey: "vendor", name: "Hauling", rateCents: 12000 },
    ],
    relationship: { vendorKey: "vendor", partnerKey: "partner", approved: true, agreement: "Fictional non-binding demo agreement", insuranceExpiresAt: at(365) },
    assignments: ["site-north", "site-south"].flatMap(siteKey => ["service-gate", "service-field", "service-hauling"].map(serviceKey => ({ siteKey, serviceKey, vendorKey: "vendor", isGateContractor: serviceKey === "service-gate" }))),
    tickets: stages.map(([status, lifecycleState], index) => ({
      key: `ticket-${index + 1}`, status, lifecycleState, vendorKey: "vendor", siteKey: index % 2 ? "site-south" : "site-north",
      serviceKey: "service-field", workerKey: "person-field_employee", foremanKey: "person-foreman",
      description: `Fictional maintenance example ${index + 1}`, createdAt: at(-index - 1),
      parts: [{ description: "Demo replacement connector", quantity: 2, unitCostCents: 1850 }],
      laborMinutes: lifecycleState === "pending_arrival" ? 0 : 120,
      audit: [{ action: "demo_fixture_created", at: at(0), simulated: true }],
    })),
    gate: {
      stations: ["site-north", "site-south"].map(siteKey => ({ key: `gate-${siteKey}`, siteKey, name: "Demo Main Gate" })),
      visits: [
        { key: "visit-active", siteKey: "site-north", name: "Demo delivery driver", plate: "DEMO-101", checkedInAt: at(-0.02), checkedOutAt: null },
        { key: "visit-closed", siteKey: "site-north", name: "Demo service visitor", plate: "DEMO-102", checkedInAt: at(-0.1), checkedOutAt: at(-0.05) },
      ],
      shifts: Array.from({ length: 14 }, (_, index) => ({ key: `shift-${index}`, siteKey: "site-north", workerKey: index % 2 ? "person-gate_supervisor" : "person-gatekeeper", startsAt: at(index / 2), endsAt: at((index + 1) / 2) })),
      handoffs: [{ key: "handoff-1", siteKey: "site-north", authorKey: "person-gatekeeper", text: "Demo delivery expected this afternoon. All badges accounted for.", createdAt: at(-0.5) }],
    },
    workHub: {
      channels: [{ key: "channel-operations", organizationKey: "vendor", name: "Demo Operations", memberKeys: people.map(person => person.key) }],
      messages: [{ key: "message-1", channelKey: "channel-operations", authorKey: "person-office", body: "Welcome to the fictional workday. Try scheduling a meeting or creating a ticket.", createdAt: at(-0.02) }],
      meetings: [{ key: "meeting-1", organizationKey: "vendor", name: "Demo morning readiness", startsAt: at(0.05), endsAt: at(0.075), attendeeKeys: ["person-admin", "person-foreman", "person-office"] }],
      transcripts: [{ key: "transcript-1", organizationKey: "vendor", name: "Sample prior briefing", text: "Demo Foreman: North Well maintenance is complete. Demo Office: The ticket is ready for review.", simulated: true }],
      tasks: [{ key: "task-1", organizationKey: "vendor", assigneeKey: "person-office", title: "Review the submitted demo ticket", dueAt: at(0.2), status: "pending" }, { key: "task-2", organizationKey: "vendor", assigneeKey: "person-foreman", title: "Follow up on overdue demo equipment", dueAt: at(-2), status: "pending" }],
    },
    inventory: [
      { key: "asset-1", organizationKey: "vendor", name: "Demo torque wrench", status: "available", holderKey: null, checkedOutAt: null },
      { key: "asset-2", organizationKey: "vendor", name: "Demo generator", status: "checked_out", holderKey: "person-foreman", checkedOutAt: at(-95) },
    ],
    finance: { invoices: [{ key: "invoice-1", vendorKey: "vendor", partnerKey: "partner", ticketKey: "ticket-8", totalCents: 22700, status: "awaiting_payment", issuedAt: at(-20) }, { key: "invoice-2", vendorKey: "vendor", partnerKey: "partner", ticketKey: "ticket-9", totalCents: 22700, status: "paid", issuedAt: at(-25), paidAt: at(-10) }] },
    hotlist: [{ key: "job-1", partnerKey: "partner", siteKey: "site-south", serviceKey: "service-field", title: "Demo pump inspection", closesAt: at(3) }],
    fleet: { available: false, reason: "Fleet backend integration is pending; this fixture does not claim live vehicle tracking." },
    externalEffects: { mode: "simulated_outbox" as const },
  };
  validatePublicDemoFixture(fixture);
  return fixture;
}

export type PublicDemoFixture = ReturnType<typeof createPublicDemoFixture>;

export function validatePublicDemoFixture(fixture: PublicDemoFixture): void {
  const organizations = new Set(fixture.organizations.map(row => row.key));
  const people = new Set(fixture.people.map(row => row.key));
  const sites = new Set(fixture.sites.map(row => row.key));
  const services = new Set(fixture.services.map(row => row.key));
  const tickets = new Set(fixture.tickets.map(row => row.key));
  const channels = new Set(fixture.workHub.channels.map(row => row.key));
  const requireReference = (keys: Set<string>, key: string) => { if (!keys.has(key)) throw new Error(`Broken demo reference: ${key}`); };
  for (const group of [fixture.organizations, fixture.people, fixture.sites, fixture.services, fixture.tickets, fixture.inventory]) {
    if (new Set(group.map(row => row.key)).size !== group.length) throw new Error("Duplicate demo fixture key");
  }
  if (!fixture.relationship.approved || fixture.externalEffects.mode !== "simulated_outbox") throw new Error("Demo relationship and external-effect boundary must be configured");
  if (Date.parse(fixture.relationship.insuranceExpiresAt) <= Date.parse(fixture.startsAt)) throw new Error("Demo insurance has expired");
  for (const role of roles) if (!fixture.people.some(person => person.organizationKey === "vendor" && person.role === role && person.active)) throw new Error(`Missing demo role: ${role}`);
  for (const person of fixture.people) { requireReference(organizations, person.organizationKey); person.siteKeys.forEach(key => requireReference(sites, key)); }
  for (const site of fixture.sites) requireReference(organizations, site.partnerKey);
  for (const assignment of fixture.assignments) { requireReference(sites, assignment.siteKey); requireReference(services, assignment.serviceKey); requireReference(organizations, assignment.vendorKey); }
  for (const site of fixture.sites) if (!fixture.assignments.some(row => row.siteKey === site.key && row.isGateContractor)) throw new Error("Missing Gate contractor assignment");
  for (const ticket of fixture.tickets) {
    requireReference(sites, ticket.siteKey); requireReference(organizations, ticket.vendorKey); requireReference(people, ticket.workerKey); requireReference(people, ticket.foremanKey); requireReference(services, ticket.serviceKey);
    if (!stages.some(([status, state]) => status === ticket.status && state === ticket.lifecycleState)) throw new Error("Incoherent demo ticket status and lifecycle");
  }
  for (const shift of fixture.gate.shifts) { requireReference(sites, shift.siteKey); requireReference(people, shift.workerKey); if (Date.parse(shift.endsAt) <= Date.parse(shift.startsAt)) throw new Error("Invalid demo shift"); }
  for (const visit of fixture.gate.visits) requireReference(sites, visit.siteKey);
  for (const channel of fixture.workHub.channels) { requireReference(organizations, channel.organizationKey); channel.memberKeys.forEach(key => requireReference(people, key)); }
  for (const message of fixture.workHub.messages) { requireReference(channels, message.channelKey); requireReference(people, message.authorKey); }
  for (const meeting of fixture.workHub.meetings) { requireReference(organizations, meeting.organizationKey); meeting.attendeeKeys.forEach(key => requireReference(people, key)); }
  for (const task of fixture.workHub.tasks) { requireReference(organizations, task.organizationKey); requireReference(people, task.assigneeKey); }
  for (const asset of fixture.inventory) { requireReference(organizations, asset.organizationKey); if (asset.holderKey) requireReference(people, asset.holderKey); }
  for (const invoice of fixture.finance.invoices) { requireReference(tickets, invoice.ticketKey); requireReference(organizations, invoice.vendorKey); requireReference(organizations, invoice.partnerKey); }
}
