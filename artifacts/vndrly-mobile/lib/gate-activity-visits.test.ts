import { describe, expect, it } from "vitest";
import { gateLogMatches } from "./gate-activity-visits";

describe("gateLogMatches", () => {
  const fields = ["Mary Lamb", "Lambs painting", "L11-D11"];

  it("keeps every row when the search is empty", () => {
    expect(gateLogMatches("  ", fields)).toBe(true);
  });

  it("matches a partial name or company in any case", () => {
    expect(gateLogMatches("mary", fields)).toBe(true);
    expect(gateLogMatches("PAINT", fields)).toBe(true);
  });

  it("matches a full or partial plate without spaces or dashes", () => {
    expect(gateLogMatches("l11d11", fields)).toBe(true);
    expect(gateLogMatches("1-d1", fields)).toBe(true);
  });

  it("drops rows that do not match", () => {
    expect(gateLogMatches("smith", fields)).toBe(false);
  });
});
