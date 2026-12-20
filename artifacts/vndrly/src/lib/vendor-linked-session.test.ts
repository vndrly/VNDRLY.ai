import { afterEach, describe, expect, it, vi } from "vitest";
const originalFetch = window.fetch;
afterEach(() => { window.fetch = originalFetch; window.history.replaceState({}, "", "/"); vi.resetModules(); });
describe("original vendor linked-page session integration", () => {
  it.each(["/partners/12", "/billing-settings/1054/12", "/onboarding/vendor"]) ("uses the existing native bearer bridge for %s", async path => {
    vi.resetModules();
    window.history.replaceState({}, "", `${path}?gateDashboardEmbed=1`);
    const original = vi.fn().mockResolvedValue(new Response("{}"));
    window.fetch = original;
    (window as Window & { __gateDashboardSession?: string }).__gateDashboardSession = "synthetic-native-session";
    const bridge = await import("./gate-dashboard-session");
    expect(bridge.embeddedGatePage).toBe(true);
    expect(await bridge.prepareGateDashboardSession()).toBe(true);
    await window.fetch("/api/auth/me");
    expect(new Headers(original.mock.calls[0][1].headers).get("Authorization")).toBe("Bearer synthetic-native-session");
    expect(original.mock.calls[0][1].credentials).toBe("omit");
    await window.fetch("https://external.invalid/api/auth/me");
    expect(original.mock.calls[1][1]).toBeUndefined();
  });
  it.each(["/partners/0", "/partners/12/edit", "/billing-settings/1/0", "/onboarding/vendor/other"]) ("keeps unrelated destinations outside the bridge: %s", async path => {
    vi.resetModules(); window.history.replaceState({}, "", `${path}?gateDashboardEmbed=1`);
    expect((await import("./gate-dashboard-session")).embeddedGatePage).toBe(false);
  });
});
