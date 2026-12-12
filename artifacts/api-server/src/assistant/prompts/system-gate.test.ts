import { describe, expect, it } from "vitest";
import { buildSystemPrompt, buildVoiceModeInstructions } from "./system";

describe("Gate Ask V operating rules", () => {
  it.each(["/gate", "/site-security", "/mobile/site-security"])("is tool-first on %s and executes explicit crossing commands", (path) => {
    const prompt = buildSystemPrompt({
      user: { userId: 1, role: "vendor", displayName: "Gatekeeper", partnerId: null, vendorId: 42, preferredLanguage: "en" },
      docs: [],
      onboarding: { active: false, orgType: null, currentStep: null, completedSteps: [], skippedSteps: [] },
      pageContext: { path },
    });

    expect(prompt).toContain("GATE FAST-LANE RULES");
    expect(prompt).toContain("call the Gate resolver immediately");
    expect(prompt).toContain("give the required readback and wait for the gatekeeper's confirmation");
    expect(prompt).toContain("never describe a prefill as a saved crossing");
    const voice = buildVoiceModeInstructions("en");
    expect(voice).toContain("first name, last name, company/vendor, plate state, plate/tag");
    expect(voice).toContain("A correction changes the draft and requires a fresh readback before accepting confirmation");
    expect(voice).toContain('say only "Say yes to check out."');
    expect(voice).toContain('say only "<visitor full name> is checked out."');
    expect(voice).toContain("immediately execute the same pending checkout tool");
    expect(prompt).toContain("An imperative check-in or check-out command is the user's authorization");
    expect(prompt).toContain("Ask at most one short question");
    expect(prompt).toContain("Do not ask for optional fields");
    expect(prompt).toContain("Keep a success acknowledgment under ten words");
    expect(prompt).not.toContain("Never submit or confirm a Gate check-in or check-out");
    expect(prompt).toContain("Never ask for Host");
  });

  it("uses the Gate form's selected site and gate instead of asking which gate", () => {
    const build = (gateDraft: Record<string, unknown>) => buildSystemPrompt({
      user: { userId: 1, role: "admin", displayName: "John", partnerId: null, vendorId: null, preferredLanguage: "en" },
      docs: [],
      onboarding: { active: false, orgType: null, currentStep: null, completedSteps: [], skippedSteps: [] },
      pageContext: { path: "/mobile/gate", gateDraft },
    });
    expect(build({ siteLocationId: 42, gateStationId: "11111111-1111-4111-8111-111111111111" })).toContain("never ask which site or gate");
    expect(build({ siteLocationId: 42 })).not.toContain("never ask which site or gate");
  });
});
