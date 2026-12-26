import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { role: "vendor", vendorId: 7, vendorRole: "office", activeMembershipId: 1, availableMemberships: [{ id: 1, orgType: "vendor", orgId: 7, orgName: "MidCon Solutions", role: "admin" }] } }) }));
import PayrollPage from "./payroll";
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 25, 12));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith("/employees") ? { employees: [{ id: 1, firstName: "Ada", lastName: "Worker" }] } : { fingerprint: "reviewed-source", exportable: true, grossPay: "20.00", issues: [], rows: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { vi.useRealTimers(); });

describe("Payroll page", () => {
  it("requires explicit wages/policy confirmation and invalidates review on edits", async () => {
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PayrollPage /></QueryClientProvider>);
    await screen.findByLabelText("Hourly wage for Ada Worker");
    const vendor = screen.getByLabelText("Vendor") as HTMLSelectElement;
    expect(vendor.tagName).toBe("SELECT");
    expect(vendor.value).toBe("7");
    expect(vendor.options[0].text).toBe("MidCon Solutions");
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/vendors"))).toBe(false);
    expect((screen.getByRole("button", { name: "Run payroll" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /^Choose start date date and time/ }));
    fireEvent.click(screen.getByRole("button", { name: /December 7th, 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Choose start date date and time/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Choose end date \(exclusive\) date and time/ }));
    fireEvent.click(screen.getByRole("button", { name: /December 8th, 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Choose end date \(exclusive\) date and time/ }));
    fireEvent.change(screen.getByLabelText("Timezone"), { target: { value: "America/New_York" } });
    fireEvent.change(screen.getByLabelText("Workweek starts"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Hourly wage for Ada Worker"), { target: { value: "20.00" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /I confirm/ }));
    fireEvent.click(screen.getByRole("button", { name: "Run payroll" }));
    const total = await screen.findByText("Gross estimate: $20.00");
    const master = screen.getByRole("heading", { name: "Payroll results" }).closest('[data-slot="card"]');
    const summary = screen.getByRole("heading", { name: "Payroll summary" }).closest('[data-slot="card"]');
    const detail = screen.getByRole("heading", { name: "Payroll detail" }).closest('[data-slot="card"]');
    expect(master).not.toBe(summary);
    expect(master).not.toBe(detail);
    expect(summary).not.toBe(detail);
    expect(master?.contains(summary)).toBe(true);
    expect(master?.contains(detail)).toBe(true);
    expect(total.closest('.site-security-card-header-controls')).not.toBeNull();
    const submitted = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith("/run"));
    expect(JSON.parse(String(submitted?.[1]?.body))).toMatchObject({ from: "2026-12-07", to: "2026-12-08", timeZone: "America/New_York", weekStartsOn: 0 });
    expect((screen.getByRole("button", { name: "CSV" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed/ }));
    expect((screen.getByRole("button", { name: "CSV" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Weekly overtime threshold (hours)"), { target: { value: "38" } });
    await waitFor(() => expect((screen.getByRole("button", { name: "CSV" }) as HTMLButtonElement).disabled).toBe(true));
    expect(screen.getByRole("checkbox", { name: /I confirm/ }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/QuickBooks time transfer: unavailable/)).toBeTruthy();
  });
});

