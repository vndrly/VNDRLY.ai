import React from "react";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
const m = vi.hoisted(() => ({ fetch: vi.fn(), generation: 1, users: new Set<() => void>() }));
vi.mock("@/lib/api", () => ({ apiFetch: m.fetch }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { id: 7, vendorId: 9, activeMembershipId: 3 } }),
}));
vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({ generation: m.generation }),
  isAuthScopeCurrent: (scope: { generation: number }) => scope.generation === m.generation,
  subscribeUser: (listener: () => void) => { m.users.add(listener); return () => m.users.delete(listener); },
  subscribeToken: () => () => {},
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("react-native", () => ({
  AppState: {
    currentState: "active",
    addEventListener: () => ({ remove: () => {} }),
  },
}));
import { useFormCampaigns } from "@/lib/use-form-campaigns";
afterEach(() => {
  cleanup();
  m.fetch.mockReset();
  m.generation = 1;
  m.users.clear();
  vi.useRealTimers();
});
it("does not read or poll an inactive tab, and loads when it becomes active",async()=>{
  vi.useFakeTimers();
  m.fetch.mockResolvedValue({items:[]});
  const hook=renderHook(({enabled})=>useFormCampaigns("/library/assignments",value=>value,enabled),{initialProps:{enabled:false}});
  await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});
  expect(m.fetch).not.toHaveBeenCalled();
  await act(async()=>hook.rerender({enabled:true}));
  expect(m.fetch).toHaveBeenCalledTimes(1);
  await act(async()=>hook.rerender({enabled:false}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});
  expect(m.fetch).toHaveBeenCalledTimes(1);
});
it("restarts a read after scope refresh even when the user/company key is unchanged", async () => {
  let finishOld!: (value: unknown) => void;
  m.fetch.mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValue({ title: "Current authorized result" });
  const h = renderHook(() => useFormCampaigns("/work-crews", value => value as { title: string }));
  await waitFor(() => expect(m.fetch).toHaveBeenCalledOnce());
  act(() => { m.generation += 1; m.users.forEach(listener => listener()); });
  await waitFor(() => expect(h.result.current.data?.title).toBe("Current authorized result"));
  expect(m.fetch).toHaveBeenCalledTimes(2);
  await act(async () => finishOld({ title: "Obsolete result" }));
  expect(h.result.current.data?.title).toBe("Current authorized result");
});
it("loads a new instance immediately and never installs an old read into its page", async () => {
  let resolveA: (v: any) => void = () => {};
  m.fetch.mockImplementation((path: string) =>
    path.endsWith("/a")
      ? new Promise((r) => (resolveA = r))
      : Promise.resolve({ instanceId: "b", title: "B" }),
  );
  const h = renderHook(
    ({ id }) =>
      useFormCampaigns(
        `/instances/${id}`,
        (x) => x as { instanceId: string; title: string },
      ),
    { initialProps: { id: "a" } },
  );
  await waitFor(() => expect(m.fetch).toHaveBeenCalledOnce());
  h.rerender({ id: "b" });
  await waitFor(() => expect(h.result.current.data?.instanceId).toBe("b"));
  await act(async () => resolveA({ instanceId: "a", title: "A" }));
  expect(h.result.current.data).toEqual({ instanceId: "b", title: "B" });
});
it("refuses a mismatched canonical instance", async () => {
  m.fetch.mockResolvedValue({ instanceId: "other" });
  const h = renderHook(() =>
    useFormCampaigns("/instances/requested", (x) => x),
  );
  await waitFor(() =>
    expect(h.result.current.error).toContain("does not match"),
  );
  expect(h.result.current.data).toBeNull();
});
