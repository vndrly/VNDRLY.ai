import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import type { TicketApprovalRoutes } from "@workspace/gate-booth/ticket-routing";
import { ticketApprovalRoutesSchema } from "./ticket-approval-profile";
import { TicketSubmissionError, type TicketSubmission } from "./ticket-submissions";
type Executor = { execute(query: SQL): Promise<{ rows: Record<string, any>[] }> };
export async function snapshotTicketApprovalRoutes(tx: Executor, ticket: Record<string, any>, knownProfile?: unknown): Promise<{ approvalRoutes: TicketApprovalRoutes; approvalProfileVersion: number | null }> {
  const profile = (knownProfile === undefined ? (await tx.execute(sql`SELECT b.ticket_routing_profile FROM vendor_partner_billing_settings b JOIN site_locations s ON s.partner_id=b.partner_id
    WHERE b.vendor_id=${ticket.vendor_id} AND s.id=${ticket.site_location_id} LIMIT 1`)).rows[0]?.ticket_routing_profile : knownProfile) as { approvalRoutes?: unknown; version?: number } | null;
  const prior = [...(ticket.proof_submissions ?? [])].sort((a, b) => Number(b.revision) - Number(a.revision))[0];
  const perTicket = ticket.submission_routing?.profile;
  const routes = perTicket?.approvalRoutes ?? prior?.approvalRoutes ?? profile?.approvalRoutes ?? {};
  const parsed = ticketApprovalRoutesSchema.safeParse(routes);
  if (!parsed.success) throw new TicketSubmissionError("ticket.proof_required", "The configured approval roles need administrator review before submitting.");
  return { approvalRoutes: parsed.data, approvalProfileVersion: perTicket?.version ?? prior?.approvalProfileVersion ?? profile?.version ?? null };
}

/** Runs inside the proof submission transaction: an unstaffed role rolls back the entire submission. */
export async function prepareTicketApprovalRequests(tx: Executor, ticket: Record<string, any>, proof: TicketSubmission): Promise<void> {
  if (!Object.keys(proof.approvalRoutes ?? {}).length) return;
  const partner = (await tx.execute(sql`SELECT partner_id FROM site_locations WHERE id=${ticket.site_location_id}`)).rows[0]?.partner_id;
  for (const type of ["vendor", "partner"] as const) {
    const definition = proof.approvalRoutes?.[type];
    if (!definition) continue;
    const ownerId = type === "vendor" ? Number(ticket.vendor_id) : Number(partner);
    if (!Number.isSafeInteger(ownerId) || ownerId < 1) throw new TicketSubmissionError("ticket.proof_required", "Approval company could not be resolved.");
    const ids = [...new Set(definition.stages.map(stage => stage.approverUserId))];
    const members = (await tx.execute(sql`SELECT DISTINCT u.id FROM users u JOIN user_org_memberships m ON m.user_id=u.id
      WHERE u.suspended_at IS NULL AND m.org_type=${type} AND (${type}='vendor' AND m.vendor_id=${ownerId} OR ${type}='partner' AND m.partner_id=${ownerId})
        AND u.id IN (${sql.join(ids.map(id => sql`${id}`), sql`, `)})`)).rows;
    if (ids.some(id => !members.some(member => member.id === id)))
      throw new TicketSubmissionError("ticket.proof_required", "An approval role has no current company member. Ask its administrator to update the route.");
    const requestId = randomUUID(), operationId = randomUUID();
    // Legacy manual routes on the same revision are retained as history, not allowed to weaken the configured route.
    const superseded = (await tx.execute(sql`UPDATE work_hub_approval_requests SET status='superseded' WHERE subject_type='ticket' AND subject_id=${String(ticket.id)}
      AND owner_org_type=${type} AND owner_org_id=${ownerId} AND subject_version=${proof.revision} AND status<>'superseded' RETURNING id`)).rows;
    for (const previous of superseded) await tx.execute(sql`INSERT INTO work_hub_audit_log(id,actor_user_id,owner_org_type,owner_org_id,action,subject_type,subject_id,source,operation_id,metadata)
      VALUES(${randomUUID()},${proof.submittedById},${type},${ownerId},'approval.superseded','approval',${previous.id},'worker',${operationId},
      ${JSON.stringify({ replacementRequestId: requestId, subjectVersion: proof.revision, proofDigest: proof.digest })}::jsonb)`);
    await tx.execute(sql`INSERT INTO work_hub_approval_requests(id,owner_org_type,owner_org_id,subject_type,subject_id,subject_version,mode,status,requested_by_id)
      VALUES(${requestId},${type},${ownerId},'ticket',${String(ticket.id)},${proof.revision},${definition.mode},'pending',${proof.submittedById})`);
    const stages = definition.stages.map((stage, index) => ({ ...stage, stepOrder: index + 1 }));
    for (const stage of stages) await tx.execute(sql`INSERT INTO work_hub_approval_steps(id,request_id,step_order,approver_user_id)
      VALUES(${randomUUID()},${requestId},${stage.stepOrder},${stage.approverUserId})`);
    await tx.execute(sql`INSERT INTO work_hub_audit_log(id,actor_user_id,owner_org_type,owner_org_id,action,subject_type,subject_id,new_version,source,operation_id,metadata)
      VALUES(${randomUUID()},${proof.submittedById},${type},${ownerId},'approval.requested','approval',${requestId},1,'worker',${operationId},
      ${JSON.stringify({ routeVersion: 1, policySource: "ticket-routing-profile", profileVersion: proof.approvalProfileVersion, stages, mode: definition.mode, subjectType: "ticket", subjectId: String(ticket.id), subjectVersion: proof.revision, proofDigest: proof.digest })}::jsonb)`);
  }
}
