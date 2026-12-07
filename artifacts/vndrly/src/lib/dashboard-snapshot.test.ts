import { beforeEach, expect, it, vi } from "vitest";
import { hydrate, QueryClient } from "@tanstack/react-query";
import { restoreDashboardSnapshot, saveDashboardSnapshot } from "./dashboard-snapshot";

beforeEach(() => localStorage.clear());

it("restores last values immediately and saves live replacements", async () => {
  const first = new QueryClient();
  restoreDashboardSnapshot(first, "midcon");
  first.setQueryData(["/api/dashboard/summary"], { count: 8 });
  saveDashboardSnapshot(first, "midcon");
  const next = new QueryClient();
  hydrate(next, restoreDashboardSnapshot(next, "midcon"));
  expect(next.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 8 });
  expect(next.getQueryState(["/api/dashboard/summary"])?.dataUpdatedAt).toBe(1);
  await next.fetchQuery({ queryKey: ["/api/dashboard/summary"], queryFn: async () => ({ count: 9 }) });
  saveDashboardSnapshot(next, "midcon");
  const final = new QueryClient();
  hydrate(final, restoreDashboardSnapshot(final, "midcon"));
  expect(final.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 9 });
});

it("separates company caches and excludes unrelated data", () => {
  const client = new QueryClient();
  restoreDashboardSnapshot(client, "one");
  client.setQueryData(["/api/dashboard/summary"], { count: 8 });
  client.setQueryData(["private-unrelated"], "excluded");
  saveDashboardSnapshot(client, "one");
  expect(restoreDashboardSnapshot(client, "two")).toBeUndefined();
  expect(client.getQueryData(["/api/dashboard/summary"])).toBeUndefined();
  saveDashboardSnapshot(client, "one"); // old company's unmount cannot overwrite its snapshot
  const back = new QueryClient();
  hydrate(back, restoreDashboardSnapshot(back, "one"));
  expect(back.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 8 });
  expect(back.getQueryData(["private-unrelated"])).toBeUndefined();
});

it("keeps rendering available when storage fails", () => {
  const client = new QueryClient();
  const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("disabled"); });
  expect(() => restoreDashboardSnapshot(client, "one")).not.toThrow();
  spy.mockRestore();
});
