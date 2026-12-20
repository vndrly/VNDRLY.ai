import { describe, it, expect } from "vitest";
import { ticketJourneyFieldError as error } from "./TicketJourneyValidation";
describe("original journey form constraints", () => {
  const amount = {
    required: true,
    type: "number",
    min: "0.01",
    max: "100.00",
    step: "0.01",
  };
  it("requires payment amount and date", () => {
    expect(error({ ...amount, value: "" })).toBeDefined();
    expect(error({ required: true, type: "date", value: "" })).toBeDefined();
  });
  it("rejects amounts below a cent, above balance, fractional cents, and non-numbers", () => {
    for (const value of ["0", "100.01", "1.001", "no"])
      expect(error({ ...amount, value })).toBeDefined();
  });
  it("accepts the exact positive cent boundaries", () => {
    for (const value of ["0.01", "100.00", "34.12"])
      expect(error({ ...amount, value })).toBeUndefined();
  });
  it("requires a real calendar date", () => {
    expect(
      error({ required: true, type: "date", value: "2026-02-31" }),
    ).toBeDefined();
    expect(
      error({ required: true, type: "date", value: "2024-02-29" }),
    ).toBeUndefined();
  });
});
