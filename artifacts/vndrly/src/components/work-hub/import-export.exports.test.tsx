import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ImportExportTools, WorkforceReports } from "./import-export";

const mocks = vi.hoisted(() => ({ request: vi.fn(), admin: true }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 22, role: "vendor", vendorId: 41, membershipRole: mocks.admin ? "admin" : "member", activeMembershipId: 1, availableMemberships: [{ id: 1, role: mocks.admin ? "admin" : "member" }] } }) }));
vi.mock("@/components/brand-pill-button", () => ({ default: ({ children, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("@/lib/work-hub-client", async (importOriginal) => ({ ...await importOriginal<any>(), workHubRequest: mocks.request }));

function mount(node: ReactNode) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>); }

describe("billing and payroll import export", () => {
  beforeEach(() => { mocks.request.mockReset(); mocks.admin = true; mocks.request.mockResolvedValue({ batches: [], items: [] }); });

  it("offers the supervisor only the server-granted staffing report", async () => {
    mocks.admin = false;
    mocks.request.mockResolvedValue({ capabilities: { canViewExports: true, allowedExportDatasets: ["staffing"] } });
    mount(<WorkforceReports />);
    const datasets = await screen.findByLabelText("Implementation A export dataset");
    expect(datasets.textContent).toBe("Staffing");
    expect((datasets as HTMLSelectElement).value).toBe("staffing");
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
    fireEvent.click(screen.getByRole("button", { name: "Create audited CSV" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalled());
    view.unmount();
    await act(async () => { complete(new Blob(["staffing"])); await bytes; });
    try { expect(createObjectURL).not.toHaveBeenCalled(); } finally { vi.unstubAllGlobals(); }
  });

  it("keeps billing and payroll files on import and export, and the workforce card off that page", () => {
    mount(<ImportExportTools />);
    expect(screen.getByRole("heading", { name: "Billing / Invoicing export" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Payroll import" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "One-time CSV import" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Workforce, inventory, and safety" })).toBeNull();
    expect(screen.queryByLabelText("Export dataset")).toBeNull();
  });

  it("hides the file utilities from users without policy management authority", () => {
    mocks.admin = false;
    mount(<ImportExportTools />);
    expect(screen.queryByRole("heading", { name: "Billing / Invoicing export" })).toBeNull();
  });
});
