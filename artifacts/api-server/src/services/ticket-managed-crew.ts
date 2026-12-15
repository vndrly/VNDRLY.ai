import { randomUUID } from "node:crypto";
import { pool, type ManagedTicketCrewEntry } from "@workspace/db";
import type { PoolClient } from "pg";

export class ManagedCrewError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
const mutable = new Set(["initiated", "draft", "in_progress", "kicked_back"]);
type Reader = Pick<PoolClient, "query">;

export function managedRosterRow(ticketId: number, entry: ManagedTicketCrewEntry) {
  return { ...entry, id: -entry.managedUserId, rosterKey: `managed:${entry.managedUserId}`, ticketId, employeeId: -entry.managedUserId, vendorRole: "gatekeeper" };
}

export async function readManagedCrew(ticketId: number, reader: Reader = pool) {
  const row = (await reader.query("SELECT managed_crew FROM tickets WHERE id=$1", [ticketId])).rows[0];
  return ((row?.managed_crew ?? []) as ManagedTicketCrewEntry[]).filter(entry => !entry.removedAt).map(entry => managedRosterRow(ticketId, entry));
}

export async function directGateCrewIneligible(ticketId: number, employeeId: number, reader: Reader = pool) {
  const row = (await reader.query(`SELECT NOT EXISTS(SELECT 1 FROM vendor_people p
    JOIN users u ON u.id=p.user_id AND u.suspended_at IS NULL
    JOIN vendor_person_site_access a ON a.vendor_people_id=p.id AND a.site_location_id=t.site_location_id AND a.is_active=true
    WHERE p.id=$2 AND p.vendor_id=t.vendor_id AND p.is_active=true AND p.deleted_at IS NULL
      AND (EXISTS(SELECT 1 FROM vendor_person_operational_roles r WHERE r.vendor_people_id=p.id AND r.is_active=true AND r.role IN ('gatekeeper','gate_supervisor'))
      OR (NOT EXISTS(SELECT 1 FROM vendor_person_operational_roles r WHERE r.vendor_people_id=p.id) AND p.vendor_role IN ('gatekeeper','gate_supervisor')))) AS ineligible
    FROM tickets t JOIN work_types w ON w.id=t.work_type_id WHERE t.id=$1
      AND (lower(btrim(w.name)) IN ('gatekeeping','site security') OR lower(btrim(w.category)) IN ('gate','gate operations','site security'))`, [ticketId, employeeId])).rows[0];
  return row?.ineligible === true;
}

/** The caller checks actor permissions. Ticket locking serializes roster edits and
 * rechecks ticket tenancy/status before saving; grants are checked fresh on add. */
export async function changeManagedCrew(input: { ticketId: number; vendorId: number; actorUserId: number; managedUserId: number; action: "add" | "remove" }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ticket = (await client.query(`SELECT t.vendor_id,t.site_location_id,t.status,t.closed_at,t.managed_crew,
      (lower(btrim(w.name)) IN ('gatekeeping','site security') OR lower(btrim(w.category)) IN ('gate','gate operations','site security')) AS is_gate
      FROM tickets t JOIN work_types w ON w.id=t.work_type_id WHERE t.id=$1 FOR UPDATE OF t`, [input.ticketId])).rows[0];
    if (!ticket || ticket.vendor_id !== input.vendorId) throw new ManagedCrewError(404, "ticket.not_found");
    if (ticket.closed_at || !mutable.has(ticket.status)) throw new ManagedCrewError(409, "ticket.not_editable");
    const entries = (ticket.managed_crew ?? []) as ManagedTicketCrewEntry[];
    const active = entries.find(entry => entry.managedUserId === input.managedUserId && !entry.removedAt);
    const at = new Date().toISOString();
    let entry: ManagedTicketCrewEntry;
    if (input.action === "add") {
      if (!ticket.is_gate) throw new ManagedCrewError(400, "ticket.employee_not_eligible");
      const worker = (await client.query(`SELECT u.display_name FROM managed_subcontractor_worker_sponsorships s
        JOIN managed_subcontractor_role_grants g ON g.sponsorship_id=s.id
        JOIN managed_subcontractor_sponsors sponsor ON sponsor.managed_organization_id=s.managed_organization_id AND sponsor.sponsor_vendor_id=s.sponsor_vendor_id
        JOIN users u ON u.id=s.worker_user_id
        WHERE s.worker_user_id=$1 AND s.sponsor_vendor_id=$2 AND s.status='active' AND sponsor.status='active'
          AND g.status='active' AND g.site_id=$3 AND g.role IN ('gatekeeper','gate_supervisor') AND u.suspended_at IS NULL
        FOR SHARE OF s,g,sponsor,u`, [input.managedUserId, input.vendorId, ticket.site_location_id])).rows[0];
      if (!worker) throw new ManagedCrewError(400, "ticket.employee_not_eligible");
      if (active) throw new ManagedCrewError(409, "crew.already_on_roster");
      entry = { id: randomUUID(), managedUserId: input.managedUserId, employeeName: worker.display_name,
        addedAt: at, addedByUserId: input.actorUserId, removedAt: null, removedByUserId: null };
      entries.push(entry);
    } else {
      if (!active) throw new ManagedCrewError(404, "crew.not_on_roster");
      entry = active;
      entry.removedAt = at;
      entry.removedByUserId = input.actorUserId;
    }
    await client.query("UPDATE tickets SET managed_crew=$2::jsonb WHERE id=$1", [input.ticketId, JSON.stringify(entries)]);
    await client.query("COMMIT");
    return managedRosterRow(input.ticketId, entry);
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

/** Display-only projection. Exact ticket label, site and owner are required;
 * no site/time guessing and no writes to attendance or payroll. */
export async function readManagedTicketAttendance(ticketId: number, reader: Reader = pool) {
  return (await reader.query(`SELECT d.id,$1::int AS "ticketId",d.user_id AS "managedUserId",-d.user_id AS "employeeId",u.display_name AS "employeeName",
      d.started_at AS "checkInAt",d.ended_at AS "checkOutAt",'gate_duty' AS source,true AS "readOnly"
    FROM tickets t JOIN work_hub_shifts s ON s.owner_org_type='vendor' AND s.owner_org_id=t.vendor_id
      AND s.site_location_id=t.site_location_id AND s.ticket_number=t.id::text
    JOIN gate_duty_sessions d ON d.work_hub_shift_id=s.id
    JOIN users u ON u.id=d.user_id
    WHERE t.id=$1 AND EXISTS(SELECT 1 FROM jsonb_array_elements(t.managed_crew) c
      WHERE (c->>'managedUserId')::int=d.user_id)
    ORDER BY d.started_at`, [ticketId])).rows;
}
