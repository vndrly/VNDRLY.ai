import { sql, type SQL } from "drizzle-orm";
import type { WorkHubOwner } from "@workspace/api-zod";
import { WorkHubAccessError } from "./context-access";
type Executor = { execute(query: SQL): Promise<{ rows: Record<string, any>[] }> };
export async function readTicketApprovalRoute(tx: Executor, owner: WorkHubOwner, ticketId: number) {
  const ticket = (await tx.execute(sql`SELECT t.id,t.status,t.submission_revision FROM tickets t JOIN site_locations s ON s.id=t.site_location_id
    WHERE t.id=${ticketId} AND ((${owner.type}='partner' AND s.partner_id=${owner.id}) OR (${owner.type}='vendor' AND t.vendor_id=${owner.id}))`)).rows[0];
  if (!ticket) throw new WorkHubAccessError("not_found");
  const revision = Math.max(1, Number(ticket.submission_revision ?? 0));
  const requests = (await tx.execute(sql`SELECT r.id,r.subject_version AS "subjectVersion",r.mode,r.status,r.created_at AS "createdAt",
    (SELECT a.metadata FROM work_hub_audit_log a WHERE a.subject_type='approval' AND a.subject_id=r.id::text AND a.action='approval.requested'
      AND a.owner_org_type=r.owner_org_type AND a.owner_org_id=r.owner_org_id ORDER BY a.created_at,a.id LIMIT 1) AS definition,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',step.id,'stepOrder',step.step_order,'approverUserId',step.approver_user_id,
      'approverName',u.display_name,'decision',step.decision,'comment',step.comment,'decidedAt',step.decided_at,
      'stamp',(SELECT jsonb_build_object('signerName',a.metadata->>'signerName','operationId',a.operation_id,'proofDigest',a.metadata->>'proofDigest')
        FROM work_hub_audit_log a WHERE a.subject_type='approval' AND a.subject_id=r.id::text AND a.action IN ('approval.approved','approval.rejected')
          AND a.owner_org_type=r.owner_org_type AND a.owner_org_id=r.owner_org_id AND a.metadata->>'stepId'=step.id::text ORDER BY a.created_at,a.id LIMIT 1)) ORDER BY step.step_order,step.id)
      FROM work_hub_approval_steps step LEFT JOIN users u ON u.id=step.approver_user_id WHERE step.request_id=r.id),'[]'::jsonb) AS steps
    FROM work_hub_approval_requests r WHERE r.subject_type='ticket' AND r.subject_id=${String(ticketId)} AND r.owner_org_type=${owner.type} AND r.owner_org_id=${owner.id}
    ORDER BY r.subject_version DESC,r.created_at DESC,r.id DESC LIMIT 50`)).rows;
  return { ticketId, revision, status: ticket.status, requests };
}
