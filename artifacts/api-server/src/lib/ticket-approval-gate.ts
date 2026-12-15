import { sql, type SQL } from "drizzle-orm";
import { TicketSubmissionError } from "./ticket-submissions";
import type { TicketApprovalRoutes } from "@workspace/gate-booth/ticket-routing";
type Executor = { execute(query: SQL): Promise<{ rows: Record<string, any>[] }> };

/** Called with the ticket locked, before its terminal approval/invoice transition. */
export async function assertTicketApprovalRouteComplete(tx: Executor, ticket: Record<string, any>, proofDigest?: string, requiredRoutes?: TicketApprovalRoutes): Promise<void> {
  const requests = (await tx.execute(sql`SELECT DISTINCT ON(r.owner_org_type,r.owner_org_id)
    r.id,r.owner_org_type AS owner_type,r.subject_version,r.status,
    (SELECT a.metadata FROM work_hub_audit_log a WHERE a.subject_type='approval' AND a.subject_id=r.id::text AND a.action='approval.requested'
      AND a.owner_org_type=r.owner_org_type AND a.owner_org_id=r.owner_org_id ORDER BY a.created_at,a.id LIMIT 1) AS definition,
    (SELECT count(*)::int FROM work_hub_approval_steps s WHERE s.request_id=r.id) AS total,
    (SELECT count(*)::int FROM work_hub_approval_steps s WHERE s.request_id=r.id AND s.decision='approved') AS approved
    FROM work_hub_approval_requests r JOIN site_locations location ON location.id=${ticket.site_location_id}
    WHERE r.subject_type='ticket' AND r.subject_id=${String(ticket.id)}
      AND ((r.owner_org_type='partner' AND r.owner_org_id=location.partner_id)
        OR (r.owner_org_type='vendor' AND r.owner_org_id=${ticket.vendor_id}))
    ORDER BY r.owner_org_type,r.owner_org_id,r.subject_version DESC,r.created_at DESC,r.id DESC`)).rows;
  const revision = Math.max(1, Number(ticket.submission_revision ?? 0));
  if (Object.keys(requiredRoutes ?? {}).some(type => !requests.some(request => request.owner_type === type)) || requests.some(request => Number(request.subject_version) !== revision || request.status !== "approved" || Number(request.total) < 1 || Number(request.approved) !== Number(request.total)
    || (proofDigest && request.definition?.routeVersion === 1 && request.definition.proofDigest !== proofDigest)))
    throw new TicketSubmissionError("ticket.submission_changed", "Complete every required approval on this submitted revision before final approval.");
}
