import { describe, expect, it } from "vitest";
import { vendorLinkedPage } from "./vendor-linked-page";
describe("original vendor linked pages", () => {
  it("retains the original partner, billing and onboarding destinations", () => {
    expect(vendorLinkedPage("/partners/12")).toBe("/partners/12");
    expect(vendorLinkedPage("/billing-settings/1054/12")).toBe("/billing-settings/1054/12");
    expect(vendorLinkedPage("/onboarding/vendor?step=services")).toBe("/onboarding/vendor?step=services");
  });
  it("does not turn arbitrary or unsafe links into embedded destinations", () => {
    for (const href of ["//evil.test/partners/1", "https://evil.test/partners/1", "/partners/0", "/partners/1/edit", "/partners/9007199254740992", "/billing-settings/1/0", "/mapping", "/onboarding/vendor/other", null]) expect(vendorLinkedPage(href)).toBeNull();
  });
});
