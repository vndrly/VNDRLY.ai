import { expect, it } from "vitest";
import { gateStaffDrives, latestGateStaffMotion } from "./gate-staff-drives";
import type { WorkLocation } from "./gate-post-policy";

const start = Date.parse("2026-12-02T12:00:00Z");
const fix = (seconds: number, longitude: number, speedMps?: number): WorkLocation => ({
  latitude: 35, longitude, accuracy: 5, capturedAt: new Date(start + seconds * 1000).toISOString(), speedMps,
});

it("distinguishes unavailable speed from a measured stop and bounds stop time by consecutive fixes", () => {
  expect(latestGateStaffMotion([fix(0, -97)])).toBeNull();
  const stopped = latestGateStaffMotion([fix(120, -97, 0), fix(60, -97, 0), fix(0, -97, 0)]);
  expect(stopped).toMatchObject({ state: "stopped", speedMps: 0, stoppedSince: fix(0, -97).capturedAt });
  expect(latestGateStaffMotion([{ ...fix(0, -97, 10), accuracy: 200 }])).toBeNull();
});

it("automatically starts a phone route, finishes at a stop and leaves gaps unconnected", () => {
  const fixes = [fix(0, -97, 0), fix(60, -96.99, 15), fix(120, -96.98, 15), fix(180, -96.98, 0), fix(240, -96.98, 0)];
  const routes = gateStaffDrives(fixes, new Date(start + 240000));
  expect(routes).toHaveLength(1);
  expect(routes[0]).toMatchObject({ startedAt: fixes[0].capturedAt, endedAt: fixes[2].capturedAt });
  expect(routes[0].coordinates).toHaveLength(3);
  const later = [...fixes, fix(900, -96, 15), fix(960, -95.99, 15)];
  expect(gateStaffDrives(later, new Date(start + 960000))).toHaveLength(2);
});
