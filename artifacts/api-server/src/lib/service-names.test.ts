import { expect, it } from "vitest";
import { siteSecurityServiceNames } from "./service-names";
it("uses Site Security without changing codes, IDs or source evidence", () => {
  expect(siteSecurityServiceNames({ id: 210, name: " Gatekeeping ", category: "Gate Operations", code: "gatekeeping" })).toEqual({ id: 210, name: "Site Security", category: "Site Security", code: "gatekeeping" });
  expect(siteSecurityServiceNames({ name: "Welding", category: "Field work" })).toEqual({ name: "Welding", category: "Field work" });
});
