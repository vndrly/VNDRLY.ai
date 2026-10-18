import { describe, expect, it } from "vitest";
import {
  buildSemanticMarketplaceBackfillPlan,
  reconcileSemanticMarketplaceBackfill,
  type BackfillSnapshot,
} from "../../scripts/backfill-semantic-service-marketplace";

const snapshot = (): BackfillSnapshot => ({
  workTypes: [
    { id: 10, partnerId: 1, sourceWorkTypeId: null, name: "Gatekeeping", category: "Security", description: "Control site entry" },
    { id: 11, partnerId: 2, sourceWorkTypeId: null, name: "Perimeter Security", category: "Security", description: "Control the perimeter" },
    { id: 12, partnerId: 1, sourceWorkTypeId: null, name: "Pressure Test", category: "Testing", description: null },
  ],
  vendorWorkTypes: [
    { id: 20, vendorId: 7, workTypeId: 10, unitPrice: "32.00", unit: "per_hour", currency: "USD", notes: "legacy rate" },
  ],
  canonicalServices: [
    { id: 30, code: "gate-security", name: "Gate & Perimeter Security", category: "Security", definition: "Control access and perimeter security", active: true },
    { id: 31, code: "unrelated-conflict", name: "Pressure Test", category: "Inspection", definition: "A conflicting concept", active: true },
    { id: 32, code: "pressure-testing", name: "Pressure Testing", category: "Testing", definition: "Pressure testing", active: true },
  ],
  aliases: [
    { canonicalServiceId: 30, alias: "Gatekeeping", active: true },
    { canonicalServiceId: 30, alias: "Perimeter Security", active: true },
    { canonicalServiceId: 31, alias: "Pressure Test", active: true },
    { canonicalServiceId: 32, alias: "Pressure Test", active: true },
  ],
  mappings: [], capabilities: [], offers: [],
});

describe("semantic marketplace legacy backfill", () => {
  it("projects unique exact aliases with durable source lineage without changing legacy identifiers", () => {
    const before = snapshot();
    const plan = buildSemanticMarketplaceBackfillPlan(before, { activationThreshold: 0.98 });

    expect(plan.mappings.filter((row) => row.status === "active").map((row) => [row.workTypeId, row.canonicalServiceId])).toEqual([
      [10, 30], [11, 30],
    ]);
    expect(plan.capabilities).toEqual([
      expect.objectContaining({ vendorId: 7, canonicalServiceId: 30, sourceVendorWorkTypeId: 20 }),
    ]);
    expect(plan.offers).toEqual([
      expect.objectContaining({ partnerId: 1, workTypeId: 10, sourceVendorWorkTypeId: 20, unitPrice: "32.00" }),
    ]);
    expect(before.workTypes.map((row) => row.id)).toEqual([10, 11, 12]);
    expect(before.vendorWorkTypes.map((row) => row.id)).toEqual([20]);
  });

  it("stops ambiguous aliases for review instead of guessing or projecting prices", () => {
    const plan = buildSemanticMarketplaceBackfillPlan(snapshot(), { activationThreshold: 0.98 });
    expect(plan.mappings).toContainEqual(expect.objectContaining({ workTypeId: 12, canonicalServiceId: null, status: "review_required" }));
    expect(plan.conflicts).toEqual([expect.objectContaining({ workTypeId: 12, candidateCanonicalServiceIds: [31, 32] })]);
    expect(plan.capabilities.some((row) => row.canonicalServiceId === 31 || row.canonicalServiceId === 32)).toBe(false);
  });

  it("is a no-op after a partial prior run and never recreates removed historical selections", () => {
    const prior = snapshot();
    prior.mappings.push({ id: 40, workTypeId: 10, canonicalServiceId: 30, status: "active", actorProcess: "semantic-service-marketplace-backfill:v1" });
    prior.capabilities.push({ id: 50, vendorId: 7, canonicalServiceId: 30, sourceVendorWorkTypeId: 20 });
    prior.offers.push({ id: 60, vendorCapabilityId: 50, partnerId: 1, workTypeId: 10, sourceVendorWorkTypeId: 20 });
    // This old snapshot entry is intentionally absent from current vendorWorkTypes.
    prior.historicalVendorSelections = [{ vendorId: 7, workTypeId: 11 }];

    const plan = buildSemanticMarketplaceBackfillPlan(prior, { activationThreshold: 0.98 });
    expect(plan.mappings.some((row) => row.workTypeId === 10)).toBe(false);
    expect(plan.capabilities).toEqual([]);
    expect(plan.offers).toEqual([]);
  });

  it("reconciles before/after counts and rejects missing lineage", () => {
    const before = snapshot();
    const plan = buildSemanticMarketplaceBackfillPlan(before, { activationThreshold: 0.98 });
    const report = reconcileSemanticMarketplaceBackfill(before, plan, {
      workTypeCount: 3, vendorWorkTypeCount: 1, ticketCount: 9,
      insertedMappings: 3, insertedCapabilities: 1, insertedOffers: 1,
      afterWorkTypeCount: 3, afterVendorWorkTypeCount: 1, afterTicketCount: 9,
    });
    expect(report.preserved).toEqual({ workTypes: true, vendorWorkTypes: true, tickets: true });
    expect(report.lineageComplete).toBe(true);
    expect(report.conflictCount).toBe(1);

    expect(() => reconcileSemanticMarketplaceBackfill(before, { ...plan, offers: [{ ...plan.offers[0]!, sourceVendorWorkTypeId: null as never }] }, {
      workTypeCount: 3, vendorWorkTypeCount: 1, ticketCount: 9,
      insertedMappings: 3, insertedCapabilities: 1, insertedOffers: 1,
      afterWorkTypeCount: 3, afterVendorWorkTypeCount: 1, afterTicketCount: 9,
    })).toThrow("lineage");
  });
});
