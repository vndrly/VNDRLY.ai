import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GateRecentShiftNotes from "./gate-recent-shift-notes";
const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: api.request }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, vendorId: 4, activeMembershipId: 2 } }) }));
beforeEach(() => { api.request.mockReset(); });
afterEach(cleanup);
function mount() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><GateRecentShiftNotes stationId="gate-2" siteId={9} /></QueryClientProvider>); }
it("reads current and previous watch notes only when expanded, including unsigned notes", async () => {
 api.request.mockResolvedValue({notes:[{id:"current",authorName:"Current operator",text:"Truck arrived",createdAt:"2026-12-13T10:00:00Z"},{id:"previous",authorName:"Previous operator",text:"West lane closed",createdAt:"2026-12-13T01:00:00Z"}]});
 mount();expect(api.request).not.toHaveBeenCalled();
 fireEvent.click(screen.getByText("Read shift notes"));
 expect(await screen.findByText("Truck arrived")).toBeTruthy();
 expect(screen.getByText("West lane closed")).toBeTruthy();
 expect(api.request).toHaveBeenCalledWith("/gate-2/notes/recent");
 expect(screen.getByRole("link",{name:"All shift notes ›"}).getAttribute("href")).toBe("/gate/shift-notes?stationId=gate-2&siteId=9");
});
it("retains the archive link when recent notes fail", async () => {
 api.request.mockRejectedValue(new Error("offline"));mount();fireEvent.click(screen.getByText("Read shift notes"));
 await waitFor(()=>expect(api.request).toHaveBeenCalledWith("/gate-2/notes/recent"));
 expect(screen.getByRole("link",{name:"All shift notes ›"})).toBeTruthy();
});
