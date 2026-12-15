import { sql, type SQL } from "drizzle-orm";
import type { WorkHubOwner } from "@workspace/api-zod";
import { reviewedSubmission, TicketSubmissionError } from "../lib/ticket-submissions";
import { ApprovalFlowError } from "./approval-flow";
import { WorkHubAccessError } from "./context-access";
type Executor = { execute(query: SQL): Promise<{ rows: Record<string, any>[] }> };

/** Ticket lock comes before the approval-request lock everywhere. */
export async function lockTicketApprovalSubject(tx: Executor, owner: WorkHubOwner, subject: { subjectType: string; subjectId: string; subjectVersion: number }) {
  if (subject.subjectType !== "ticket") return null;
  const id = Number(subject.subjectId);
  if (!Number.isSafeInteger(id) || id <= 0) throw new WorkHubAccessError("not_found");
  const ticket = (await tx.execute(sql`SELECT t.*, s.partner_id FROM tickets t
    JOIN site_locations s ON s.id=t.site_location_id WHERE t.id=${id} FOR UPDATE OF t`)).rows[0];
  if (!ticket || (owner.type === "partner" ? ticket.partner_id : ticket.vendor_id) !== owner.id)
    throw new WorkHubAccessError("not_found");
  const revision = Number(ticket.submission_revision ?? 0);
  if (Math.max(1, revision) !== subject.subjectVersion || (revision > 0 ? ticket.status !== "submitted" : !["submitted", "pending_review", "completed"].includes(ticket.status)))
    throw new ApprovalFlowError("This ticket revision is not awaiting review. Reload its submitted proof sheet.");
  try { return reviewedSubmission(ticket, subject.subjectVersion); }
  catch (error) { if (error instanceof TicketSubmissionError) throw new ApprovalFlowError(error.message); throw error; }
}
