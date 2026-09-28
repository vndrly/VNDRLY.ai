import { describe, expect, it } from "vitest";
import { DEMO_TEMPLATE, DEMO_TEMPLATE_VERSION } from "./demo-template";

const prohibitedNames = [
  "Exxon",
  "Flywheel",
  "Mach",
  "Baker Hughes",
  "Winchester",
  "Warwick",
];

describe("immutable synthetic demo template", () => {
  it("contains a complete visibly synthetic Oklahoma operating story", () => {
    expect(DEMO_TEMPLATE_VERSION).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.partner.name).toContain("Demo");
    expect(DEMO_TEMPLATE.vendor.name).toContain("Demo");
    expect(DEMO_TEMPLATE.site.name).toContain("Demo");
    expect(DEMO_TEMPLATE.site.state).toBe("OK");
    expect(DEMO_TEMPLATE.people.every((person) => person.name.includes("Demo"))).toBe(true);
    expect(DEMO_TEMPLATE.assets.every((asset) => asset.startsWith("/demo/apple-review/"))).toBe(true);
  });

  it("covers certification and ticket lifecycle review paths", () => {
    expect(DEMO_TEMPLATE.certifications.some((cert) => cert.status === "current")).toBe(true);
    expect(DEMO_TEMPLATE.certifications.some((cert) => cert.status === "expired")).toBe(true);
    expect(new Set(DEMO_TEMPLATE.tickets.map((ticket) => ticket.status))).toEqual(
      new Set([
        "awaiting_acceptance",
        "initiated",
        "in_progress",
        "pending_review",
        "submitted",
        "approved",
        "awaiting_payment",
        "funds_dispersed",
      ]),
    );
  });

  it("includes every product area required for review", () => {
    expect(DEMO_TEMPLATE.hotlist.jobs.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.hotlist.bids.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.gate.events.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.channels.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.messages.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.files.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.calendar.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.forms.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.workHub.meetings.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.invoices.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.notifications.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.ratings.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.gps.length).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.analytics.completedJobs).toBeGreaterThan(0);
    expect(DEMO_TEMPLATE.qr.payload).toContain("VNDRLY-DEMO");
  });

  it("contains no prohibited real organization names", () => {
    const serialized = JSON.stringify(DEMO_TEMPLATE).toLowerCase();
    for (const name of prohibitedNames) {
      expect(serialized).not.toContain(name.toLowerCase());
    }
  });
});
