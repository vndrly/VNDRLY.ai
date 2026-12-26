import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AccountingExportHub } from "./accounting-export-hub";
const row = (invoiceId: number, lineType = "labor_regular", description = "Field labor") => ({ invoiceId, invoiceNumber: `INV-${invoiceId}`, invoiceStatus: "sent", invoiceDate: "2026-12-01T00:00:00Z", partnerName: "Test customer", vendorName: "Test vendor", employeeName: "Test worker", siteName: "Test site", lineType, description, quantity: "2", unit: "hours", unitPrice: "50", amount: "100", taxable: true, taxState: "TX", taxRate: "0.08", taxAmount: "8" });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
function mount(rows: ReturnType<typeof row>[], fail = false, samplePreview = false) {
 vi.spyOn(window, "confirm").mockReturnValue(true);
 const fetcher = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("line-detail-export") ? fail ? { error: "Unavailable" } : { rows } : { invoiceCount: 5, lineCount: rows.length, totalAmount: "500", laborHours: "8", laborAmount: "400", partsAmount: "100", taxTotal: "40" }), { status: fail && url.includes("line-detail-export") ? 500 : 200, headers: { "Content-Type": "application/json" } }));
 vi.stubGlobal("fetch", fetcher);
 render(<AccountingExportHub role="vendor" orgId={7} showRecordDetails hideModalClose samplePreview={samplePreview} />);
 return fetcher;
}
async function open(label: string) {
 const chip = within(screen.getByTestId("accounting-export-summary-chips")).getByText(label, { exact: true });
 fireEvent.click(chip.closest("button")!);
 return screen.findByRole("dialog");
}
it("lists five distinct invoices rather than only showing the count, without a corner Close button", async () => {
 const fetcher = mount([row(1), row(1), row(2), row(3), row(4), row(5)]);
 const dialog = await open("Invoices");
 for (let id = 1; id <= 5; id++) expect(await within(dialog).findByText(`INV-${id}`, { exact: true })).toBeTruthy();
 expect(within(dialog).getAllByRole("row")).toHaveLength(6);
 expect(within(dialog).queryByRole("button", { name: "Close", exact: true })).toBeNull();
 expect(within(dialog).getByRole("button", { name: "Cancel", exact: true })).toBeTruthy();
 expect(fetcher.mock.calls.some(([url]) => url.includes("/vendor/7/line-detail-export?") && url.includes("format=json") && url.includes("preset=ytd"))).toBe(true);
});
it.each(["Labor", "Labor hours"])("shows only labor records for %s", async label => {
 mount([row(1, "labor_regular", "Regular labor"), row(2, "labor_overtime", "Overtime labor"), row(3, "materials", "Pipe delivery")]);
 const dialog = await open(label);
 expect(await within(dialog).findByText("Regular labor")).toBeTruthy();
 expect(within(dialog).getByText("Overtime labor")).toBeTruthy();
 expect(within(dialog).queryByText("Pipe delivery")).toBeNull();
});
it("shows parts and equipment records", async () => {
 mount([row(1, "labor_regular", "Field labor"), row(2, "materials", "Pipe delivery"), row(3, "equipment", "Crane rental")]);
 const dialog = await open("Parts & equip.");
 expect(await within(dialog).findByText("Pipe delivery")).toBeTruthy();
 expect(within(dialog).getByText("Crane rental")).toBeTruthy();
 expect(within(dialog).queryByText("Field labor")).toBeNull();
});
it("shows tax detail and the billed-total source records", async () => {
 mount([row(1, "materials", "Taxable supplies"), { ...row(2, "labor_regular", "Untaxed work"), taxable: false, taxAmount: "0" }]);
 let dialog = await open("Tax");
 expect(await within(dialog).findByText("Taxable supplies")).toBeTruthy();
 expect(within(dialog).queryByText("Untaxed work")).toBeNull();
 expect(within(dialog).getByText("8%")).toBeTruthy();
 fireEvent.click(within(dialog).getByRole("button", { name: "Cancel", exact: true }));
 dialog = await open("Billed total");
 expect(await within(dialog).findByText("Untaxed work")).toBeTruthy();
 expect(within(dialog).getByText("Taxable supplies")).toBeTruthy();
});
it("shows an explicit empty state", async () => {
 mount([]); const dialog = await open("Invoices");
 expect(await within(dialog).findByText("No invoices in the selected period.")).toBeTruthy();
});
it("shows an error instead of claiming there are no records", async () => {
 mount([], true); const dialog = await open("Invoices");
 expect(await within(dialog).findByRole("alert")).toBeTruthy();
 expect(within(dialog).queryByText("No invoices in the selected period.")).toBeNull();
});

it("provides exactly five sample records in every tile without fetching or changing live records", async () => {
 const fetcher = mount([], false, true);
 expect(screen.getByText("TEMPORARY SAMPLE PREVIEW")).toBeTruthy();
 for (const label of ["Invoices", "Labor", "Labor hours", "Parts & equip.", "Tax", "Billed total"]) {
  const dialog = await open(label);
  await within(dialog).findByRole("table");
  expect(within(dialog).getAllByRole("row")).toHaveLength(6);
  expect(within(dialog).queryAllByRole("link")).toHaveLength(0);
  expect(within(dialog).queryByRole("button", { name: "Close", exact: true })).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel", exact: true }));
 }
 expect(fetcher).not.toHaveBeenCalled();
 expect((screen.getByTestId("button-download-line-detail") as HTMLButtonElement).disabled).toBe(true);
});

it.each(["Invoices", "Labor", "Labor hours", "Parts & equip.", "Tax", "Billed total"])("opens and saves editable source fields from %s", async label => {
 const fetcher = mount([], false, true);
 let dialog = await open(label);
 fireEvent.click(within(dialog).getAllByRole("row")[1]);
 const editor = await screen.findByRole("dialog", { name: "Edit record" });
 fireEvent.change(within(editor).getByLabelText("Invoice number"), { target: { value: "SAMPLE-CORRECTED" } });
 fireEvent.change(within(editor).getByLabelText("Quantity"), { target: { value: "4" } });
 fireEvent.change(within(editor).getByLabelText("Employee", { exact: true }), { target: { value: "2" } });
 fireEvent.change(within(editor).getByLabelText("Site", { exact: true }), { target: { value: "3" } });
 fireEvent.change(within(editor).getByLabelText("Description", { exact: true }), { target: { value: "Corrected work" } });
 fireEvent.click(within(editor).getByRole("button", { name: "Save", exact: true }));
 await screen.findByText("SAMPLE-CORRECTED", { exact: true });
 expect(fetcher).not.toHaveBeenCalled();
});
it("recalculates quantity four at fifty dollars to two hundred and updates the related cards", async () => {
 mount([], false, true);
 let dialog = await open("Labor");
 fireEvent.click(within(dialog).getAllByRole("row")[1]);
 const editor = await screen.findByRole("dialog", { name: "Edit record" });
 fireEvent.change(within(editor).getByLabelText("Quantity"), { target: { value: "4" } });
 expect(within(editor).getByText("Amount: $200.00")).toBeTruthy();
 fireEvent.click(within(editor).getByRole("button", { name: "Save", exact: true }));
 expect(await screen.findByText("$200.00", { exact: true })).toBeTruthy();
 dialog = screen.getByRole("dialog", { name: "Labor", exact: true });
 fireEvent.click(within(dialog).getByRole("button", { name: "Cancel", exact: true }));
 expect(within(screen.getByTestId("accounting-export-summary-chips")).getByText("$600.00", { exact: true })).toBeTruthy();
 expect(within(screen.getByTestId("accounting-export-summary-chips")).getByText("$850.00", { exact: true })).toBeTruthy();
});
it("cancels without changing the record", async () => {
 mount([], false, true);
 const dialog = await open("Labor");
 fireEvent.click(within(dialog).getAllByRole("row")[1]);
 const editor = await screen.findByRole("dialog", { name: "Edit record" });
 fireEvent.change(within(editor).getByLabelText("Quantity"), { target: { value: "4" } });
 fireEvent.click(within(editor).getByRole("button", { name: "Cancel", exact: true }));
 expect(screen.queryByText("$200.00", { exact: true })).toBeNull();
 expect(within(screen.getByRole("dialog", { name: "Labor", exact: true })).getAllByText("$100.00", { exact: true })).toHaveLength(5);
});
