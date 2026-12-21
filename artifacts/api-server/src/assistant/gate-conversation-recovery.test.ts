import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findActiveVisitors, resolveGateCheckInCandidate } from "./natural-voice-write-tools";
const fetchMock = vi.fn();
const actor = { userId: 10, role: "vendor", vendorId: 22, vendorRole: "gatekeeper" };
const previous = { id: 44, firstName: "Bob", lastName: "Villa", company: "Fixture Co", siteLocationId: 9, vehiclePlate: "51D4A1", plateState: "OK", checkInTime: "2026-11-12T10:00:00Z", checkOutTime: null };
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const respond = (rows: unknown[]) => ({ ok: true, json: async () => rows });
it("finds an active plate with punctuation and keeps the state and site filters", async () => {
  fetchMock.mockResolvedValue(respond([previous, { ...previous, id: 45, plateState: "TX" }]));
  const result = JSON.parse(await findActiveVisitors({ vehiclePlate: "51D-4A1", plateState: "Oklahoma", siteLocationId: 9 }, actor));
  expect(result.matches).toMatchObject([{ id: 44, plateState: "OK" }]);
  expect(result.needsChoice).toBe(false);
  const url = new URL(fetchMock.mock.calls[0][0]);
  expect(url.searchParams.get("vehiclePlate")).toBe("51D4A1");
  expect(url.searchParams.get("plateState")).toBe("OK");
  expect(url.searchParams.get("siteLocationId")).toBe("9");
});
it("does not combine a corrected driver's first name with the previous driver's last name", async () => {
  fetchMock.mockResolvedValue(respond([previous]));
  const result = JSON.parse(await resolveGateCheckInCandidate({ vehiclePlate: "51D-4A1", plateState: "OK", firstName: "Alice", siteLocationId: 9 }, actor));
  expect(result.draft).toMatchObject({ firstName: "Alice", company: "Fixture Co", vehiclePlate: "51D4A1", siteLocationId: 9 });
  expect(result.draft.lastName).toBeUndefined();
  expect(result.missing).toContain("lastName");
});
it("does not borrow the old driver when the user corrects the company", async () => {
  fetchMock.mockResolvedValue(respond([previous]));
  const result = JSON.parse(await resolveGateCheckInCandidate({ vehiclePlate: "51D4A1", plateState: "OK", company: "Other Fixture", siteLocationId: 9 }, actor));
  expect(result.draft.company).toBe("Other Fixture");
  expect(result.draft.firstName).toBeUndefined();
  expect(result.draft.lastName).toBeUndefined();
  expect(result.missing).toEqual(expect.arrayContaining(["firstName", "lastName"]));
});
it("fills an unchanged returning driver's full identity", async () => {
  fetchMock.mockResolvedValue(respond([previous]));
  const result = JSON.parse(await resolveGateCheckInCandidate({ vehiclePlate: "51D4A1", plateState: "OK", firstName: "Bob", siteLocationId: 9 }, actor));
  expect(result.draft).toMatchObject({ firstName: "Bob", lastName: "Villa", company: "Fixture Co" });
});

it("exposes plate-state disambiguation through both web and native production packs", async () => {
  const { toolsForRealtime } = await import("./tool-packs");
  for (const path of ["/gate", "/mobile/gate", "/work-hub/askv", "/mobile/askv"]) {
    const pack = toolsForRealtime({ role: "vendor", membershipRole: "admin", path, workflow: "gate" });
    for (const name of ["find_active_visitors", "prepare_visitor_check_out"]) {
      const tool = pack.find(tool => tool.name === name);
      expect(tool?.inputSchema.properties).toHaveProperty("plateState");
      expect(tool?.inputSchema.properties).toHaveProperty("vehiclePlate");
    }
  }
});

it("resolves a returning plate when its state is spoken in full", async () => {
  fetchMock.mockResolvedValue(respond([previous]));
  const result = JSON.parse(await resolveGateCheckInCandidate({ vehiclePlate: "51D4A1", plateState: "Oklahoma", siteLocationId: 9 }, actor));
  expect(result.draft).toMatchObject({ firstName: "Bob", lastName: "Villa", plateState: "OK" });
});
it("does not discard an unrecognized supplied plate-state filter", async () => {
  fetchMock.mockResolvedValue(respond([previous]));
  expect(JSON.parse(await findActiveVisitors({ vehiclePlate: "51D4A1", plateState: "not-a-state" }, actor))).toMatchObject({ ok: false });
  expect(fetchMock).not.toHaveBeenCalled();
});
