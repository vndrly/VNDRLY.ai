import { describe, expect, it } from "vitest";
import { gateDashboardRouteFor } from "./gate-dashboard-route";

describe("gate dashboard landing", () => {
  it("lands gatekeepers and gate supervisors on Work Hub Dashboard", () => {
    expect(gateDashboardRouteFor({ role: "vendor", vendorRole: "gatekeeper" })).toBe("/work-hub");
    expect(gateDashboardRouteFor({ role: "vendor", vendorRole: "gate_supervisor" })).toBe("/work-hub");
  });

  it("lands other roles on Work Hub Dashboard", () => {
    expect(gateDashboardRouteFor({ role: "vendor", vendorRole: "admin" })).toBe("/work-hub");
    expect(gateDashboardRouteFor({ role: "admin", vendorRole: null })).toBe("/work-hub");
  });
});

it("lands GateGo and other company memberships on Work Hub Dashboard", () => {
  for (const role of ["admin", "office", "field", "gatekeeper", "gate_supervisor"]) {
    const user = {role: "vendor", vendorRole: role, activeMembershipId: 7, availableMemberships: [{id: 7, orgId: 20, orgType: "vendor", orgName: "GateGo"}]};
    expect(gateDashboardRouteFor(user)).toBe("/work-hub");
    expect(gateDashboardRouteFor({...user, vendorRole: "office", activeMembershipId: 8, availableMemberships: [...user.availableMemberships, {id: 8, orgId: 21, orgType: "vendor", orgName: "Other"}]})).toBe("/work-hub");
  }
});

it.each(["admin","partner","vendor","field_employee"])("always lands %s on Work Hub Dashboard",role=>{expect(gateDashboardRouteFor({role})).toBe("/work-hub");});
