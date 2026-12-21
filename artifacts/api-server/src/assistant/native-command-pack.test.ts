import { expect, it } from "vitest";
import { toolsForRealtime } from "./tool-packs";
it.each(["vendor", "partner", "field_employee", "admin"])("gives %s the same authorized command pack on native and web Ask V", role => {
  for (const membershipRole of ["admin", "member"]) {
    const expected = toolsForRealtime({ role, membershipRole, path: "/work-hub/askv" }).map(tool => tool.name).sort();
    for (const path of ["/mobile/askv", "/native/askv", "/askv", "/mobile/askv?conversation=42"]) {
      expect(toolsForRealtime({ role, membershipRole, path }).map(tool => tool.name).sort(), path).toEqual(expected);
    }
  }
});
it("keeps native command discovery separate from Gate billing write authority", () => {
  for (const path of ["/mobile/askv", "/work-hub/askv"]) {
    const names = toolsForRealtime({ role: "vendor", membershipRole: "member", path }).map(tool => tool.name);
    expect(names).not.toContain("invoice_gate_post");
    expect(names).not.toContain("configure_gate_daily_billing");
  }
});
