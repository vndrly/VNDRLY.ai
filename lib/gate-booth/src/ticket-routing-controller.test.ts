import { describe, expect, it, vi } from "vitest";
import { createTicketRoutingController, type TicketRoutingView } from "./ticket-routing-controller";
import { emptyTicketRouting } from "./ticket-routing";
const view = (): TicketRoutingView => ({ ticketId: 1, partnerId: 2, partnerName: "Partner", siteName: "Site", taxJurisdiction: null, document: emptyTicketRouting(), catalog: [], lineItems: [], totalCents: 0, invoiceTotalCents: null, invoices: [], problems: [] });
describe("ticket routing command receipts", () => {
  it("keeps the card renderable after an incomplete read and preserves an uncertain malformed save", async () => {
    const request = vi.fn().mockResolvedValueOnce({}).mockResolvedValueOnce(view()).mockResolvedValueOnce({});
    const c = createTicketRoutingController(1, request, () => "same-operation");
    await c.load();
    expect(c.getSnapshot().draft.stage).toBe("preparation");
    expect(c.getSnapshot().view).toBeNull();
    expect(c.getSnapshot().error).toContain("unavailable");
    await c.load();
    c.change(d => ({...d, fields:{...d.fields,partnerTrackingNumber:"0001"}}));
    await c.save();
    expect(c.getSnapshot().draft.fields.partnerTrackingNumber).toBe("0001");
    expect(c.getSnapshot().pending?.body.operationId).toBe("same-operation");
    expect(c.getSnapshot().error).toContain("could not be confirmed");
  });
  it("retries the exact operation after a lost response rather than creating another mutation", async () => {
    const initial = view();
    const request = vi.fn().mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValueOnce({ ...initial.document, version: 2 });
    const uuid = vi.fn(() => "operation-1");
    const c = createTicketRoutingController(1, request, uuid);
    await c.load();
    c.change(d => ({ ...d, fields: { ...d.fields, partnerTrackingNumber: "0001" } }));
    await c.save();
    expect(c.getSnapshot().pending).not.toBeNull();
    await c.save();
    await c.retry();
    expect(request.mock.calls[2]).toEqual(request.mock.calls[1]);
    expect(uuid).toHaveBeenCalledOnce();
    expect(c.getSnapshot().pending).toBeNull();
  });
  it("ignores results from a disposed actor and recovers after StrictMode cleanup replay", async () => {
    let resolve!: (v: TicketRoutingView) => void;
    const request = vi.fn().mockImplementationOnce(() => new Promise<TicketRoutingView>(r => { resolve = r; })).mockResolvedValueOnce(view());
    const c = createTicketRoutingController(1, request, () => "operation");
    const stale = c.load();
    c.dispose();
    await c.load();
    resolve({ ...view(), partnerName: "Stale actor" });
    await stale;
    expect(c.getSnapshot().view?.partnerName).toBe("Partner");
    expect(c.getSnapshot().busy).toBe(false);
  });
  it("requires saving coding changes before recording approval history", async () => {
    const request = vi.fn().mockResolvedValue(view());
    const c = createTicketRoutingController(1, request, () => "operation");
    await c.load();
    c.change(d => ({ ...d, fields: { ...d.fields, afe: "AFE-1" } }));
    await c.event("coding_review", "", "", null);
    expect(request).toHaveBeenCalledOnce();
    expect(c.getSnapshot().error).toContain("Save the routing changes");
  });
});
