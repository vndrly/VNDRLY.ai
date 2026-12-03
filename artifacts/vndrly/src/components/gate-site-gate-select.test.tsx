import { gateDashboardSelectorLabel, gateLocationLabel } from "@/lib/warwick-gate-label";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: api }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 1, vendorId: 7 } }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => ({ "changeOver.site": "Site", "changeOver.gate": "Gate", "changeOver.choose": "Choose" } as Record<string,string>)[key] ?? key }) }));
import GateSiteGateSelect from "./gate-site-gate-select";
afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); api.mockReset(); });

it("lists each site and gate together and changes both IDs in one selection", async () => {
  api.mockResolvedValue({ gates: [
    { id: "a1", siteId: 1, name: "Gate 1" }, { id: "a2", siteId: 1, name: "Gate 2" },
    { id: "b1", siteId: 2, name: "North" }, { id: "outside", siteId: 99, name: "Other company" },
  ] });
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}>
    <GateSiteGateSelect sites={[{id:1,name:"Site A"},{id:2,name:"Site B"}]} siteId={1} gate={{id:"a1",name:"Gate 1"}}
      onChange={change} gpsStatus="mismatch" />
  </QueryClientProvider>);
  await screen.findByRole("option", { name: "Site B" });
  const select = screen.getByRole("combobox", { name: "Site | Gate" });
  expect(within(select).getAllByRole("option").map(row => row.textContent)).toEqual(["Choose","Site A | Gate 1","Site A | Gate 2","Site B"]);
  expect(screen.getByTestId("gate-gps-indicator").contains(select)).toBe(true);
  expect(screen.getByTestId("gate-gps-indicator").getAttribute("data-gps-status")).toBe("mismatch");
  expect(within(screen.getByTestId("gate-gps-indicator")).queryByRole("status")).toBeNull();
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(select, { target: { value: "a2" } });
  expect(change).toHaveBeenLastCalledWith(1, "a2");
  fireEvent.change(select, { target: { value: "b1" } });
  expect(change).toHaveBeenLastCalledWith(2, "b1");
});

it("shows both directions of the San Roman series without repeating the site", () => {
  const outer = { id: "outer", siteId: 411, name: "Warwick San Roman Completions 1" };
  const inner = { id: "inner", siteId: 411, name: "Warwick San Roman Completions 2", topology: { parentGateId: outer.id } };
  const site = { name: "San Roman Completions" };
  expect(gateLocationLabel(site, outer, [outer, inner])).toBe("Warwick San Roman Completions 1>2");
  expect(gateLocationLabel(site, inner, [outer, inner])).toBe("Warwick San Roman Completions 2>1");
});

it("shows the full dashboard selection and each San Roman number while keeping the gate IDs", () => {
  const sites = [{ id: 1, name: "Longhorn Superior 420" }, { id: 2, name: "San Roman Completions" }];
  const gates = [
    { id: "outer", siteId: 1, name: "Outer Circle" },
    { id: "one", siteId: 2, name: "Warwick San Roman Completions 1" },
    { id: "two", siteId: 2, name: "Gate 2", topology: { parentGateId: "one" } },
  ];
  api.mockResolvedValue({ groupId: null, gates: [] });
  const onChange = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}>
    <GateSiteGateSelect sites={sites} siteId={1} gate={gates[0]} gateOptions={[gates[0], gates[2]]} onChange={onChange}
      additionalGateOptions={[{ ...gates[1], disabled: true }, { ...gates[2], disabled: true }]}
      stationOnly formatOptionLabel={gateDashboardSelectorLabel} />
  </QueryClientProvider>);
  const selector = screen.getByRole<HTMLSelectElement>("combobox", { name: "Site | Gate" });
  expect(selector.selectedOptions[0].textContent).toBe("Longhorn Superior 420 | Outer Circle");
  expect([...selector.options].map(option => option.textContent)).toEqual([
    "Choose", "Longhorn Superior 420 | Outer Circle", "San Roman Completions | 1", "San Roman Completions | 2",
  ]);
  expect(within(selector).getByRole<HTMLOptionElement>("option", { name: "San Roman Completions | 1" }).disabled).toBe(true);
  expect(within(selector).getByRole<HTMLOptionElement>("option", { name: "San Roman Completions | 2" }).disabled).toBe(false);
  fireEvent.change(selector, { target: { value: "two" } });
  expect(onChange).toHaveBeenCalledWith(2, "two");
});

it("loads dashboard gate choices before the native selector receives focus", async () => {
  window.history.replaceState(null, "", "/gate/change-over");
  api.mockResolvedValue({ sites: [{ id: 1, name: "Site A" }], gates: [{ id: "a1", siteId: 1, name: "Gate 1" }] });
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}>
    <GateSiteGateSelect sites={[{id:1,name:"Site A"}]} siteId={0} onChange={change} />
  </QueryClientProvider>);
  await screen.findByRole("option", { name: "Site A" });
  expect(api).toHaveBeenCalledWith("/selector-options");
  expect(change).not.toHaveBeenCalled();
});

it("reuses the same authorized choices on all five Gate pages despite empty page-specific data", async () => {
  api.mockResolvedValue({ sites: [{ id: 1, name: "Site A" }], gates: [{ id: "a1", siteId: 1, name: "Gate 1" }, { id: "a2", siteId: 1, name: "Gate 2" }] });
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  for (const path of ["/gate/change-over", "/gate", "/gate/map", "/gate/history", "/gate/shift-notes"]) {
    window.history.replaceState(null, "", path);
    const view = render(<QueryClientProvider client={client}>
      <GateSiteGateSelect sites={[]} gateOptions={[]} siteId={0} allOptionLabel="All gates" onChange={() => {}} />
    </QueryClientProvider>);
    await screen.findByRole("option", { name: "Site A | Gate 2" });
    expect(screen.getAllByRole("option")).toHaveLength(3);
    expect(screen.queryByText(/Retry loading|Loading gates/)).toBeNull();
    view.unmount();
  }
  expect(api.mock.calls.filter(call => call[0] === "/selector-options")).toHaveLength(1);
});

it.each([
 {kind:"series",site:{id:1,name:"Lease A"},gates:[{id:"outer",siteId:1,name:"Outer"},{id:"inner",siteId:1,name:"Inner",topology:{parentGateId:"outer"}}]},
 {kind:"Warwick series",site:{id:411,name:"San Roman Completions"},gates:[{id:"outer",siteId:411,name:"Warwick San Roman Completions 1"},{id:"inner",siteId:411,name:"Warwick San Roman Completions 2",topology:{parentGateId:"outer"}}]},
 {kind:"parallel",site:{id:1,name:"Lease A"},gates:[{id:"east",siteId:1,name:"East",topology:{parallelGateId:"west"}},{id:"west",siteId:1,name:"West",topology:{parallelGateId:"east"}}]},
])("shows only each gate's own name for $kind picker choices",({site,gates})=>{
 api.mockResolvedValue({groupId:null,gates:[]});const change=vi.fn(),selected=gates[1];
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}})}><GateSiteGateSelect sites={[site]} siteId={site.id} gate={selected} gateOptions={gates} onChange={change}/></QueryClientProvider>);
 const selector=screen.getByRole("combobox",{name:"Site | Gate"}) as HTMLSelectElement;
 expect([...selector.options].map(option=>option.textContent)).toEqual(["Choose",...gates.map(gate=>gate.name)]);
 expect(selector.selectedOptions[0].textContent).toBe(selected.name);
 fireEvent.change(selector,{target:{value:gates[0].id}});expect(change).toHaveBeenCalledWith(site.id,gates[0].id);
});

it("keeps partner branding out of gate selector labels", () => {
  expect(gateDashboardSelectorLabel("Warwick Cactus 152", "Main Gate")).toBe("Cactus 152 | Main Gate");
  expect(gateDashboardSelectorLabel("Warwick San Roman Completions", "Warwick San Roman Completions 1")).toBe("San Roman Completions | 1");
});
