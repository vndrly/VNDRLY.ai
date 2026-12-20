import { useEffect, useState } from "react";
import { cleanup, render, screen, waitFor, fireEvent, act, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextStepsNavButton, NextStepsProvider, NextStepsPageHelper, useNextSteps } from "./next-steps";
import { registerGateHelper, type GateHelperKey } from "@/lib/gate-helper-registry";
import type { AccountNextStepsSummary, NextStepWorkflow } from "@/lib/next-steps-model";
const mocks = vi.hoisted(() => ({
  user: { userId: 7, activeMembershipId: 2, vendorId: 4, role: "vendor", vendorRole: "office", availableMemberships: [{ id: 2, role: "admin" }], managedSubcontractor: undefined as undefined | { siteGrants: { siteId: number; role: "gatekeeper" }[] } },
  navigate: vi.fn(), location: "/", summary: { setup: [], credentials: [], firstWatch: null } as AccountNextStepsSummary,
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("wouter", () => ({ useLocation: () => [mocks.location, mocks.navigate] }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ primary: "#187650", name: "Test Company", logoSquareUrl: "/company.png" }) }));
let cache: QueryClient;
const cleanDefinitions: (() => void)[] = [];
const response = (body: unknown, ok = true) => ({ ok, json: async () => structuredClone(body) }) as Response;
beforeEach(() => {
  mocks.user = { userId: 7, activeMembershipId: 2, vendorId: 4, role: "vendor", vendorRole: "office", availableMemberships: [{ id: 2, role: "admin" }], managedSubcontractor: undefined };
  mocks.summary = { setup: [], credentials: [], firstWatch: null };
  mocks.location = "/field-employees"; mocks.navigate.mockReset();
  vi.stubGlobal("fetch", vi.fn(async path => response(path === "/api/workflow-helpers/completions" ? { recorded: true, counted: false } : mocks.summary)));
  cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => { cleanup(); cache.clear(); cleanDefinitions.splice(0).forEach(clean => clean()); vi.unstubAllGlobals(); });
import { useCardNextSteps } from "./card-next-steps";
function RegistryLaunchProbe() {
  const state=useNextSteps();
  return <><button onClick={()=>{if(state?.startHelper("gate-vehicle-check-in"))state.show();}}>Launch registry workflow</button><output data-testid="registry-selected">{state?.selected?.id}</output></>;
}
it("launches a registry workflow with no pending account work and retains selection while opening",async()=>{
  mocks.location="/workflows";
  render(<QueryClientProvider client={cache}><NextStepsProvider><RegistryLaunchProbe/></NextStepsProvider></QueryClientProvider>);
  await waitFor(()=>expect(fetch).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button",{name:"Launch registry workflow"}));
  expect(await screen.findByTestId("next-steps-panel")).toBeTruthy();
  expect(screen.getByTestId("registry-selected").textContent).toBe("gate-vehicle-check-in");
  expect(screen.getByText("Check in a vehicle")).toBeTruthy();
});
const noOffers: NextStepWorkflow[] = [];
function ContextProbe({ offers = noOffers }: { offers?: NextStepWorkflow[] }) {
  const state = useNextSteps();
  const publish = state?.setWorkflowOffers;
  useEffect(() => publish?.("actual-saved-blockers", offers), [publish, offers]);
  return <>
    <button onClick={() => state?.showCardGuide({id:"card:test",kind:"card-guide",title:"Edit this gate",steps:["Choose the existing gate"],message:"No changes saved",action:null,priority:30})}>Card help</button>
    <output data-testid="shared-askv-workflow" data-context={JSON.stringify(state?.assistantContext)} />
    <button onClick={() => void state?.resumeHelper("first-watch")}>Resume setup with askV</button>
    <button onClick={() => state?.updateHelperStep("first-watch", { message: "Review this current form before saving.", action: { title: "Current form step", href: "/work-hub/calendar?siteId=11" } })}>Publish current form step</button>
    <button onClick={() => state?.startHelper("first-watch")}>Start requested gate helper</button>
    <button onClick={() => state?.workerSaved({ kind: "managed", managedWorkerId: "worker-42", managedOrganizationId: "employer-8", userId: 42, name: "Pat Contractor" })}>Save actual worker result</button>
    <button onClick={() => void state?.recordCompletion("gate-watch-handoff", { recordType: "gate-watch", recordId: "saved-watch-2", siteId: 11 })}>Report saved handoff</button>
  </>;
}
function AppView({ page = "Dashboard ready", offers = noOffers, secondButton = false }: { page?: string; offers?: NextStepWorkflow[]; secondButton?: boolean }) {
  return <QueryClientProvider client={cache}><NextStepsProvider><p>{page}</p><a href="/tickets">Other navigation</a><NextStepsNavButton />{secondButton && <NextStepsNavButton />}<ContextProbe offers={offers} /><NextStepsPageHelper><p>Page-owned helper controls</p></NextStepsPageHelper></NextStepsProvider></QueryClientProvider>;
}
function mount(offers = noOffers) { return render(<AppView offers={offers} />); }
it.each(['/gate','/gate/map','/gate/change-over','/field-employees','/work-hub','/admin'])('never renders persistent helper panels on %s when guidance is started or resumed programmatically',async page=>{
 mocks.location=page;mocks.summary.firstWatch=watch;mount();
 await waitFor(()=>expect(fetch).toHaveBeenCalled());
 fireEvent.click(screen.getByRole('button',{name:'Start requested gate helper'}));
 expect(screen.queryByTestId('next-steps-active-helper')).toBeNull();
 expect(screen.queryByTestId('next-steps-panel')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Resume setup with askV'}));
 await waitFor(()=>expect(screen.queryByTestId('next-steps-active-helper')).toBeNull());
 expect(screen.queryByTestId('next-steps-panel')).toBeNull();
});
it("opens card guidance without account blockers and does not report a saved completion", async () => {
  mount();
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  fireEvent.click(screen.getByText("Card help"));
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  await open();
  expect(await screen.findByRole("heading", {name:"Edit this gate"})).toBeTruthy();
  expect(screen.getByText("No changes saved")).toBeTruthy();
  expect(screen.queryByText("Check saved progress")).toBeNull();
  expect(vi.mocked(fetch).mock.calls.every(([path]) => path === "/api/account-next-steps")).toBe(true);
  fireEvent.click(screen.getByRole("button", {name:"Stop current helper"}));
  expect(screen.queryByRole("heading", {name:"Edit this gate"})).toBeNull();
});
it("does not replace an active operational workflow with a card prompt", async () => {
  mocks.summary.firstWatch = watch; mount();
  await screen.findByRole("button", {name:/Next Steps, 1 available/});
  fireEvent.click(screen.getByText("Start requested gate helper"));
  fireEvent.click(screen.getByText("Card help"));
  expect(screen.queryByRole("heading", {name:"Edit this gate"})).toBeNull();
});
async function open() { const button=await screen.findByRole("button", { name: /Next Steps, \d+ available/ }); if(button.getAttribute("aria-expanded")!=="true") fireEvent.click(button); return screen.getByTestId("next-steps-panel"); }
const watch = { complete: false, action: { title: "Give an eligible gate employee access to this site", href: "/field-employees?siteId=11&stationId=main&shiftId=s-1&day=2026-11-09&employee=42" }, message: null, context: { siteId: 11, stationId: "main", siteName: "Lease A", stationName: "Main", shiftId: "s-1" } };
function offered(key: GateHelperKey, title: string, priority: number): NextStepWorkflow {
 const workflow: NextStepWorkflow = { id: key, kind: "gate-operation", title, action: { title: "Open actual saved record", href: "/gate/change-over?siteId=11&stationId=main" }, context: watch.context, priority };
 cleanDefinitions.push(registerGateHelper({ key, title, description: title, keywords: [title], access: "gate", create: () => workflow }));
 return workflow;
}

it("opens a branded nonmodal top-right panel with a real count and gentle attention only until viewed", async () => {
  mocks.summary.firstWatch = watch; mount();
  const button = await screen.findByRole("button", { name: "Next Steps, 1 available action" });
  expect(button.getAttribute("data-attention")).toBe("gentle");
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  fireEvent.click(button);
  const panel = screen.getByRole("complementary", { name: "Next Steps" });
  expect(panel.getAttribute("aria-modal")).toBeNull(); expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("img", { name: "Rivet" }).querySelector("image")?.getAttribute("href")).toBe("/next-steps-avatars.png");
  expect(button.getAttribute("data-attention")).toBe("none");
  expect(screen.getByRole("link", { name: "Other navigation" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close Next Steps" }));
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  expect(button.getAttribute("data-attention")).toBe("none"); expect(document.activeElement).toBe(button);
});

it("closes an already-open Next Steps panel on iOS Gate entry and keeps the button available", async () => {
  const priorUrl = window.location.pathname + window.location.search;
  mocks.summary.firstWatch = watch;
  const view = mount();
  expect(await open()).toBeTruthy();
  try {
    mocks.location = "/gate";
    window.history.replaceState({}, "", "/gate?gateDevice=ios");
    view.rerender(<AppView offers={noOffers} />);
    await waitFor(() => expect(screen.queryByTestId("next-steps-panel")).toBeNull());
    expect(await open()).toBeTruthy();
  } finally {
    window.history.replaceState({}, "", priorUrl);
    mocks.location = "/";
  }
});

it("shows each page's own workflows and requires a new click after navigation", async () => {
  mocks.location = "/gate";
  mocks.summary.workflows = [
    { id: "entry", title: "Check in a vehicle", kind: "gate-operation", priority: 10, action: { title: "Open check-in", href: "/gate?stationId=main" } },
    { id: "map", title: "Review gate locations", kind: "gate-operation", priority: 20, action: { title: "Open map", href: "/gate/map" } },
  ];
  const view = mount();
  let panel = await open();
  expect(within(panel).getByText("How to check in a vehicle")).toBeTruthy();
  expect(within(panel).queryByText("How to review gate locations")).toBeNull();
  mocks.location = "/gate/map";
  view.rerender(<AppView page="Map ready" />);
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  panel = await open();
  expect(within(panel).getByText("How to review gate locations")).toBeTruthy();
  expect(within(panel).queryByText("How to check in a vehicle")).toBeNull();
});

it("groups page-local Gate blockers and merges a staffing alert with scheduling for the same shift", async () => {
  mocks.location = "/gate/change-over";
  mocks.summary = { setup: [{ title: "Payroll", href: "/payroll" }, { title: "Company profile", href: "/vendors/4" }], credentials: [{ title: "Update Safety certificate", href: "/field/compliance" }], coiUploadNeeded: true, firstWatch: watch };
  const offers = [offered("gate-shift-scheduling", "Saved station shift needs an assignee", 30), offered("gate-staffing-recovery", "Saved staffing alert needs coverage", -10), offered("gate-inner-arrival", "Saved vehicle needs inner arrival", 20)];
  mount(offers); const panel = await open();
  expect(within(panel).getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual(["Help on this page", "Gate Staffing", "Gate Traffic"]);
  expect(screen.getByRole("button", { name: "Next Steps, 5 available actions" })).toBeTruthy();
  expect(within(panel).getAllByRole("button", { name: /Start guided helper/ })).toHaveLength(2);
  expect(screen.queryByText("Payroll")).toBeNull(); expect(screen.queryByText("Company profile")).toBeNull();
  expect(screen.queryByText("Saved station shift needs an assignee")).toBeNull();
  expect(vi.mocked(fetch).mock.calls.map(c => c[0])).toEqual(["/api/account-next-steps"]);
});

it("keeps the five highest-priority actions on the current page and excludes waiting records", async () => {
  mocks.location = "/work-hub/tasks";
  mocks.summary = {
    setup: [], credentials: [], firstWatch: null,
    workflows: [
      ...Array.from({length:6}, (_, index) => ({
        id:`work:${index}`, kind:"account" as const, title:`Assigned action ${index}`,
        action:{title:"Open task",href:"/work-hub/tasks"}, priority:20+index,
      })),
      {id:"safety:1",kind:"account" as const,title:"Review work stoppage",action:{title:"Review",href:"/safety/1"},priority:-30},
      {id:"work:waiting",kind:"account" as const,title:"Waiting for review",action:null,priority:-40},
    ],
  };
  mount();
  const panel = await open();
  expect(within(panel).getAllByRole("button", {name:/Start guided helper/})).toHaveLength(5);
  expect(within(panel).queryByText("How to review work stoppage")).toBeNull();
  expect(within(panel).getByText("How to assigned action 4")).toBeTruthy();
  expect(within(panel).queryByText("How to assigned action 5")).toBeNull();
  expect(within(panel).queryByText("How to waiting for review")).toBeNull();
});

it("saves a selected company document and removes the action after the saved read confirms it", async () => {
  mocks.location = "/vendors/4";
  const objectId = "11111111-1111-4111-8111-111111111111";
  const objectPath = `/objects/uploads/${objectId}`;
  const uploadURL = `/api/storage/upload/${objectId}`;
  mocks.summary = {setup:[{title:"Add certificate",href:"/vendors/4",recordType:"company-coi",recordId:4}],credentials:[],firstWatch:null};
  vi.mocked(fetch).mockImplementation(async path => {
    if (path === "/api/storage/uploads/request-url") return response({objectPath,uploadURL});
    if (path === "/api/storage/uploads/finalize") return response({objectPath});
    if (path === "/api/account-next-steps/coi") {
      mocks.summary.setup = [];
      return response({uploaded:true});
    }
    if (String(path).endsWith(uploadURL)) return response({});
    return response(mocks.summary);
  });
  mount();
  const panel = await open();
  fireEvent.click(within(panel).getByRole("button", {name:/Add certificate/i}));
  fireEvent.change(screen.getByLabelText("Certificate of insurance"), {target:{files:[new File(["test"],"coi.pdf",{type:"application/pdf"})]}});
  fireEvent.click(screen.getByRole("button",{name:"Save certificate"}));
  await waitFor(() => expect(screen.queryByRole("button",{name:"Save certificate"})).toBeNull());
  const save = vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/account-next-steps/coi");
  expect(JSON.parse(String(save?.[1]?.body))).toEqual({vendorId:4,objectPath});
});

it("starts the actual helper and preserves site, station, saved shift, day, and exact worker in navigation", async () => {
  mocks.summary.firstWatch = watch; mount(); await open();
  fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  expect(screen.getByTestId("next-steps-selected-workflow")).toBeTruthy(); expect(screen.getByTestId("next-steps-panel")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Choose or add employee" }).getAttribute("data-guidance-id")).toBe("continue");
  fireEvent.click(screen.getByRole("button", { name: "Choose or add employee" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/field-employees?siteId=11&stationId=main&shiftId=s-1&day=2026-11-09&employee=42&nextSteps=first-watch");
  expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
});

it("keeps saved waiting status in the active helper without an offered action or another Assume Watch", async () => {
  mocks.summary.firstWatch = watch; mount(); await open(); fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  mocks.summary.firstWatch = { ...watch, action: null, message: "Watch saved. Waiting for its automatic ticket to be confirmed; do not assume this watch again.", context: { ...watch.context, watchId: "w-1" } };
  await act(async () => { await cache.invalidateQueries({ queryKey: ["account-next-steps"] }); });
  expect(await screen.findByText(/Watch saved. Waiting/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Next Steps, 0 available actions" }).getAttribute("data-attention")).toBe("none");
  expect(screen.queryByRole("button", { name: "Assume Watch" })).toBeNull(); await open();
  expect(screen.queryByRole("button", { name: /Start your first gate watch/i })).toBeNull();
});

it("does not block the dashboard on pending reads or claim an error is an empty saved summary", async () => {
  let finish!: (response: Response) => void;
  vi.mocked(fetch).mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  mount(); expect(screen.getByText("Dashboard ready")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Next Steps, checking saved work" })); expect(screen.getByText("Checking saved work…")).toBeTruthy();
  await act(async () => finish(response({}, false)));
  expect(await screen.findByText("Next Steps could not be refreshed.")).toBeTruthy();
  expect(screen.queryByText("No workflows are available on this page.")).toBeNull();
});

it("shows an empty state for successful completion and stops attention", async () => {
  mocks.summary.firstWatch = { complete: true, action: null, message: null, context: null }; mount(); await open();
  expect(screen.getByText("No workflows are available on this page.")).toBeTruthy(); expect(screen.queryByText("Gate Operations")).toBeNull();
  expect(screen.getByRole("button", { name: "Next Steps, 0 available actions" }).getAttribute("data-attention")).toBe("none");
});

it.each(["/vendors/4", "/"])("saves partner priority from %s and returns to the list without the completed item", async location => {
  mocks.location = location;
  mocks.summary.partnerSettings = { companyId: 4, options: [{ id: 9, name: "Example Partner" }], order: [] };
  vi.mocked(fetch).mockImplementation(async (path, init) => {
    if (path === "/api/account-next-steps/partner-order") {
      expect(JSON.parse(String(init?.body))).toMatchObject({ vendorId: 4, order: [9] });
      mocks.summary.partnerSettings = { ...mocks.summary.partnerSettings!, order: [9], configured: true };
      return response({ order: [9] });
    }
    return response(mocks.summary);
  });
  mount();
  const panel = await open();
  fireEvent.click(within(panel).getByText("Company partner priority"));
  fireEvent.change(within(panel).getByRole("spinbutton", { name: "Example Partner" }), { target: { value: "1" } });
  const save = within(panel).getByRole("button", { name: "Save Partner Priority" });
  expect(save.classList.contains("vendor-mini-card-button")).toBe(true);
  fireEvent.click(save);
  await waitFor(() => expect(screen.queryByText("Company partner priority")).toBeNull());
  expect(screen.getByTestId("next-steps-panel")).toBe(panel);
  expect(document.activeElement).toBe(within(panel).getByRole("heading", { name: "Next Steps" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Close Next Steps" }));
  await open();
  expect(screen.queryByText("Company partner priority")).toBeNull();
});

it("keeps the partner editor available when its save fails", async () => {
  mocks.location = "/vendors/4";
  mocks.summary.partnerSettings = { companyId: 4, options: [{ id: 9, name: "Example Partner" }], order: [] };
  vi.mocked(fetch).mockImplementation(async path => response(mocks.summary, path !== "/api/account-next-steps/partner-order"));
  mount(); await open();
  fireEvent.click(screen.getByText("Company partner priority"));
  fireEvent.click(screen.getByRole("button", { name: "Save Partner Priority" }));
  expect(await screen.findByText("Partner priority could not be saved. Refresh Next Steps and try again.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Save Partner Priority" })).toBeTruthy();
});

it("removes completed first-watch work after fresh saved confirmation and records its actual guided proof once", async () => {
  mocks.summary.firstWatch = watch; mount(); await open(); fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  mocks.summary.firstWatch = { complete: true, action: null, message: null, context: { ...watch.context, watchId: "saved-watch-1", ticketId: 91 } };
  await act(async () => { await cache.invalidateQueries({ queryKey: ["account-next-steps"] }); });
  await waitFor(() => expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull());
  const receipts = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/workflow-helpers/completions");
  expect(receipts).toHaveLength(1);
  expect(JSON.parse(String(receipts[0][1]?.body))).toEqual({ workflowKey: "first-watch", mode: "guided", recordType: "gate-watch", recordId: "saved-watch-1", siteId: 11 });
});

it("retains active guidance through navigation; menu outside/X close does not stop the helper", async () => {
  mocks.summary.firstWatch = watch; const view = mount(); await open(); fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  mocks.location = "/work-hub"; view.rerender(<AppView page="Work Hub ready" />);
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  await open(); expect(screen.getByRole("button", { name: "Choose or add employee" })).toBeTruthy();
  fireEvent.pointerDown(screen.getByText("Work Hub ready")); expect(screen.queryByTestId("next-steps-panel")).toBeNull(); expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  await open(); fireEvent.click(screen.getByRole("button", { name: "Close Next Steps" })); expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  expect(vi.mocked(fetch).mock.calls.filter(c => c[0] === "/api/account-next-steps")).toHaveLength(1);
});

it("shares one account read across multiple navigation buttons and in-app page renders", async () => {
  mocks.summary.firstWatch = watch; const view = render(<AppView secondButton />);
  await waitFor(() => expect(screen.getAllByRole("button", { name: "Next Steps, 1 available action" })).toHaveLength(2));
  view.rerender(<AppView page="Another page" secondButton />);
  expect(vi.mocked(fetch).mock.calls.filter(c => c[0] === "/api/account-next-steps")).toHaveLength(1);
});

it("resets panels, helper, saved person, and offers immediately on a company or membership switch", async () => {
  mocks.summary.firstWatch = watch; const view = mount(); await open(); fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  fireEvent.click(screen.getByRole("button", { name: "Save actual worker result" })); expect(screen.getByText(/Saved contracted employee: Pat Contractor/)).toBeTruthy();
  mocks.user = { ...mocks.user, activeMembershipId: 3, vendorId: 5, availableMemberships: [{ id: 3, role: "admin" }] }; mocks.summary = { setup: [], credentials: [], firstWatch: null };
  view.rerender(<AppView page="New company" />); expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull(); expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2)); expect(screen.queryByText(/Pat Contractor/)).toBeNull(); expect(cache.getQueryCache().findAll({ queryKey: ["account-next-steps"] })).toHaveLength(2);
});

it("suppresses automatic coaching at three independent completions but explicit on-demand invocation still starts it", async () => {
  mocks.summary = { setup: [], credentials: [], firstWatch: watch, helperProgress: { independentThreshold: 3, independentCompletions: { "first-watch": 3 } } }; mount(); await open();
  expect(screen.queryByRole("button", { name: /Start your first gate watch/i })).toBeNull(); expect(screen.getByRole("button", { name: "Next Steps, 0 available actions" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Start requested gate helper" })); expect(screen.getByTestId("next-steps-selected-workflow")).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("allows on-demand coaching after the one-time first watch is complete without counting the old watch again", async () => {
  mocks.summary.firstWatch = { complete: true, action: null, message: null, context: { ...watch.context, watchId: "previous-watch", ticketId: 91 } }; mount(); await open();
  fireEvent.click(screen.getByRole("button", { name: "Start requested gate helper" })); expect(screen.getByTestId("next-steps-selected-workflow")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.some(([url]) => url === "/api/workflow-helpers/completions")).toBe(false);
});

it("enforces one active helper; its own Stop X keeps saved work and does not write an invented completion", async () => {
  mocks.location = "/gate/change-over";
  mocks.summary.firstWatch = { ...watch, action: { ...watch.action, href: mocks.location } };
  const other = offered("gate-watch-handoff", "Saved watch handoff", 20); mount([other]); await open(); fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  await open(); expect((screen.getByRole("button", { name: /Saved watch handoff/i }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Close Next Steps" })); await open(); fireEvent.click(screen.getByRole("button", { name: "Stop current helper" })); expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  await open(); expect((screen.getByRole("button", { name: /Saved watch handoff/i }) as HTMLButtonElement).disabled).toBe(false);
  expect(vi.mocked(fetch).mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("reports a real independent saved outcome once and never counts starts or clicks", async () => {
  mount(); await waitFor(() => expect(fetch).toHaveBeenCalledOnce()); fireEvent.click(screen.getByRole("button", { name: "Report saved handoff" }));
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/workflow-helpers/completions")).toHaveLength(1));
  fireEvent.click(screen.getByRole("button", { name: "Report saved handoff" }));
  const receipts = vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/workflow-helpers/completions"); expect(receipts).toHaveLength(1);
  expect(JSON.parse(String(receipts[0][1]?.body)).mode).toBe("independent");
});

it("checks saved profile actions for a non-Gate field membership without offering Gate setup", async () => {
  mocks.user = { ...mocks.user, role: "field_employee", vendorRole: "foreman", availableMemberships: [{ id: 2, role: "field_employee" }] }; mount();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(screen.queryByRole("button", { name: /Next Steps,/ })).toBeNull());
});

 it("binds the completion receipt to the mounted account and keeps the helper when a cookie context swap is rejected", async () => {
  mocks.summary.firstWatch = watch;
  mocks.location = "/gate/change-over";
  const offer = offered("gate-watch-handoff", "Saved watch handoff", 20);
  vi.mocked(fetch).mockImplementation(async path => response(path === "/api/workflow-helpers/completions" ? { code: "workforce.context_changed" } : mocks.summary, path !== "/api/workflow-helpers/completions"));
  mount([offer]); await open(); fireEvent.click(screen.getByRole("button", { name: /Saved watch handoff/i }));
  fireEvent.click(screen.getByRole("button", { name: "Report saved handoff" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/workflow-helpers/completions", expect.objectContaining({ headers: { "Content-Type": "application/json", "X-VNDRLY-Actor-User": "7", "X-VNDRLY-Vendor": "4", "X-VNDRLY-Membership": "2" } })));
  expect(screen.getByTestId("next-steps-selected-workflow")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/account-next-steps")).toHaveLength(1);
 });

it("hides Gate guidance for a confirmed non-Gate admin company while keeping completed Gate companies eligible", async () => {
 mocks.summary.firstWatch = null; mount();
 await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
 await waitFor(() => expect(screen.queryByRole("button",{name:/^Next Steps,/})).toBeNull());
 expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
});

it("shares the active step with askV and preserves it when guidance is reopened from chat", async () => {
  mocks.summary.firstWatch = watch; mount(); await open();
  fireEvent.click(screen.getByRole("button", { name: /Start your first gate watch/i }));
  fireEvent.click(screen.getByRole("button", { name: "Publish current form step" }));
  expect(JSON.parse(screen.getByTestId("shared-askv-workflow").getAttribute("data-context")!).active).toMatchObject({ key: "first-watch", context: { siteId: 11 }, action: { title: "Current form step" } });
  fireEvent.click(screen.getByRole("button", { name: "Start requested gate helper" }));
  expect(screen.getByText("Review this current form before saving.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Current form step" })).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("resumes from freshly saved assignment progress on another page instead of repeating employee setup", async () => {
  mocks.summary.firstWatch = watch; mocks.location = "/dashboard"; mount(); await open();
  mocks.summary.firstWatch = { ...watch, action: { title: "Assign the already-created station shift", href: "/work-hub/calendar?siteId=11&stationId=main&shiftId=s-1" } };
  fireEvent.click(screen.getByRole("button", { name: "Close Next Steps" }));
  fireEvent.click(screen.getByRole("button", { name: "Resume setup with askV" }));
  await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  await open();
  expect(await screen.findByRole("button", { name: "Assign the already-created station shift" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Choose or add employee" })).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Assign the already-created station shift" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/work-hub/calendar?siteId=11&stationId=main&shiftId=s-1");
  expect(vi.mocked(fetch).mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});

it("resumes a saved waiting state without manufacturing another watch action", async () => {
  mocks.summary.firstWatch = watch; mount(); await open();
  mocks.summary.firstWatch = { ...watch, action: null, message: "Watch saved; waiting for its automatic ticket.", context: { ...watch.context, watchId: "actual-watch" } };
  fireEvent.click(screen.getByRole("button", { name: "Resume setup with askV" }));
  await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  await open();
  expect(await screen.findByText("Watch saved; waiting for its automatic ticket.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Choose or add employee" })).toBeNull();
  expect(JSON.parse(screen.getByTestId("shared-askv-workflow").getAttribute("data-context")!).active.action).toBeNull();
  expect(vi.mocked(fetch).mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});


function PageCard({ enabled = true }: { enabled?: boolean }) {
  const [task, setTask] = useState("controls");
  const guide = useCardNextSteps({ card: "example", task, enabled, title: `Help ${task}`, steps: ["Use the real controls"], target: null, prompt: "No action saved", choices: [{id:"staff",title:"Reveal staff walkthrough",prepare:()=>setTask("staff")}] });
  return <div data-guidance-scope={guide.scopeId}>Card ready</div>;
}
it("opens page help only from its menu choice and unregisters it when the card leaves", async () => {
  const view = render(<QueryClientProvider client={cache}><NextStepsProvider><NextStepsNavButton/><PageCard/></NextStepsProvider></QueryClientProvider>);
  fireEvent.pointerDown(screen.getByText("Card ready"));
  expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  expect(screen.queryByTestId("next-steps-panel")).toBeNull();
  fireEvent.click(await screen.findByRole("button", {name:/Next Steps,/}));
  fireEvent.click(screen.getByRole("button", {name:/Reveal staff walkthrough/i}));
  expect(await screen.findByRole("heading", {name:"Help staff"})).toBeTruthy();
  expect(screen.getByTestId("next-steps-panel")).toBeTruthy();
  expect(vi.mocked(fetch).mock.calls.every(([path]) => path === "/api/account-next-steps")).toBe(true);
  view.rerender(<QueryClientProvider client={cache}><NextStepsProvider><NextStepsNavButton/></NextStepsProvider></QueryClientProvider>);
  expect(screen.queryByTestId("next-steps-selected-workflow")).toBeNull();
  expect(screen.queryByRole("button", {name:/Next Steps,/})).toBeNull();
  expect(screen.queryByRole("button", {name:/Reveal staff walkthrough/i})).toBeNull();
});

it("keeps page-owned helper controls inside the manual menu and removes them when it closes",async()=>{
 mocks.summary.firstWatch=watch;mount();await waitFor(()=>expect(fetch).toHaveBeenCalled());
 expect(screen.queryByText("Page-owned helper controls")).toBeNull();
 const panel=await open();expect(panel.contains(screen.getByText("Page-owned helper controls"))).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Close Next Steps"}));
 expect(screen.queryByText("Page-owned helper controls")).toBeNull();
});

it("exposes workflows across pages to the Comms Autoflows queue and retains V context after navigation", async () => {
  mocks.location = "/work-hub";
  mocks.summary.workflows = [{ id: "gate-watch-handoff", kind: "gate-operation", title: "Resolve saved handoff", priority: 1, action: { title: "Review handoff", href: "/gate/change-over?stationId=11111111-1111-4111-8111-111111111111" }, message: "Unresolved shift notes", context: { stationId: "11111111-1111-4111-8111-111111111111" } }];
  function QueueProbe() {
    const next = useNextSteps();
    return <><button onClick={() => next?.continueWorkflow(next.workflows[0])}>Enter queued workflow</button><output data-testid="queue-records">{JSON.stringify(next?.workflows)}</output><output data-testid="queue-context">{JSON.stringify(next?.assistantContext)}</output></>;
  }
  const view = render(<QueryClientProvider client={cache}><NextStepsProvider><QueueProbe /></NextStepsProvider></QueryClientProvider>);
  await waitFor(() => expect(screen.getByTestId("queue-records").textContent).toContain("gate-watch-handoff"));
  fireEvent.click(screen.getByRole("button", { name: "Enter queued workflow" }));
  expect(mocks.navigate).toHaveBeenCalledWith("/gate/change-over?stationId=11111111-1111-4111-8111-111111111111");
  mocks.location = "/gate/change-over";
  view.rerender(<QueryClientProvider client={cache}><NextStepsProvider><QueueProbe /></NextStepsProvider></QueryClientProvider>);
  await waitFor(() => expect(JSON.parse(screen.getByTestId("queue-context").textContent!).active.context.stationId).toBe("11111111-1111-4111-8111-111111111111"));
});
