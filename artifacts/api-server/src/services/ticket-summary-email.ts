import { createHash } from "node:crypto";
import { z } from "zod";
import { pool } from "@workspace/db";
import type { SessionPayload } from "../lib/session";
import { NOTIFICATION_COMPANY_HOLDS } from "../lib/notification-company-hold";
import { sendGateReportAttachmentEmail } from "../lib/sendgrid";
import { readTicketRouting, TicketRoutingError } from "./ticket-routing";
import { renderTicketRoutingReport } from "./ticket-routing-report";

const schema = z
  .object({
    operationId: z.string().uuid(),
    expectedVersion: z.number().int().nonnegative(),
  })
  .strict();
/** Explicit report delivery, independent from approval/payment. A lost provider
 * response is never resent automatically. The original attempt remains inspectable. */
export async function emailTicketSummary(
  session: SessionPayload,
  ticketId: number,
  raw: unknown,
) {
  const input = schema.parse(raw);
  const view = await readTicketRouting(session, ticketId); // Current membership/session, including retries.
  const hash = createHash("sha256")
    .update(JSON.stringify({ ticketId, ...input }))
    .digest("hex");
  const c = await pool.connect();
  let auditId: number;
  let destination: string;
  try {
    await c.query("BEGIN");
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [
      `ticket-summary-email:${ticketId}:${input.expectedVersion}`,
    ]);
    const prior = (
      await c.query(
        "SELECT id,tool_input,tool_output,result_status FROM assistant_action_audit WHERE user_id=$1 AND target_type='ticket-summary-email' AND target_id=$2 ORDER BY id DESC LIMIT 1",
        [session.userId, input.operationId],
      )
    ).rows[0];
    if (prior) {
      if (prior.tool_input?.commandHash !== hash)
        throw new TicketRoutingError(
          409,
          "ticket_routing.operation_changed",
          "This email operation belongs to another request.",
        );
      if (prior.result_status === "failed")
        throw new TicketRoutingError(
          503,
          "ticket_routing.email_unavailable",
          "The earlier summary was not sent. Delivery is unavailable or held.",
        );
      if (prior.result_status !== "completed")
        throw new TicketRoutingError(
          409,
          "ticket_routing.delivery_unconfirmed",
          "The earlier email has no confirmed delivery receipt. Inspect its provider status before sending another copy.",
        );
      await c.query("COMMIT");
      return prior.tool_output;
    }
    if (view.document.version !== input.expectedVersion)
      throw new TicketRoutingError(
        409,
        "ticket_routing.version_changed",
        "Routing changed. Reload before emailing the summary.",
      );
    if (
      NOTIFICATION_COMPANY_HOLDS.some((hold) => hold.vendorId === view.vendorId)
    )
      throw new TicketRoutingError(
        423,
        "ticket_routing.company_notification_hold",
        "This company's notification hold remains in effect; the report was not emailed.",
      );
    if (view.document.profile.channel !== "email")
      throw new TicketRoutingError(
        400,
        "ticket_routing.email_destination_required",
        "Choose the confirmed email submission channel and destination first.",
      );
    const parsed = z
      .string()
      .email()
      .max(320)
      .safeParse(view.document.profile.destination);
    if (!parsed.success)
      throw new TicketRoutingError(
        400,
        "ticket_routing.email_destination_required",
        "Enter one valid confirmed recipient email address.",
      );
    destination = parsed.data;
    const uncertain = (
      await c.query(
        "SELECT id FROM assistant_action_audit WHERE target_type='ticket-summary-email' AND tool_input->>'ticketId'=$1 AND tool_output->>'version'=$2 AND tool_output->>'destination'=$3 AND result_status IN ('pending','unconfirmed') LIMIT 1",
        [String(ticketId), String(input.expectedVersion), destination],
      )
    ).rows[0];
    if (uncertain)
      throw new TicketRoutingError(
        409,
        "ticket_routing.delivery_unconfirmed",
        "This summary already has an email awaiting confirmation. Inspect its provider status before sending another copy.",
      );
    auditId = Number(
      (
        await c.query(
          "INSERT INTO assistant_action_audit(user_id,actor_role,vendor_id,partner_id,client_surface,input_mode,provider,tool_name,action_type,target_type,target_id,tool_input,tool_output,result_status) VALUES($1,$2,$3,$4,'ticket-routing','typed','sendgrid','email_ticket_summary','delivery','ticket-summary-email',$5,$6::jsonb,$7::jsonb,'pending') RETURNING id",
          [
            session.userId,
            session.role,
            view.vendorId,
            view.partnerId,
            input.operationId,
            JSON.stringify({ ticketId, commandHash: hash }),
            JSON.stringify({
              ticketId,
              destination,
              version: view.document.version,
              phase: "pending",
            }),
          ],
        )
      ).rows[0].id,
    );
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
  let providerStarted = false;
  try {
    const report = await renderTicketRoutingReport(view);
    providerStarted = true;
    const sent = await sendGateReportAttachmentEmail({
      to: destination,
      subject: `VNDRLY ticket #${ticketId}${view.document.fields.partnerTrackingNumber ? ` / Partner ${view.document.fields.partnerTrackingNumber}` : ""} summary`,
      filename: report.filename,
      contentType: report.contentType,
      body: report.body,
    });
    const output = {
      document: view.document,
      message: `Summary email accepted for delivery. Receipt: ${sent.messageId ?? input.operationId}.`,
      receipt: {
        operationId: input.operationId,
        providerMessageId: sent.messageId ?? null,
        destination,
        sha256: createHash("sha256").update(report.body).digest("hex"),
        acceptedAt: new Date().toISOString(),
      },
    };
    await pool.query(
      "UPDATE assistant_action_audit SET result_status='completed',tool_output=$2::jsonb WHERE id=$1",
      [auditId, JSON.stringify(output)],
    );
    return output;
  } catch (error) {
    const knownNotSent =
      !providerStarted ||
      (error instanceof Error &&
        ["company_notification_hold", "SendGrid is not configured"].includes(
          error.message,
        ));
    await pool.query(
      "UPDATE assistant_action_audit SET result_status=$2,tool_output=$3::jsonb WHERE id=$1",
      [
        auditId,
        knownNotSent ? "failed" : "unconfirmed",
        JSON.stringify({
          ticketId,
          destination,
          version: view.document.version,
          phase: knownNotSent ? "not_sent" : "unconfirmed",
          at: new Date().toISOString(),
        }),
      ],
    );
    throw new TicketRoutingError(
      knownNotSent ? 503 : 409,
      knownNotSent
        ? "ticket_routing.email_unavailable"
        : "ticket_routing.delivery_unconfirmed",
      knownNotSent
        ? "The summary was not sent. Email delivery is unavailable or held."
        : "The email outcome could not be confirmed. Inspect the provider receipt before sending another copy.",
    );
  }
}
