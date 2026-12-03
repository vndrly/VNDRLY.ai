import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { notificationReadUrl } from "./notifications-api";

beforeEach(() => {
  vi.stubEnv("DEV", true);
  vi.stubEnv("VITE_API_PROXY_TARGET", "http://localhost:8080");
});
afterEach(() => vi.unstubAllEnvs());

it("separates local inbox reads while preserving query parameters", () => {
  expect(notificationReadUrl("/api/notifications/unread-count", "http://localhost:5173")).toBe("http://localhost:8080/api/notifications/unread-count");
  expect(notificationReadUrl("/api/notifications?limit=100", "http://localhost:5173")).toBe("http://localhost:8080/api/notifications?limit=100");
});
it("keeps local cookies on the same hostname even when the proxy uses a loopback IP", () => {
  vi.stubEnv("VITE_API_PROXY_TARGET", "http://127.0.0.1:8080");
  expect(notificationReadUrl("/api/notifications", "http://localhost:5173")).toBe("http://localhost:8080/api/notifications");
});
it("does not reroute actions, preferences, streams or unrelated reads", () => {
  for (const path of ["/api/notifications/3/read", "/api/notifications/read-all", "/api/notifications/preferences", "/api/notifications/events", "/api/auth/me"])
    expect(notificationReadUrl(path, "http://localhost:5173")).toBe(path);
});
it("leaves production and native embedded origins unchanged", () => {
  expect(notificationReadUrl("/api/notifications", "http://localhost:8081")).toBe("/api/notifications");
  expect(notificationReadUrl("/api/notifications", "https://vndrly.ai")).toBe("/api/notifications");
  vi.stubEnv("DEV", false);
  expect(notificationReadUrl("/api/notifications", "http://localhost:5173")).toBe("/api/notifications");
});
it("does not bypass a noncanonical or credential-bearing proxy target", () => {
  for (const target of ["https://vndrly.ai", "http://localhost:9000", "http://user:password@localhost:8080", "http://localhost:8080/other", "http://localhost:8080?other=1", "http://localhost:8080/#other"]){
    vi.stubEnv("VITE_API_PROXY_TARGET", target);
    expect(notificationReadUrl("/api/notifications", "http://localhost:5173")).toBe("/api/notifications");
  }
});
