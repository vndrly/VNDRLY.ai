import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import SiteMapPage from "./site-map";
const env = vi.hoisted(() => ({ failed: false, retry: vi.fn() }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, role: "admin", activeMembershipId: 1 } }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#efb81f" }) }));
vi.mock("@workspace/api-client-react", async original => ({ ...await original<any>(), useListSiteLocations: () => ({ data: env.failed ? undefined : [{ id: 1, name: "Test site", latitude: 35, longitude: -97 }], isPending: false, isError: env.failed, refetch: env.retry }) }));
vi.mock("@/lib/visits-api", () => ({ visitsApi: { list: async () => [] } }));
vi.mock("@/components/mapbox-map", () => ({ MapboxMap: () => <div>Map</div> }));
vi.mock("@/components/map/recent-tickets-card", () => ({ RecentTicketsCard: () => null }));
vi.mock("@/components/map/map-compliance-issues-card", () => ({ MapComplianceIssuesCard: () => null }));
vi.mock("@/components/map/site-map-toolbox", () => ({ default: () => null }));
afterEach(() => { env.failed = false; vi.unstubAllGlobals(); vi.clearAllMocks(); });
function mount() { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SiteMapPage /></QueryClientProvider>); }
it("refreshes the overview endpoint while All sites overview is selected", async () => {
  const fetcher = vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes("overview") ? { sites: [], employees: [] } : { site: { id: 1, latitude: 35, longitude: -97 }, employees: [] } }));
  vi.stubGlobal("fetch", fetcher); mount();
  fireEvent.click(screen.getByRole("checkbox", { name: "All sites overview" }));
  await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.endsWith("/site-map/overview"))).toBe(true));
  const refresh = screen.getByTestId("button-site-map-refresh");
  await waitFor(() => expect((refresh as HTMLButtonElement).disabled).toBe(false));
  const reads = () => fetcher.mock.calls.filter(([url]) => url.endsWith("/site-map/overview")).length;
  const before = reads(); fireEvent.click(refresh);
  await waitFor(() => expect(reads()).toBe(before + 1));
});
it("shows a site-list failure with Retry instead of claiming no sites exist", () => {
  env.failed = true; mount();
  expect(screen.getByRole("alert").textContent).toContain("Site locations could not be loaded");
  expect(screen.queryByText("No site locations with coordinates yet.")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry sites" }));
  expect(env.retry).toHaveBeenCalledOnce();
});
