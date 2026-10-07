import { describe, expect, it } from "vitest";
import { createPublicDemoFixture, validatePublicDemoFixture } from "./fixture";

describe("public demo fictional baseline", () => {
  const start = new Date("2030-01-01T12:00:00Z");
  it("creates a complete coherent baseline with current dates and a safe provider boundary", () => {
    const fixture = createPublicDemoFixture(start);
    expect(() => validatePublicDemoFixture(fixture)).not.toThrow();
    expect(fixture.organizations).toHaveLength(2);
    expect(fixture.tickets.map(ticket => ticket.status)).toContain("funds_dispersed");
    expect(fixture.tickets.find(ticket => ticket.status === "in_progress")?.lifecycleState).toBe("on_site");
    expect(fixture.externalEffects.mode).toBe("simulated_outbox");
    expect(fixture.people.every(person => Date.parse(person.certificationExpiresAt) > start.getTime())).toBe(true);
    expect(fixture.gate.shifts[0].startsAt).toBe(start.toISOString());
    expect(fixture.gate.shifts.every((shift, index, shifts) => index === 0 || shifts[index - 1].endsAt === shift.startsAt)).toBe(true);
  });
  it("does not share mutable records between visitors", () => {
    const first = createPublicDemoFixture(start);
    const second = createPublicDemoFixture(start);
    first.tickets[0].description = "Visitor change";
    first.people[0].siteKeys.length = 0;
    first.workHub.channels[0].memberKeys.pop();
    expect(second.tickets[0].description).not.toBe("Visitor change");
    expect(second.people[0].siteKeys).toHaveLength(2);
    expect(second.workHub.channels[0].memberKeys).toHaveLength(8);
  });
  it("advances dates with the start time instead of aging a permanent fixture", () => {
    const first = createPublicDemoFixture(start);
    const later = createPublicDemoFixture(new Date(start.getTime() + 30 * 86_400_000));
    expect(Date.parse(later.inventory[1].checkedOutAt!) - Date.parse(first.inventory[1].checkedOutAt!)).toBe(30 * 86_400_000);
  });
  it("rejects missing staff, foreign references and missing Gate access", () => {
    const fixture = createPublicDemoFixture(start);
    fixture.tickets[0].workerKey = "foreign-person";
    expect(() => validatePublicDemoFixture(fixture)).toThrow("Broken demo reference");
    const missing = createPublicDemoFixture(start);
    missing.people = missing.people.filter(person => person.role !== "gatekeeper");
    expect(() => validatePublicDemoFixture(missing)).toThrow("Missing demo role");
    const noGate = createPublicDemoFixture(start);
    noGate.assignments.forEach(assignment => { assignment.isGateContractor = false; });
    expect(() => validatePublicDemoFixture(noGate)).toThrow("Missing Gate contractor");
  });
  it("rejects invalid start times and broken ticket phases", () => {
    expect(() => createPublicDemoFixture(new Date("invalid"))).toThrow("valid demo start");
    const fixture = createPublicDemoFixture(start);
    fixture.tickets[0].status = "in_progress";
    expect(() => validatePublicDemoFixture(fixture)).toThrow("Incoherent demo ticket");
  });
});
