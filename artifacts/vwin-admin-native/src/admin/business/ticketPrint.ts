import { buildTicketProofPacket } from "../../../../../artifacts/vndrly/src/lib/proof-packet";
import { resolveEffectiveFinancialLine } from "../../../../../lib/db/src/format/effective-financial-line";
import type { TicketTaxPreview } from "../../../../../lib/db/src/ticket-tax-preview";
import { list, type RecordData } from "./model";

/** The native host prints this bounded structured schema, not arbitrary objects. */
export function ticketPrintDocument(
  ticket: RecordData,
  lines: RecordData[],
  notes: RecordData[],
  tax: TicketTaxPreview,
  history?: RecordData,
  revision?: number | null,
) {
  const money = (value: unknown) =>
    `${ticket.currency || "USD"} ${Number(value ?? 0).toFixed(2)}`;
  const packet = buildTicketProofPacket(ticket, lines, notes);
  const selected = list(history, "submissions").find(
    (row) => row.revision === (revision ?? history?.revision),
  );
  return {
    heading: `VNDRLY Tracking #${ticket.id}`,
    subtitle: `${ticket.siteName || "Site"} — ${ticket.workTypeName || "Service"}`,
    paragraphs: [
      `Vendor: ${ticket.vendorName || "—"} | Partner: ${ticket.partnerName || "—"}`,
      `Status: ${ticket.status || "—"} | Field phase: ${ticket.lifecycleState || "—"}`,
      `AFE: ${ticket.afe || "—"} | PO: ${ticket.poNumber || "—"}`,
      `Scope: ${ticket.description || "—"}`,
      `Check-in: ${ticket.checkInTime || "—"} | Check-out: ${ticket.checkOutTime || "—"}`,
      `Mileage: ${ticket.startingMileage ?? "—"} → ${ticket.endingMileage ?? "—"}`,
      ...packet.sections.map(
        (section) =>
          `${section.label}: ${section.complete ? "Complete" : "Needed"}. ${section.detail}`,
      ),
      ...(selected
        ? [
            `Submitted proof revision ${selected.revision} | Submitted: ${selected.submittedAt || "—"} | Digest: ${selected.digest || "—"}`,
            `Saved proof: ${list(selected.lineItems).length} line items, ${list(selected.notes).length} notes, ${list(selected.checkIns).length} check-ins, ${list(selected.gps).length} GPS points.`,
            ...list(selected.notes).map(
              (note) => `Submitted note: ${note.content || "—"}`,
            ),
          ]
        : ["No submitted proof revision is available."]),
      ...(ticket.notes ? [`Ticket notes: ${ticket.notes}`] : []),
      ...notes.map(
        (note) =>
          `Field note${note.createdAt ? ` (${note.createdAt})` : ""}: ${note.content || "—"}${list(note.attachments).length ? ` | Attachments: ${list(note.attachments).join(", ")}` : ""}`,
      ),
    ],
    columns: ["Type", "Description", "Quantity", "Unit price", "Amount"],
    rows: lines.map((line) => [
      line.type || "—",
      line.description || "—",
      String(line.quantity ?? ""),
      money(line.unitPrice),
      money(
        resolveEffectiveFinancialLine(
          line as Parameters<typeof resolveEffectiveFinancialLine>[0],
        ).currencyAmount,
      ),
    ]),
    totals: [
      {
        label: "Subtotal",
        value: money(tax.preciseTotals?.subtotal ?? tax.subtotal),
      },
      {
        label: "Tax",
        value: money(tax.preciseTotals?.taxAmount ?? tax.taxAmount),
      },
      {
        label: "Total",
        value: money(tax.preciseTotals?.grandTotal ?? tax.grandTotal),
      },
    ],
    footer: `Tax jurisdiction: ${tax.jurisdictionLabel || "—"} | Payment reference: ${ticket.paymentReference || "—"}. Current ticket and selected submitted proof are labeled separately.`,
  };
}
