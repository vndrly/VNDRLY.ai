import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkHubFinance } from "./finance";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/pages/invoices", () => ({ default: () => <section>Invoice ledger</section> }));
vi.mock("@/pages/payroll", () => ({ default: () => <section>Payroll run</section> }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, role: "vendor", vendorId: 1, partnerId: null, activeMembershipId: 1 } }) }));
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
  afterEach(() => vi.unstubAllGlobals());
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
