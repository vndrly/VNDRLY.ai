import {beforeEach, expect, it, vi} from "vitest";

const env = vi.hoisted(() => ({native: null as any, platform: "ios", execution: "standalone"}));
vi.mock("expo", () => ({requireOptionalNativeModule: () => env.native}));
vi.mock("react-native", () => ({Platform: {get OS() {return env.platform;}}}));
vi.mock("expo-constants", () => ({default: {get executionEnvironment() {return env.execution;}}, ExecutionEnvironment: {StoreClient: "storeClient"}}));

beforeEach(() => {vi.resetModules(); env.native = null; env.platform = "ios"; env.execution = "standalone";});

it("does not invoke the unsafe icon setter exposed by installed older iOS builds", async () => {
  const legacy = vi.fn(() => {throw Error("Native private UIKit call");});
  env.native = {setAppIcon: legacy};
  const {applyAppIcon} = await import("./dynamic-app-icon");
  expect(applyAppIcon("vndrly")).toBe(false);
  expect(applyAppIcon("baker")).toBe(false);
  expect(legacy).not.toHaveBeenCalled();
});

it("uses the safe native capability and preserves the default icon reset", async () => {
  const safe = vi.fn(async (name: string) => name);
  env.native = {setAppIconSafely: safe};
  const {applyAppIcon} = await import("./dynamic-app-icon");
  expect(applyAppIcon("vndrly")).toBe(true);
  expect(applyAppIcon("mach")).toBe(true);
  expect(safe.mock.calls).toEqual([["DEFAULT"], ["mach"]]);
});

it("contains rejected icon requests without an unhandled rejection at login", async () => {
  env.native = {setAppIconSafely: vi.fn(async () => {throw Error("Icon unavailable");})};
  const {applyAppIcon} = await import("./dynamic-app-icon");
  expect(applyAppIcon("baker")).toBe(true);
  await Promise.resolve();
});

it("does not request native icon changes in Expo Go or web", async () => {
  const safe = vi.fn(); env.native = {setAppIconSafely: safe}; env.execution = "storeClient";
  const {applyAppIcon} = await import("./dynamic-app-icon");
  expect(applyAppIcon("mach")).toBe(false);
  expect(safe).not.toHaveBeenCalled();
});
