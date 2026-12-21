import { describe, expect, it } from "vitest";
import {
  catalogSearchMatches,
  canonicalSeed,
  advertisedRate,
  catalogLineageEquivalent,
} from "./master-catalog";

describe("shared service vocabulary", () => {
  it("reuses unchanged partner copies but never erases a meaningful scope change", () => {
    const original = {
      name: "Gatekeeping",
      description: "Vehicle clearance > 10 feet",
      category: "Security",
    };
    expect(catalogLineageEquivalent(original, { ...original })).toBe(true);
    expect(
      catalogLineageEquivalent(original, {
        ...original,
        description: "Vehicle clearance < 10 feet",
      }),
    ).toBe(false);
    expect(
      catalogLineageEquivalent(original, {
        ...original,
        name: "Armed security",
      }),
    ).toBe(false);
  });
  it("searches definitions and alternate names, including multiword queries", () => {
    const service = {
      name: "Gatekeeping",
      definition: "Control vehicle access at a staffed entrance",
      category: "Security",
      aliases: ["Perimeter security", "Site presence"],
    };
    expect(catalogSearchMatches(service, "perimeter security")).toBe(true);
    expect(catalogSearchMatches(service, "vehicle entrance")).toBe(true);
    expect(catalogSearchMatches(service, "pipeline welding")).toBe(false);
  });
  it("does not turn QA probes or a rate unit into a service definition", () => {
    expect(
      canonicalSeed({
        id: 52,
        name: "Playwright Test Item A",
        category: "QA Testing",
        description: "Created via e2e test",
      }),
    ).toBeNull();
    expect(
      canonicalSeed({
        id: 24,
        name: "Access Road Construction",
        category: "Construction",
        description: "Per Mile",
      })?.definition,
    ).not.toBe("Per Mile");
  });
  it("uses negotiated partner pricing before an advertised default", () => {
    expect(
      advertisedRate(
        { unitPrice: "950", unit: "per_day", currency: "USD" },
        { unitPrice: 32, unit: "per_hour", currency: "USD" },
      ),
    ).toMatchObject({ unitPrice: "950", unit: "per_day" });
    expect(
      advertisedRate(null, {
        unitPrice: 32,
        unit: "per_hour",
        currency: "USD",
      }),
    ).toMatchObject({ unitPrice: "32.00" });
    expect(advertisedRate(null, null)).toBeNull();
  });
  it("consolidates known equivalent directional-drilling names but preserves distinct equipment and scope", () => {
    expect(
      canonicalSeed({
        id: 3,
        name: "Directional Drilling",
        category: "Drilling",
        description: "Directional drilling",
      })?.code,
    ).toBe(
      canonicalSeed({
        id: 31,
        name: "Directional Drilling Services",
        category: "Drilling",
        description: "Per Day",
      })?.code,
    );
    expect(
      canonicalSeed({
        id: 9,
        name: "Pump Repair",
        category: "Maintenance",
        description: "Pump maintenance",
      })?.code,
    ).not.toBe(
      canonicalSeed({
        id: 43,
        name: "ESP Maintenance/Service",
        category: "Maintenance",
        description: "Per Visit",
      })?.code,
    );
  });
});
