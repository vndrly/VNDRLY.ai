import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import GateWatchSummary from "./gate-watch-summary";
const m = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: m.request }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, vendorId: 4, activeMembershipId: 2 } }) }));
beforeEach(() => { m.request.mockReset(); });
afterEach(cleanup);
function mount(current: any) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateWatchSummary stationId="gate-1" current={current} /></QueryClientProvider>); }
it("shows only the signed-in operator's watch time and the actual previous handoff", async () => {
  const startedAt = new Date(Date.now() - 90 * 60000).toISOString();
  m.request.mockImplementation(async (path: string) => path.endsWith("/roster") ? { roster: [{ userId: 7, startedAt }] } : { rows: [{ outgoing_name: "Previous operator", acknowledged_at: new Date().toISOString(), notes: "West lane needs attention", snapshot: { openItems: [{ status: "open" }] } }] });
  mount({ shift: { operator_id: 7, started_at: new Date(Date.now() - 90 * 60000).toISOString() } });
  expect(await screen.findByText("1h 30m")).toBeTruthy();
  expect(await screen.findByText("West lane needs attention")).toBeTruthy();
  expect(m.request).toHaveBeenCalledWith("/gate-1/notes?days=30");
});
it("does not count another operator's hours or turn failed notes into an empty handoff", async () => {
  m.request.mockImplementation(async (path: string) => { if (path.endsWith("/roster")) return { roster: [{ userId: 8, startedAt: new Date().toISOString() }] }; throw new Error("offline"); });
  mount({ shift: { operator_id: 8, started_at: new Date(Date.now() - 60 * 60000).toISOString() } });
  expect(await screen.findByText("Not on watch")).toBeTruthy();
  expect(await screen.findByText("Handoff notes unavailable.")).toBeTruthy();
  expect(screen.queryByText("No recorded handoff in the last 30 days.")).toBeNull();
});
it("expands the all-gates watch count and uses a text Handoff action for the owner",async()=>{
  const onHandoff=vi.fn(),onAssume=vi.fn();
  m.request.mockImplementation(async(path:string)=>path==="/watches"?{watches:[{userId:7,name:"Tasha Greene",stationId:"gate-1",siteName:"Antelope Draw",gateName:"Main Gate"},{userId:8,name:"Nadia Farouk",stationId:"gate-2",siteName:"Coyote Ridge",gateName:"East Gate"}]}:path.endsWith("/roster")?{roster:[]}:{rows:[]});
  render(<QueryClientProvider client={new QueryClient()}><GateWatchSummary stationId="gate-1" current={{shift:{operator_id:7}} as any} onAssume={onAssume} onHandoff={onHandoff}/></QueryClientProvider>);
  const disclosure=await screen.findByText("On watch");
  await screen.findByText("2");fireEvent.click(disclosure);
  expect(screen.getByText("Nadia Farouk")).toBeTruthy();expect(screen.getByText("Coyote Ridge · East Gate")).toBeTruthy();
  const handoff=screen.getByRole("button",{name:"Handoff"});expect(handoff.getAttribute("data-active")).toBe("true");fireEvent.click(handoff);
  expect(onHandoff).toHaveBeenCalledOnce();expect(onAssume).not.toHaveBeenCalled();
});
