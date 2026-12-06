import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { effectiveFinancialAmountSql } from "./effective-financial-line";
import {
  buildVendorOperatingAnalytics,
  type OperatingTicket,
  type OperatingInvoice,
  type OperatingSession,
} from "./vendor-operating-analytics";

/** No writes: current queues and period activity use the same authorized vendor scope. */
export async function queryVendorOperatingAnalytics(
  vendorId: number,
  days: number | null,
) {
  const [tickets, invoices, sessions] = await Promise.all([
    db.execute<OperatingTicket>(sql`
   SELECT t.id,t.status,t.lifecycle_state AS lifecycle,t.created_at AS created,t.updated_at AS updated,
    h.stage_at AS "stageAt",t.closed_at AS closed,t.site_location_id AS "siteId",s.name AS site,
    s.partner_id AS "customerId",p.name AS customer,w.name AS service,
    COALESCE(l.charges,0)::float8 AS charges,COALESCE(l.n,0)::int AS "lineCount",
    (t.scheduled_start_at IS NOT NULL) AS scheduled,
    (t.check_in_latitude BETWEEN -90 AND 90 AND t.check_in_longitude BETWEEN -180 AND 180) IS TRUE AS gps,
    COALESCE(h.n,0)::int AS "historyCount",COALESCE(h.reviewed,false) AS reviewed,COALESCE(h.returned,false) AS returned
   FROM tickets t JOIN site_locations s ON s.id=t.site_location_id JOIN partners p ON p.id=s.partner_id JOIN work_types w ON w.id=t.work_type_id
   LEFT JOIN LATERAL (SELECT SUM(${sql.raw(effectiveFinancialAmountSql("li"))}) AS charges,count(*) AS n FROM ticket_line_items li WHERE li.ticket_id=t.id) l ON true
   LEFT JOIN LATERAL (SELECT count(*) AS n,max(created_at) FILTER(WHERE to_status=t.status) AS stage_at,
     bool_or(to_status IN ('approved','kicked_back')) AS reviewed,bool_or(to_status='kicked_back') AS returned
     FROM ticket_status_history WHERE ticket_id=t.id) h ON true
   WHERE t.vendor_id=${vendorId}
  `),
    db.execute<OperatingInvoice>(
      sql`SELECT i.id,i.invoice_number AS number,p.name AS customer,i.status,i.total::float8 AS total,i.paid_amount::float8 AS paid,i.credited_amount::float8 AS credited,i.due_date AS due,i.paid_at AS "paidAt" FROM invoices i JOIN partners p ON p.id=i.partner_id WHERE i.vendor_id=${vendorId}`,
    ),
    db.execute<OperatingSession>(sql`SELECT ci.ticket_id AS "ticketId",ci.employee_id AS "employeeId",ci.check_in_at AS start,ci.check_out_at AS end,
   (ci.check_in_latitude BETWEEN -90 AND 90 AND ci.check_in_longitude BETWEEN -180 AND 180) IS TRUE AS gps
   FROM ticket_check_ins ci JOIN tickets t ON t.id=ci.ticket_id WHERE t.vendor_id=${vendorId}`),
  ]);
  const iso = (date: unknown) =>
    date == null ? null : new Date(date as string).toISOString();
  return buildVendorOperatingAnalytics(
    tickets.rows.map((t) => ({
      ...t,
      created: iso(t.created)!,
      updated: iso(t.updated)!,
      stageAt: iso(t.stageAt),
      closed: iso(t.closed),
    })),
    invoices.rows.map((i) => ({
      ...i,
      due: iso(i.due),
      paidAt: iso(i.paidAt),
    })),
    sessions.rows.map((s) => ({ ...s, start: iso(s.start)!, end: iso(s.end) })),
    days,
  );
}
