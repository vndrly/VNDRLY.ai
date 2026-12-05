import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: read }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, role: "admin" } }) }));
import { GateMapActivityPopup } from "./gate-map-activity-popup";
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
it("labels an inactive gate beside its name", async () => {
  read.mockResolvedValue({ stationId: "north", siteId: 1, scope: "linked_gates", generatedAt: "2026-10-30T16:00:00Z", startedAt: "2026-10-30T11:00:00Z", window: "24h", metrics: { checkIns: 0, checkOuts: 0, pendingAdmission: 0, itemsToReview: 0 } });
  render(<QueryClientProvider client={new QueryClient()}><GateMapActivityPopup stationId="north" siteId={1} siteName="Antelope" gateName="North Gate" active={false} userId={1} historical={false} es={false} onEnter={() => {}} onLeave={() => {}} /></QueryClientProvider>);
  expect(screen.getByText("Inactive").closest("strong")?.textContent).toBe("Antelope · North Gate · Inactive");
  await screen.findByText("Check-in records");
});
const data = { stationId: "a", siteId: 1, scope: "gate_attributed", generatedAt: "2026-10-28T20:00:00Z", startedAt: "2026-10-28T08:00:00Z", window: "current_shift", metrics: { checkIns: 4, checkOuts: 1, pendingAdmission: 5, itemsToReview: 6 } };
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateMapActivityPopup stationId="a" siteId={1} siteName="Site A" gateName="Main Gate" userId={1} historical es={false} onEnter={() => {}} onLeave={() => {}} /></QueryClientProvider>);
it("uses the watch-ending closure on an authorized gate's map card", async () => {
  read.mockImplementation(async (path: string) => {
    if (path === "/selector-options") return {
      sites: [{ id: 1, name: "Site A", supervisor: true }],
      gates: [{ id: "a", siteId: 1, name: "Main Gate", active: true, version: 2 }],
    };
    if (path === "/a/activity/closure-options") return { gates: [], defaultGateId: null, watch: { id: "watch-a", operatorName: "Synthetic gatekeeper" } };
    if (path === "/a/activity/status") return { active: false, stationId: "a", version: 3, endedWatchId: "watch-a", receivingGate: null };
    return data;
  });
  render(<QueryClientProvider client={new QueryClient()}><GateMapActivityPopup stationId="a" siteId={1}
    siteName="Site A" gateName="Main Gate" active userId={1} historical={false} es={false}
    manageOperatingStatus onEnter={() => {}} onLeave={() => {}} /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Close gate" }));
  expect(read.mock.calls.some(([path]) => path.endsWith("/activity/status"))).toBe(false);
  expect(await screen.findByText("This ends Synthetic gatekeeper’s watch.")).toBeTruthy();
  expect(screen.getByText("No gate taking over.")).toBeTruthy();
  const confirm = screen.getByRole("button", { name: "Close gate and end watch" });
  await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(confirm);
  await waitFor(() => expect(read).toHaveBeenCalledWith("/a/activity/status",
    { active: false, expectedVersion: 2, operationId: expect.any(String), expectedWatchId: "watch-a", expectedReceivingGateId: null }));
});
it("fetches the clicked gate, shows dashboard field counts and honestly labels current counts on a historical map", async () => {
  read.mockResolvedValue(data); show();
  expect(await screen.findByText("Check-in records")).toBeTruthy();
  expect(read).toHaveBeenCalledWith("/a/map-activity");
  expect(screen.queryByText("Current counts; map shows a historical time.")).toBeNull();
  expect(screen.getByText("Site A · Main Gate ·")).toBeTruthy();
  await waitFor(() => expect([...document.querySelectorAll("dd")].map(e => e.textContent)).toEqual(["4", "1", "5", "6"]));
});
it("keeps unknown count rows without loading or error notices", async () => {
  read.mockReturnValue(new Promise(() => {})); const view = show();
  expect(screen.queryByRole("status")).toBeNull(); view.unmount();
  read.mockRejectedValue(new Error("Unavailable")); show();
  await waitFor(() => expect(read).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).toBeNull();
  expect([...document.querySelectorAll("dd")].map(e => e.textContent)).toEqual(["—", "—", "—", "—"]);
});
it("rejects metrics returned for a different gate", async () => {
  read.mockResolvedValue({ ...data, stationId: "b" }); show();
  await waitFor(() => expect(read).toHaveBeenCalled()); expect(screen.queryByRole("alert")).toBeNull(); expect([...document.querySelectorAll("dd")].map(e => e.textContent)).toEqual(["—", "—", "—", "—"]);
});
it("renders genuine empty counts as zero", async () => {
  read.mockResolvedValue({ ...data, metrics: { checkIns: 0, checkOuts: 0, pendingAdmission: 0, itemsToReview: 0 } }); show();
  await waitFor(() => expect([...document.querySelectorAll("dd")].map(e => e.textContent)).toEqual(["0", "0", "0", "0"]));
});
it("renders Gate Entry header, counts and footer before the first response and keeps counts during polling", async () => {
  vi.useFakeTimers();
  const initial = Promise.withResolvers<typeof data>();
  const refresh = Promise.withResolvers<typeof data>();
  read.mockReturnValueOnce(initial.promise).mockReturnValueOnce(refresh.promise);
  const client = new QueryClient();
  const view = render(<QueryClientProvider client={client}>
    <GateMapActivityPopup stationId="a" siteId={1} siteName="Site A" gateName="Main Gate" userId={1}
      historical={false} es={false} onEnter={() => {}} onLeave={() => {}} gateEntryLayout action={<button>Edit Gate</button>} />
  </QueryClientProvider>);
  const values = () => [...view.container.querySelectorAll("dd")].map(cell => cell.textContent);
  try {
    expect(screen.getByRole("heading", { name: "Gate Entry" }).querySelector(".lucide-log-in")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit Gate" }).closest("footer")).toBeTruthy();
    expect([...view.container.querySelectorAll("dt")].map(term => term.textContent)).toEqual([
      "Check-in records", "Check-out records", "Pending admission", "Items to review",
    ]);
    expect(view.container.querySelectorAll("dt svg")).toHaveLength(4);
    expect(values()).toEqual(["—", "—", "—", "—"]);
    expect(screen.queryByRole("status")).toBeNull();

    initial.resolve(data);
    await act(async () => { await vi.advanceTimersByTimeAsync(5); });
    expect(values()).toEqual(["4", "1", "5", "6"]);

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(read).toHaveBeenCalledTimes(2);
    expect(values()).toEqual(["4", "1", "5", "6"]);
    expect(screen.queryByRole("status")).toBeNull();

    refresh.resolve({ ...data, metrics: { ...data.metrics, checkIns: 7 } });
    await act(async () => { await vi.advanceTimersByTimeAsync(5); });
    expect(values()).toEqual(["7", "1", "5", "6"]);
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});
it("shows compact confirmation in place of metrics and restores them on Cancel",async()=>{
  vi.stubGlobal("fetch",vi.fn(async()=>({ok:true,json:async()=>({gates:[{id:"a",siteId:1,name:"Main Gate",latitude:32,longitude:-102,geofenceRadiusM:150,active:true,version:2}]})})));
  read.mockResolvedValue(data);
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><GateMapActivityPopup stationId="a" siteId={1} siteName="Site A" gateName="Main Gate" active userId={1} historical={false} es={false} onEnter={()=>{}} onLeave={()=>{}}/></QueryClientProvider>);
  await screen.findByText("Check-in records");
  fireEvent.click(await screen.findByRole("button",{name:"Deactivate Main Gate"}));
  expect(screen.getByText(/Are you sure/)).toBeTruthy();expect(screen.queryByText("Check-in records")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Cancel"}));expect(screen.getByText("Check-in records")).toBeTruthy();
});
