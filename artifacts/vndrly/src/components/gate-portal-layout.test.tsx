import { expect, it } from "vitest";
import { GATE_PORTAL_TABS } from "./gate-portal-layout";
it("matches the single iOS Site Security workspace without separate legacy page tabs", () => {
  expect(GATE_PORTAL_TABS.map(tab => [tab.testId, tab.href])).toEqual([["tab-gate-home", "/site-security"], ["tab-gate-work-hub", "/work-hub"]]);
  expect(GATE_PORTAL_TABS[0].match?.("/gate/history")).toBe(true);
});
