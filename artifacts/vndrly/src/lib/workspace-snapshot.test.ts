import { beforeEach, expect, it, vi } from "vitest";
import { hydrate, QueryClient } from "@tanstack/react-query";
import { restoreWorkspaceSnapshot, saveWorkspaceSnapshot } from "./workspace-snapshot";

beforeEach(() => localStorage.clear());

it("restores last values immediately and saves live replacements", async () => {
  const first = new QueryClient();
  restoreWorkspaceSnapshot(first, "midcon");
  first.setQueryData(["/api/dashboard/summary"], { count: 8 });
  saveWorkspaceSnapshot(first, "midcon");
  const next = new QueryClient();
  hydrate(next, restoreWorkspaceSnapshot(next, "midcon"));
  expect(next.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 8 });
  expect(next.getQueryState(["/api/dashboard/summary"])?.isInvalidated).toBe(true);
  await next.fetchQuery({ queryKey: ["/api/dashboard/summary"], queryFn: async () => ({ count: 9 }) });
  saveWorkspaceSnapshot(next, "midcon");
  const final = new QueryClient();
  hydrate(final, restoreWorkspaceSnapshot(final, "midcon"));
  expect(final.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 9 });
});

it("separates company caches across all page projections", () => {
  const client = new QueryClient();
  restoreWorkspaceSnapshot(client, "one");
  client.setQueryData(["/api/dashboard/summary"], { count: 8 });
  client.setQueryData(["private-unrelated"], "excluded");
  saveWorkspaceSnapshot(client, "one");
  expect(restoreWorkspaceSnapshot(client, "two")).toBeUndefined();
  expect(client.getQueryData(["/api/dashboard/summary"])).toBeUndefined();
  saveWorkspaceSnapshot(client, "one"); // old company's unmount cannot overwrite its snapshot
  const back = new QueryClient();
  hydrate(back, restoreWorkspaceSnapshot(back, "one"));
  expect(back.getQueryData(["/api/dashboard/summary"])).toEqual({ count: 8 });
  expect(back.getQueryData(["private-unrelated"])).toBe("excluded");
});

it("keeps rendering available when storage fails", () => {
  const client = new QueryClient();
  const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("disabled"); });
  expect(() => restoreWorkspaceSnapshot(client, "one")).not.toThrow();
  spy.mockRestore();
});

it("keeps a page snapshot after its unused query is garbage collected", () => {
  const client = new QueryClient();
  restoreWorkspaceSnapshot(client, "one");
  client.setQueryData(["/api/work-hub/calendar"], { count: 6 });
  saveWorkspaceSnapshot(client, "one");
  client.removeQueries({ queryKey: ["/api/work-hub/calendar"] });
  saveWorkspaceSnapshot(client, "one");
  const next = new QueryClient();
  hydrate(next, restoreWorkspaceSnapshot(next, "one"));
  expect(next.getQueryData(["/api/work-hub/calendar"])).toEqual({ count: 6 });
});
