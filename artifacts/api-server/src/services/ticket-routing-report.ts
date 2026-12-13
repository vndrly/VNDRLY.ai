import PDFDocument from "pdfkit";
import {
  TICKET_ROUTING_FIELDS,
  ticketRoutingLabel,
} from "@workspace/gate-booth/ticket-routing";
import { readTicketRouting } from "./ticket-routing";
import type { SessionPayload } from "../lib/session";

/** A read-only summary can be exported at every stage. Exporting does not
 * close work, submit a document, approve an invoice or record payment. */
export async function ticketRoutingReport(
  session: SessionPayload,
  ticketId: number,
) {
  const view = await readTicketRouting(session, ticketId);
  return renderTicketRoutingReport(view);
}
export async function renderTicketRoutingReport(view: Awaited<ReturnType<typeof readTicketRouting>>) {
  const ticketId = view.ticketId;
  const pdf = new PDFDocument({
    margin: 36,
    size: "LETTER",
    info: { Title: `VNDRLY Ticket ${ticketId} — Partner routing` },
  });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    pdf.on("end", () => resolve(Buffer.concat(chunks)));
    pdf.on("error", reject);
  });
  const line = (label: string, value: unknown) =>
    pdf.fontSize(10).text(`${label}: ${String(value ?? "")}`);
  pdf
    .fontSize(18)
    .text(`VNDRLY Ticket #${String(ticketId).padStart(8, "0")}`)
    .moveDown();
  line("Partner", view.partnerName);
  line("Site", view.siteName);
  line("Stage", ticketRoutingLabel(view.document.stage));
  line("Submission revision", view.document.submissionRevision);
  for (const field of TICKET_ROUTING_FIELDS)
    if (view.document.fields[field.key])
      line(field.label, view.document.fields[field.key]);
  line("Tax jurisdiction", view.taxJurisdiction ?? "Not resolved");
  line("Pre-tax charges", (view.totalCents / 100).toFixed(2));
  if (view.invoiceTotalCents !== null)
    line(
      "Invoiced amount including tax",
      (view.invoiceTotalCents / 100).toFixed(2),
    );
  if (view.document.serviceBinding) {
    line(
      "Matched partner catalog item",
      view.document.serviceBinding.partnerWorkTypeId,
    );
    line(
      "Mapping version",
      view.document.serviceBinding.mappingVersion ?? "Direct catalog selection",
    );
  }
  if (view.document.allocations.length) {
    pdf.moveDown().fontSize(13).text("Well / AFE allocations");
    for (const a of view.document.allocations)
      line(
        [a.well, a.afe, a.costCenter, a.glCode, a.serviceCode]
          .filter(Boolean)
          .join(" | "),
        (a.amountCents / 100).toFixed(2),
      );
  }
  if (view.lineItems.length) {
    pdf.moveDown().fontSize(13).text("Work summary");
    for (const item of view.lineItems)
      line(`Line ${item.id}`, item.description);
  }
  if (view.document.events.length) {
    pdf.moveDown().fontSize(13).text("Verification and submission history");
    for (const e of view.document.events) {
      line(
        ticketRoutingLabel(e.stage),
        `${e.at} | User ${e.actorId} | ${e.reference}`,
      );
      if (e.note) pdf.text(e.note);
    }
  }
  pdf.end();
  return {
    body: await complete,
    filename: `vndrly-ticket-${ticketId}-routing.pdf`,
    contentType: "application/pdf",
  };
}
