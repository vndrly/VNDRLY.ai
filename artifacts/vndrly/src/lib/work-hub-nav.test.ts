import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getWorkHubNavItems, getWorkHubReturnPath, isWorkHubPath } from "./work-hub-nav";

describe("Work Hub navigation", () => {
  it("recognizes module routes and deep links", () => {
    expect(isWorkHubPath("/work-hub/channels/dispatch/messages/42")).toBe(true);
    expect(isWorkHubPath("/tickets/42")).toBe(false);
    expect(isWorkHubPath("/equipment-tracking")).toBe(false);
  });

  it("provides the focused modules to every authenticated role", () => {
    for (const role of ["admin", "partner", "vendor", "field_employee"]) {
      expect(getWorkHubNavItems(role).map((item) => item.key)).toEqual([
        "activity",
      ]);
    }
  });

  it("keeps Equipment & Tracking outside Work Hub navigation", () => {
    expect(getWorkHubNavItems(undefined, "MidCon Solutions").some(item=>item.key==="assets")).toBe(false);
  });

  it("keeps the Work Hub entry in the shared navigation for every portal role", () => {
    const layout = readFileSync(resolve(__dirname, "../components/layout.tsx"), "utf8");
    expect(layout).toContain('{ href: "/work-hub", label: "Work Hub"');
    const products = readFileSync(resolve(__dirname, "../components/product-navigation.tsx"), "utf8");
    expect(layout).toContain('<ProductNavigation');
    expect(products).toContain('testId={`nav-${item.key}`}');
    expect(layout).toContain('if (user.role === "vendor" && user.vendorId)');
    expect(layout).toContain('if (user.role === "partner" && user.partnerId)');
    expect(layout).toContain('if (user.role === "admin")');
  });

  it("restores a safe prior app location", () => {
    expect(getWorkHubReturnPath("/tickets/8")).toBe("/tickets/8");
    expect(getWorkHubReturnPath("/work-hub/tasks")).toBe("/");
    expect(getWorkHubReturnPath("https://evil.example")).toBe("/");
  });
});
