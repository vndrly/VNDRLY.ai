import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const env = vi.hoisted(() => ({ ipad: false, request: vi.fn() }));
vi.mock("react-native", async (importOriginal) => {
  const native = await importOriginal<typeof import("react-native")>();
  return {
    ...native,
    Platform: {
      ...native.Platform,
      OS: "ios",
      get isPad() {
        return env.ipad;
      },
    },
    useWindowDimensions: () => ({
      width: 600,
      height: 900,
      scale: 1,
      fontScale: 1,
    }),
  };
});
vi.mock("react-native-svg", () => ({
  default: ({ children }: any) => <svg>{children}</svg>,
  Defs: ({ children }: any) => <defs>{children}</defs>,
  LinearGradient: ({ children }: any) => (
    <linearGradient>{children}</linearGradient>
  ),
  Stop: () => null,
  Path: () => null,
}));
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: env.request }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { id: 1, vendorId: 2 } }),
}));
vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({ foreground: "white", primary: "orange", card: "black" }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      key === "changeOver.site"
        ? "Site"
        : key === "changeOver.gate"
          ? "Gate"
          : key,
  }),
}));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(async () => ({ gateIds: [] })) }));
import GateSiteGateSelect from "./GateSiteGateSelect";
const serveGates = () => env.request.mockImplementation(async (path: string) => path === "/sites?mode=history" ? { sites: [{ id: 1 }, { id: 2 }] } : path === "/stations?siteId=1&mode=history" ? { stations: [{ id: "a", name: "East" }] } : path === "/stations?siteId=2&mode=history" ? { stations: [{ id: "b", name: "West", active: false }] } : {});
afterEach(() => { cleanup(); env.request.mockReset(); });
it.each([
  [false, 375],
  [true, 375],
])(
  "keeps a readable selector within phone/tablet width (%s)",
  async (ipad, width) => {
    env.ipad = ipad as boolean;
    serveGates();
    const change = vi.fn();
    render(
      <QueryClientProvider
        client={
          new QueryClient({
            defaultOptions: { queries: { retry: false, gcTime: 0 } },
          })
        }
      >
        <GateSiteGateSelect
          sites={[
            { id: 1, name: "Site A" },
            { id: 2, name: "Site B" },
          ]}
          siteId={1}
          gate={{ id: "a", name: "East" }}
          onChange={change}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("site-gate-control").style.width).toBe(
      `${width}px`,
    );
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("site-gate-selector"));
    fireEvent.click(await screen.findByText("Site B | West"));
    expect(change).toHaveBeenCalledWith(2, "b");
  },
);

it("uses Site | Gate for Check-in, loads the directory on demand, and shows inactive gates and GPS evidence", async () => {
  serveGates();
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><GateSiteGateSelect compact stationOnly sites={[{id:1,name:"Site A"},{id:2,name:"Site B"}]} siteId={1} gate={{id:"a",name:"East"}} gpsStatus="mismatch" gpsLabel="Outside fence" gpsDetail="2 miles away" onChange={change} /></QueryClientProvider>);
  const selector = screen.getByTestId("site-gate-selector");
  expect(selector.getAttribute("aria-label")).toContain("Outside fence");
  expect(selector.textContent).toBe("Site A | East");
  expect(env.request).not.toHaveBeenCalled();
  fireEvent.click(selector);
  fireEvent.click(await screen.findByText("Site B | West"));
  expect(change).toHaveBeenCalledWith(2,"b");
});

it("formats all six requested labels and reuses loaded options on the next selector", async () => {
  const sites = [
    { id: 1, name: "Warwick Cactus 152" },
    { id: 2, name: "Longhorn Superior 420" },
    { id: 3, name: "Precision 550" },
    { id: 4, name: "San Roman Completions" },
  ];
  const stations = [
    [{ id: "a", name: "main gate" }],
    [{ id: "b", name: "Outer Circle" }, { id: "c", name: "Inner Circle" }],
    [{ id: "d", name: "Precision 550 Main Gate" }],
    [{ id: "e", name: "Warwick San Roman Completions 1" }, { id: "f", name: "Gate 2" }],
  ];
  env.request.mockImplementation(async (path: string) => path === "/sites?mode=history"
    ? { sites } : { stations: stations[Number(/siteId=(\d+)/.exec(path)?.[1]) - 1] });
  const client = new QueryClient();
  const mount = (allowedSites: typeof sites, name: string) => render(<QueryClientProvider client={client}>
    <GateSiteGateSelect stationOnly sites={allowedSites} siteId={4} gate={{ id: "e", name }} onChange={vi.fn()} />
  </QueryClientProvider>);
  const first = mount(sites, stations[3]![0]!.name);
  expect(screen.getByTestId("site-gate-selector").textContent).toBe("San Roman Completions | 1");
  expect(env.request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("site-gate-selector"));
  for (const label of ["Cactus 152 | Main Gate", "Longhorn Superior 420 | Outer Circle", "Longhorn Superior 420 | Inner Circle", "Precision 550 | Main Gate", "San Roman Completions | 2"]) {
    expect(await screen.findByText(label)).toBeTruthy();
  }
  expect(screen.getAllByText("San Roman Completions | 1")).toHaveLength(2);
  expect(env.request).toHaveBeenCalledTimes(5);
  first.unmount();
  const next = mount([], "");
  expect(screen.getByTestId("site-gate-selector").textContent).toBe("San Roman Completions | 1");
  next.rerender(<QueryClientProvider client={client}><GateSiteGateSelect stationOnly sites={sites} siteId={4} gate={{ id: "e", name: "" }} onChange={vi.fn()} /></QueryClientProvider>);
  fireEvent.click(screen.getByTestId("site-gate-selector"));
  expect(screen.getByText("San Roman Completions | 2")).toBeTruthy();
  expect(env.request).toHaveBeenCalledTimes(5);
});
