import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinanceRoleAssignments, WorkHubFinance } from "./finance";
const request = vi.hoisted(() => vi.fn());
const actor = vi.hoisted(() => ({ role: "vendor", vendorId: 1 as number | null }));
vi.mock("@/pages/invoices", () => ({ default: () => <section>Invoice ledger</section> }));
vi.mock("@/pages/payroll", () => ({ default: () => <section>Payroll run</section> }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, role: actor.role, vendorId: actor.vendorId, partnerId: null, activeMembershipId: 1 } }) }));
vi.mock("@/lib/work-hub-client", async importOriginal => ({ ...await importOriginal<any>(), workHubRequest: request }));
const finance = {
  permissions: { billing: true, payrollView: true },
  providers: { message: "Ready", email: false },
  invoices: [],
  payroll: [],
  grants: [],
  members: [],
  canonicalInvoices: [],
  fee: { basisPoints: 50, capCents: null },
  frappe: null,
};
describe("billing and payroll", () => {
  afterEach(() => { vi.unstubAllGlobals(); actor.role = "vendor"; actor.vendorId = 1; });
  it("opens the existing invoice and payroll pages for platform admins without a company membership", async () => {
    actor.role = "admin"; actor.vendorId = null;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><WorkHubFinance page="billing" /></QueryClientProvider>);
    expect(screen.getByText("Invoice ledger")).toBeTruthy();
    view.rerender(<QueryClientProvider client={client}><WorkHubFinance page="payroll" /></QueryClientProvider>);
    expect(screen.getByText("Payroll run")).toBeTruthy();
    expect(screen.queryByText(/Select a company/)).toBeNull();
  });
  it("requires a selected member and blocks duplicate finance saves", async () => {
    let finish!: (value: unknown) => void;
    const pending = new Promise(resolve => { finish = resolve; });
    request.mockImplementation((_path: string, init?: RequestInit) => init ? pending : Promise.resolve({ ...finance, permissions: { administer: true }, members: [{ userId: 8, displayName: "Bill", role: "member" }] }));
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FinanceRoleAssignments /></QueryClientProvider>);
    const save = await screen.findByRole("button", { name: "Save finance roles" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    HTMLElement.prototype.scrollIntoView = vi.fn();
    fireEvent.click(screen.getByLabelText("Company member"));
    fireEvent.click(await screen.findByRole("option", { name: "Bill (member)" }));
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(true));
    finish({});
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(false));
  });
  it("keeps invoicing and payroll on separate pages, with an optional port", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ connections: [{ id: 4, provider: "qbo", companyName: "Example Books" }] }) })));
    request.mockResolvedValue(finance);
    const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const billing = render(<QueryClientProvider client={client()}><WorkHubFinance page="billing" /></QueryClientProvider>);
    expect(await screen.findByText("Invoice ledger")).toBeTruthy();
    expect(screen.queryByText("Payroll run")).toBeNull();
    expect(screen.getByRole("button", { name: "Port to QuickBooks" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "1. Work to bill" })).toBeNull();
    expect(await screen.findByText("QuickBooks connected: Example Books")).toBeTruthy();
    billing.unmount();
    render(<QueryClientProvider client={client()}><WorkHubFinance page="payroll" /></QueryClientProvider>);
    expect(await screen.findByText("Payroll run")).toBeTruthy();
    expect(screen.queryByText("Invoice ledger")).toBeNull();
    expect(screen.getByRole("button", { name: "Port to OpenAccountant" })).toBeTruthy();
    expect(screen.queryByLabelText("Customer (onboarded or external)")).toBeNull();
  });
});
