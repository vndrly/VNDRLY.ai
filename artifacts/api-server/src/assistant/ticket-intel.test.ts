import { describe, expect, it } from "vitest";
import { transitionKindOf } from "../lib/audit-trail";
import { parseAuditKindFilter } from "./ticket-intel";
import { looksLikeDataQuestion } from "./knowledge";

describe("parseAuditKindFilter", () => {
  it("parses comma-separated kind strings", () => {
    expect(parseAuditKindFilter("denied,reopened")).toEqual(["denied", "reopened"]);
  });

  it("drops unknown kinds", () => {
    expect(parseAuditKindFilter("denied,not_a_kind,accepted")).toEqual([
      "denied",
      "accepted",
    ]);
  });

  it("returns null for empty input", () => {
    expect(parseAuditKindFilter(undefined)).toBeNull();
    expect(parseAuditKindFilter("")).toBeNull();
    expect(parseAuditKindFilter([])).toBeNull();
  });
});

describe("transitionKindOf (audit trail parity)", () => {
  it("classifies invite sent and denied", () => {
    expect(transitionKindOf(null, "awaiting_acceptance")).toBe("invite_sent");
    expect(transitionKindOf("awaiting_acceptance", "denied")).toBe("denied");
  });
});

describe("looksLikeDataQuestion ticket intents", () => {
  it("detects ticket id and summarize phrasing", () => {
    expect(looksLikeDataQuestion("can you summarize ticket 242")).toBe(true);
    expect(looksLikeDataQuestion("audit trail for ticket #242")).toBe(true);
    expect(looksLikeDataQuestion("what is the AFE on ticket 242")).toBe(true);
    expect(looksLikeDataQuestion("what line items are on ticket 242")).toBe(true);
  });
});
