import { beforeEach, describe, expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({ values: new Map<string, string>(), set: vi.fn(), os: "ios" }));
vi.mock("react-native", () => ({ Platform: { get OS() { return fake.os; } } }));
vi.mock("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: "device-only",
  getItemAsync: async (key: string) => fake.values.get(key) ?? null,
  setItemAsync: async (key: string, raw: string, options: unknown) => { fake.set(key, raw, options); fake.values.set(key, raw); },
  deleteItemAsync: async (key: string) => { fake.values.delete(key); },
}));
import { readPendingGateCheckIn, writePendingGateCheckIn, clearPendingGateCheckIn } from "./gate-check-in-pending";
beforeEach(() => { fake.values.clear(); fake.set.mockClear(); });
describe("durable native check-in receipt", () => {
  it("retains unknown then known receipts using the device-only Keychain policy", async () => {
    const key="vndrly.gate-check-in.synthetic-actor";
    await writePendingGateCheckIn(key, { fingerprint: "synthetic", flags: [] });
    expect(await readPendingGateCheckIn(key)).toEqual({ fingerprint: "synthetic", flags: [] });
    await writePendingGateCheckIn(key, { fingerprint: "synthetic", visitId: 88, flags: ["Synthetic flag"] });
    expect(await readPendingGateCheckIn(key)).toMatchObject({ visitId: 88 });
    expect(fake.set).toHaveBeenLastCalledWith(key, expect.any(String), { keychainAccessible: "device-only" });
    await clearPendingGateCheckIn(key);
    expect(await readPendingGateCheckIn(key)).toBeNull();
  });
  it("isolates accounts and fails closed on an invalid saved receipt", async () => {
    await writePendingGateCheckIn("actor-a", { fingerprint: "synthetic", flags: [] });
    expect(await readPendingGateCheckIn("actor-b")).toBeNull();
    fake.values.set("actor-a", JSON.stringify({fingerprint:"synthetic",visitId:-1,flags:[]}));
    await expect(readPendingGateCheckIn("actor-a")).rejects.toThrow("retained check-in receipt is invalid");
  });
});
