import { describe, expect, it } from "vitest";
import { isPendingInnerArrival, type AreaVisit, type Movement } from "./gate-traffic";

const movement = (kind: string, gateId: string, area: string, destinationGateId: string | null): Movement => ({ operationId: `${kind}-${gateId}`, kind, gateId, gateName: gateId, area, destination: "remain", destinationGateId, at: "2026-12-04T20:00:00Z" });
const visit = (movements: Movement[], currentGateId: string | null = null): AreaVisit => ({ id: 1, firstName: "Test", lastName: "Driver", company: null, vehiclePlate: null, checkOutTime: null, entryGateId: "outer", movements, presence: { currentGateId, expectedGateId: "inner", expectedSiteExit: false, label: "On site" } });

describe("explicit assigned inner arrivals", () => {
  it("keeps a route recorded at a parallel outer gate", () => {
    expect(isPendingInnerArrival(visit([movement("route", "parallel-outer", "", "inner")], "outer"), "inner")).toBe(true);
  });
  it("keeps an outer reroute after leaving a secure area", () => {
    expect(isPendingInnerArrival(visit([movement("enter", "old-inner", "Yard", null), movement("leave", "old-inner", "Yard", null), movement("route", "outer", "", "inner")]), "inner")).toBe(true);
  });
  it("does not reuse a superseded route or an inner-to-inner departure", () => {
    expect(isPendingInnerArrival(visit([movement("route", "outer", "", "inner"), movement("enter", "inner", "Yard", null)], "inner"), "inner")).toBe(false);
    expect(isPendingInnerArrival(visit([movement("leave", "old-inner", "Yard", "inner")]), "inner")).toBe(false);
  });
});
