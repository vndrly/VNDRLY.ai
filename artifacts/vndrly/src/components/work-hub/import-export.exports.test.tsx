import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportExportTools, WorkforceReports } from "./import-export";

const mocks = vi.hoisted(() => ({ request: vi.fn(), admin: true }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 22, role: "vendor", vendorId: 41, membershipRole: mocks.admin ? "admin" : "member", activeMembershipId: 1, availableMemberships: [{ id: 1, role: mocks.admin ? "admin" : "member" }] } }) }));
vi.mock("@/components/brand-pill-button", () => ({ default: ({ children, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("@/lib/work-hub-client", async (importOriginal) => ({ ...await importOriginal<any>(), workHubRequest: mocks.request }));

function mount(node: ReactNode) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>); }

describe("billing and payroll import export", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => { mocks.request.mockReset(); mocks.admin = true; mocks.request.mockResolvedValue({ batches: [], items: [] }); });
  it("validates every payment row before writing any invoice payment", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ items: [{ id: 1, invoiceNumber: "INV-1" }] }) }));
    vi.stubGlobal("fetch", fetcher);
    mount(<ImportExportTools section="billing" />);
    const file = { text: async () => "invoiceNumber,amount,paidAt,method\nINV-1,10.00,2026-12-01,ach\nINV-1,broken,2026-12-02,ach" };
    fireEvent.change(screen.getByLabelText("Invoice payment CSV"), { target: { files: [file] } });
    expect((await screen.findByRole("alert")).textContent).toContain("Row 3 needs a positive payment amount");
    expect(fetcher.mock.calls.some(call => ((call as unknown[])[1] as RequestInit)?.method === "POST")).toBe(false);
  });
  it("reports successful rows when a later server write fails", async () => {
    let posts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) return { ok: true, json: async () => ({ items: [{ id: 1, invoiceNumber: "INV-1" }] }) };
      return ++posts === 1 ? { ok: true } : { ok: false, json: async () => ({ error: "Balance changed" }) };
    }));
    mount(<ImportExportTools section="billing" />);
    const file = { text: async () => "invoiceNumber,amount,paidAt,method\nINV-1,10.00,2026-12-01,ach\nINV-1,20.00,2026-12-02,ach" };
    fireEvent.change(screen.getByLabelText("Invoice payment CSV"), { target: { files: [file] } });
    expect((await screen.findByRole("alert")).textContent).toContain("1 payments were recorded before row 3 failed");
    expect(posts).toBe(2);
  });

  it("offers the supervisor only the server-granted staffing report", async () => {
    mocks.admin = false;
    mocks.request.mockResolvedValue({ capabilities: { canViewExports: true, allowedExportDatasets: ["staffing"] } });
    mount(<WorkforceReports />);
    const datasets = await screen.findByLabelText("Implementation A export dataset");
    await waitFor(() => expect(datasets.textContent).toBe("Staffing"));
    expect(datasets.getAttribute("role")).toBe("combobox");
    expect(screen.queryByRole("option", { name: "Payroll hours" })).toBeNull();
  });

  it("does not download a pending workforce report after the owner view unmounts", async () => {
    mocks.admin = false;
    mocks.request.mockResolvedValue({ capabilities: { canViewExports: true, allowedExportDatasets: ["staffing"] } });
    let complete!: (value: Blob) => void;
    const bytes = new Promise<Blob>(resolve => { complete = resolve; });
    const fetcher = vi.fn().mockResolvedValue({ ok: true, blob: () => bytes });
    const createObjectURL = vi.fn(() => "blob:export");
    vi.stubGlobal("fetch", fetcher);
    const view = mount(<WorkforceReports />);
    await screen.findByLabelText("Implementation A export dataset");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    await waitFor(() => expect(screen.getByRole("button", { name: "Create audited CSV" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Create audited CSV" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    view.unmount();
    await act(async () => { complete(new Blob(["staffing"])); await bytes; });
    try { expect(createObjectURL).not.toHaveBeenCalled(); } finally { vi.unstubAllGlobals(); }
  });

  it("keeps billing and payroll files off Import & Export, and the workforce card off that page", () => {
    mount(<ImportExportTools />);
    expect(screen.queryByRole("heading", { name: "Billing & Invoicing export" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Payroll import" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "One-time CSV import" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Workforce, inventory, and safety" })).toBeNull();
    expect(screen.queryByLabelText("Export dataset")).toBeNull();
  });

  it("hides the file utilities from users without policy management authority", () => {
    mocks.admin = false;
    mount(<ImportExportTools />);
    expect(screen.queryByRole("heading", { name: "Billing & Invoicing export" })).toBeNull();
  });
});

it("uses shared file buttons instead of visible native file chooser controls",()=>{
 mocks.admin=true;
 mount(<><ImportExportTools section="billing" /><ImportExportTools section="payroll" /></>);
 for(const label of ["Invoice payment CSV","Payroll wage CSV"]){
  const input=screen.getByLabelText(label) as HTMLInputElement;
  expect(input.hidden).toBe(true);
  const choose=vi.spyOn(input,"click").mockImplementation(()=>{});
  fireEvent.click(screen.getByRole("button",{name:`Choose ${label}`}));
  expect(choose).toHaveBeenCalledOnce();
  choose.mockRestore();
 }
});
it("shows the chosen filename and retains CSV validation without saving",async()=>{
 mocks.admin=true;
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 try{
  mount(<ImportExportTools section="billing" />);
  const file=new File(["invalid"],"synthetic-invalid.csv",{type:"text/csv"});
  Object.defineProperty(file,"text",{value:async()=>"invalid"});
  fireEvent.change(screen.getByLabelText("Invoice payment CSV"),{target:{files:[file]}});
  expect(screen.getByText("synthetic-invalid.csv")).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toContain("Payment CSV needs");
  expect(fetcher).not.toHaveBeenCalled();
 }finally{vi.unstubAllGlobals();}
});

it("renders only the moved payroll card in payroll mode",()=>{mocks.admin=true;mount(<ImportExportTools section="payroll"/>);expect(screen.getByRole("heading",{name:"Payroll export"})).toBeTruthy();expect(screen.getByRole("heading",{name:"Payroll import"})).toBeTruthy();expect(screen.queryByRole("heading",{name:"Billing & Invoicing export"})).toBeNull();});

it("renders the moved billing card only in billing mode",()=>{mocks.admin=true;mount(<ImportExportTools section="billing"/>);expect(screen.getByRole("heading",{name:"Billing & Invoicing export"})).toBeTruthy();expect(screen.getByRole("heading",{name:"Billing & Invoicing import"})).toBeTruthy();expect(screen.queryByRole("heading",{name:"Payroll import"})).toBeNull();});
