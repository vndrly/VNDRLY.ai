import {canMobilizeSiteCom,ensureSiteComStartupTicket} from "./sitecom-startup-ticket";
import { linkedGateScope, linkGateSite, gateTrafficScope } from "./gate-links";
import { validateGateTopology, type GateTopology } from './gate-topology';
import { assertRequiredWorkClear } from "../work-hub/required-work-guard";
import {recordGateWorkday, endGateWorkdayForRecovery} from "./gate-workday";
import {WorkdayError} from "./workday";
import { GateTaskError, mutateGateTaskInTransaction } from "./gate-task-hopper";
import { createHash, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "@workspace/db";
import type { SessionPayload } from "../lib/session";
import { notifyGateSiteEvent } from "./gate-notification-events";
import { ensureGateWatchTicket } from "./gate-watch-ticket";
import { logger } from "../lib/logger";
import { gateRadiusFor } from "../lib/gate-test-allowance";
import { ObjectStorageService } from "../lib/objectStorage";
import { loadTemporaryOfficeGateWatches } from "./gate-temporary-office-coverage";
import {
  assembleShiftSnapshot,
  scopeHistoricalGatePreparation,
  type ShiftRecord,
  type ShiftItem,
  type ShiftSnapshot,
  type ShiftFact,
} from "./gate-change-over-snapshot";

export class ChangeOverError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const fail = (status: number, code: string, text: string): never => {
  throw new ChangeOverError(status, `change_over.${code}`, text);
};
type Queryable = Pick<PoolClient, "query">;
type ChangeOverAccess = { supervisor:boolean;site:any;user:any;temporaryStationIds?:string[];temporaryOfficeCoverage?:boolean };
export async function changeOverTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
  options: { repeatableRead?: boolean } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const client = await pool.connect();
    try {
      if (options.repeatableRead) {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ; SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '15s'");
      } else {
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout = '5s'");
        await client.query("SET LOCAL statement_timeout = '15s'");
      }
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      if(error instanceof GateTaskError)throw new ChangeOverError(error.status,"gate_task.rejected",error.message);
      if(error instanceof WorkdayError)throw new ChangeOverError(error.status,error.code,"Your shift clock could not be updated. Check your current company and retry; no Gate handoff was committed.");
      // PostgreSQL aborts a deadlock victim's entire transaction. Re-evaluate
      // authorization and the handoff revision after rollback; retain every
      // lock. Provider work stays outside this callback. Never replay an
      // uncertain commit, failed rollback, or a non-deadlock application error.
      if (
        attempt >= 2 ||
        !error || typeof error !== "object" ||
        !("code" in error) || error.code !== "40P01"
      ) throw error;
    } finally {
      client.release();
    }
    await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
  }
}

/** Re-evaluate database authorization even for valid signed sessions. */
export async function requireChangeOverAccess(
  client: Queryable,
  session: SessionPayload,
  siteId: number,
  options: { allowInactiveSite?: boolean;stationId?:string } = {},
):Promise<ChangeOverAccess> {
  if (!session.userId || !Number.isSafeInteger(siteId) || siteId < 1)
    return fail(403, "forbidden", "Assigned gate access required");
  if (client === pool && session.role === "vendor" && session.membershipRole === "admin" && session.vendorId && session.activeMembershipId) {
    const access = (await client.query(
      `SELECT json_build_object('id', account.id, 'role', account.role, 'session_version', account.session_version,
                 'suspended_at', account.suspended_at, 'display_name', account.display_name) AS account,
              json_build_object('id', site.id, 'name', site.name, 'partner_id', site.partner_id) AS site
       FROM site_locations site
       JOIN users account ON account.id=$2 AND account.session_version=$3 AND account.suspended_at IS NULL
       JOIN user_org_memberships membership ON membership.id=$4 AND membership.user_id=account.id
         AND membership.org_type='vendor' AND membership.vendor_id=$5 AND membership.role='admin'
       WHERE site.id=$1 AND ($6::boolean OR site.is_active IS DISTINCT FROM false) AND site.hidden IS DISTINCT FROM true
         AND EXISTS(SELECT 1 FROM site_work_assignments assignment
           WHERE assignment.vendor_id=$5 AND assignment.site_location_id=site.id AND assignment.is_gate_contractor=true)`,
      [siteId, session.userId, session.sv, session.activeMembershipId, session.vendorId, options.allowInactiveSite === true],
    )).rows[0];
    if (access) return { supervisor: true, site: access.site, user: access.account };
  }
  const user = (
    await client.query(
      "SELECT id, role, session_version, suspended_at, display_name FROM users WHERE id=$1",
      [session.userId],
    )
  ).rows[0];
  if (!user || user.suspended_at || user.session_version !== session.sv)
    return fail(401, "session_changed", "Sign in again to continue");
  const site = (
    await client.query(
      "SELECT id, name, partner_id FROM site_locations WHERE id=$1 AND ($2::boolean OR is_active IS DISTINCT FROM false) AND hidden IS DISTINCT FROM true",
      [siteId, options.allowInactiveSite === true],
    )
  ).rows[0];
  if (!site) return fail(403, "forbidden", "Site unavailable");
  if (session.role === "admin" && user.role === "admin")
    return { supervisor: true, site, user };
  if (session.role === "partner" && session.partnerId === site.partner_id) {
    const membership = await client.query(
      "SELECT id FROM user_org_memberships WHERE user_id=$1 AND partner_id=$2 AND org_type='partner' AND ($3::int IS NULL OR id=$3) AND role IN ('admin','member')",
      [session.userId, session.partnerId, session.activeMembershipId ?? null],
    );
    if (membership.rowCount) return { supervisor: true, site, user };
  }
  if (
    !["vendor", "field_employee"].includes(session.role ?? "") ||
    !session.vendorId
  )
    return fail(403, "forbidden", "Assigned gate access required");
  const assigned = await client.query(
    "SELECT id FROM site_work_assignments WHERE vendor_id=$1 AND site_location_id=$2 AND is_gate_contractor=true LIMIT 1",
    [session.vendorId, siteId],
  );
  if (!assigned.rowCount)
    return fail(403, "forbidden", "Your company is not designated as a Gate contractor at this site");
  const membership = await client.query(
    "SELECT id, vendor_people_id, role FROM user_org_memberships WHERE user_id=$1 AND vendor_id=$2 AND org_type='vendor' AND ($3::int IS NULL OR id=$3)",
    [session.userId, session.vendorId, session.activeMembershipId ?? null],
  );
  if (!membership.rowCount)
    return fail(403, "forbidden", "Current company membership required");
  if (
    session.role === "vendor" &&
    session.membershipRole === "admin" &&
    membership.rows.some((row) => row.role === "admin")
  ) {
    return { supervisor: true, site, user };
  }
  if (session.managedSubcontractor) {
    const grants = await client.query(
      `SELECT g.role FROM managed_subcontractor_worker_sponsorships w
      JOIN managed_subcontractor_role_grants g ON g.sponsorship_id=w.id
      WHERE w.worker_user_id=$1 AND w.sponsor_vendor_id=$2 AND w.status='active'
      AND g.site_id=$3 AND g.status='active' AND g.role IN ('gatekeeper','gate_supervisor')`,
      [session.userId, session.vendorId, siteId],
    );
    if (grants.rowCount)
      return {
        supervisor: grants.rows.some((r) => r.role === "gate_supervisor"),
        site,
        user,
      };
  } else {
    const personId = membership.rows[0]?.vendor_people_id;
    if (personId) {
      const normalized = await client.query(
        `SELECT r.role FROM vendor_person_operational_roles r
        JOIN vendor_person_site_access a ON a.vendor_people_id=r.vendor_people_id
        WHERE r.vendor_people_id=$1 AND r.is_active=true
        AND r.role IN ('gatekeeper','gate_supervisor')
        AND a.site_location_id=$2 AND a.is_active=true`,
        [personId, siteId],
      );
      if (normalized.rowCount) {
        return {
          supervisor: normalized.rows.some((row) => row.role === "gate_supervisor"),
          site,
          user,
        };
      }
    }
    const staff = await client.query(
      "SELECT vendor_role FROM vendor_people WHERE user_id=$1 AND vendor_id=$2 AND deleted_at IS NULL AND is_active=true AND vendor_role IN ('gatekeeper','gate_supervisor') AND NOT EXISTS(SELECT 1 FROM vendor_person_operational_roles configured_role WHERE configured_role.vendor_people_id=vendor_people.id) AND NOT EXISTS(SELECT 1 FROM vendor_person_site_access configured_access WHERE configured_access.vendor_people_id=vendor_people.id)",
      [session.userId, session.vendorId],
    );
    if (staff.rowCount)
      return {
        supervisor: staff.rows.some((r) => r.vendor_role === "gate_supervisor"),
        site,
        user,
      };
    const temporary=(await loadTemporaryOfficeGateWatches(client,session)).filter(watch=>watch.siteId===siteId && (!options.stationId || watch.stationId===options.stationId));
    if (temporary.length) return {supervisor:false,site,user,temporaryStationIds:temporary.map(watch=>watch.stationId)};
  }
  return fail(
    403,
    "forbidden",
    "Current gatekeeper or gate supervisor assignment required",
  );
}

async function stationAccess(
  client: Queryable,
  session: SessionPayload,
  stationId: string,
):Promise<ChangeOverAccess & {station:any}> {
  if (session.role === "vendor" && session.membershipRole === "admin" &&
      session.userId && session.vendorId && session.activeMembershipId) {
    const direct = (await client.query(`SELECT row_to_json(station) AS station,
        json_build_object('id',site.id,'name',site.name,'partner_id',site.partner_id) AS site,
        json_build_object('id',account.id,'role',account.role,'session_version',account.session_version,
          'suspended_at',account.suspended_at,'display_name',account.display_name) AS account
      FROM gate_stations station
      JOIN site_locations site ON site.id=station.site_id AND site.is_active IS DISTINCT FROM false AND site.hidden IS DISTINCT FROM true
      JOIN users account ON account.id=$2 AND account.session_version=$3 AND account.suspended_at IS NULL
      JOIN user_org_memberships membership ON membership.id=$4 AND membership.user_id=account.id
        AND membership.org_type='vendor' AND membership.vendor_id=$5 AND membership.role='admin'
      WHERE station.id=$1 AND EXISTS(SELECT 1 FROM site_work_assignments assignment
        WHERE assignment.vendor_id=$5 AND assignment.site_location_id=site.id AND assignment.is_gate_contractor=true)`,
      [stationId, session.userId, session.sv, session.activeMembershipId, session.vendorId])).rows[0];
    if (direct) return { station: direct.station, site: direct.site, user: direct.account, supervisor: true };
  }
  const station = (
    await client.query("SELECT * FROM gate_stations WHERE id=$1", [stationId])
  ).rows[0];
  if (!station) return fail(404, "not_found", "Gate not found");
  return {
    station,
    ...(await requireChangeOverAccess(client, session, station.site_id,{stationId})),
  };
}

/** Read-only handover preview and explicit self-assumption use current office authority. */
async function stationForOfficeSelfAssume(client:Queryable,session:SessionPayload,stationId:string):Promise<ChangeOverAccess & {station:any}> {
  try { return await stationAccess(client,session,stationId); }
  catch(error) { if(!(error instanceof ChangeOverError)||error.status!==403)throw error; }
  if(session.managedSubcontractor||!session.userId||!session.vendorId||!session.activeMembershipId)
    return fail(403,"forbidden","Current office access is required to cover this Gate");
  const row=(await client.query(`SELECT row_to_json(g) AS station,
      json_build_object('id',site.id,'name',site.name,'partner_id',site.partner_id) AS site,
      json_build_object('id',u.id,'role',u.role,'session_version',u.session_version,'display_name',u.display_name) AS account
    FROM gate_stations g JOIN site_locations site ON site.id=g.site_id
    JOIN users u ON u.id=$2 AND u.session_version=$3 AND u.suspended_at IS NULL
    JOIN user_org_memberships m ON m.id=u.active_membership_id AND m.user_id=u.id AND m.id=$4
      AND m.org_type='vendor' AND m.vendor_id=$5
    JOIN vendor_people p ON p.id=m.vendor_people_id AND p.user_id=u.id AND p.vendor_id=m.vendor_id
      AND p.is_active=true AND p.deleted_at IS NULL
    WHERE g.id=$1 AND site.is_active IS DISTINCT FROM false AND site.hidden IS DISTINCT FROM true
      AND (p.vendor_role IN ('office','both') OR EXISTS(SELECT 1 FROM vendor_person_operational_roles r
        WHERE r.vendor_people_id=p.id AND r.is_active=true AND r.role='office'))
      AND EXISTS(SELECT 1 FROM site_work_assignments a WHERE a.site_location_id=site.id AND a.vendor_id=m.vendor_id AND a.is_gate_contractor=true)`,
    [stationId,session.userId,session.sv,session.activeMembershipId,session.vendorId])).rows[0];
  if(!row)return fail(403,"forbidden","Current office access is required to cover this Gate");
  await requireGateStationManagementAccess(client,session,Number(row.site.id));
  return {station:row.station,site:row.site,user:row.account,supervisor:false,temporaryOfficeCoverage:true};
}
async function lockStation(client: PoolClient, stationId: string) {
  const result = await client.query("SELECT id,active FROM gate_stations WHERE id=$1 FOR UPDATE", [
    stationId,
  ]);
  return result.rows[0]?.active as boolean | undefined;
}
async function activeShift(client: Queryable, stationId: string) {
  return (
    (
      await client.query(
        "SELECT s.*, u.display_name AS operator_name FROM gate_shifts s JOIN users u ON u.id=s.operator_id WHERE station_id=$1 AND ended_at IS NULL",
        [stationId],
      )
    ).rows[0] ?? null
  );
}
async function activeDutyMember(
  client: Queryable,
  stationId: string,
  userId: number | undefined,
) {
  if (!userId) return false;
  return Boolean(
    (
      await client.query(
        "SELECT 1 FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL LIMIT 1",
        [stationId, userId],
      )
    ).rowCount,
  );
}
async function activeRoster(client: Queryable, stationId: string) {
  return (
    await client.query(
      `SELECT d.id,d.station_id AS "stationId",d.user_id AS "userId",
        d.work_hub_shift_id AS "workHubShiftId",d.work_session_id AS "workSessionId",
        d.started_at AS "startedAt",coalesce(u.display_name,u.username) AS "userName"
       FROM gate_duty_sessions d JOIN users u ON u.id=d.user_id
       WHERE d.station_id=$1 AND d.ended_at IS NULL
       ORDER BY d.started_at,d.id`,
      [stationId],
    )
  ).rows;
}

async function changeOverDashboardBundle(client: Queryable, stationId: string) {
  const row = (await client.query(`WITH active_shift AS MATERIALIZED (
      SELECT shift.*,account.display_name AS operator_name
      FROM gate_shifts shift JOIN users account ON account.id=shift.operator_id
      WHERE shift.station_id=$1 AND shift.ended_at IS NULL
      ORDER BY shift.started_at DESC,shift.id DESC LIMIT 1
    ), released_watch AS MATERIALIZED (
      SELECT shift.*,coalesce(account.display_name,account.username) AS operator_name
      FROM gate_shifts shift JOIN users account ON account.id=shift.operator_id
      JOIN gate_preparations preparation ON preparation.id=shift.preparation_id
      WHERE shift.station_id=$1 AND shift.ended_at IS NOT NULL
        AND preparation.summary->>'watchReleased'='true'
        AND NOT EXISTS(SELECT 1 FROM gate_handovers handoff JOIN gate_preparations prior ON prior.id=handoff.preparation_id
          WHERE handoff.preparation_id=preparation.id OR prior.summary->>'originalPreparationId'=preparation.id::text)
        AND NOT EXISTS(SELECT 1 FROM active_shift)
      ORDER BY shift.ended_at DESC LIMIT 1
    ), selected_watch AS MATERIALIZED (
      SELECT id,started_at,preparation_id FROM active_shift
      UNION ALL SELECT id,started_at,preparation_id FROM released_watch
      LIMIT 1
    )
    SELECT (SELECT row_to_json(active_shift) FROM active_shift) AS shift,
      (SELECT row_to_json(released_watch) FROM released_watch) AS released_watch,
      EXISTS(SELECT 1 FROM workforce_coverage_records record JOIN work_hub_shifts scheduled ON scheduled.id=record.shift_id
        JOIN active_shift active ON true WHERE scheduled.gate_station_id=$1 AND scheduled.starts_at<=now() AND scheduled.ends_at>now()
          AND record.state='unconfirmed' AND record.updated_at>=active.started_at LIMIT 1) AS coverage_unconfirmed,
      (SELECT row_to_json(preparation) FROM gate_preparations preparation
        JOIN selected_watch selected ON selected.preparation_id=preparation.id) AS preparation,
      COALESCE((SELECT json_agg(roster ORDER BY roster."startedAt",roster.id) FROM (
        SELECT duty.id,duty.station_id AS "stationId",duty.user_id AS "userId",
          duty.work_hub_shift_id AS "workHubShiftId",duty.work_session_id AS "workSessionId",
          duty.started_at AS "startedAt",coalesce(account.display_name,account.username) AS "userName"
        FROM gate_duty_sessions duty JOIN users account ON account.id=duty.user_id
        WHERE duty.station_id=$1 AND duty.ended_at IS NULL
      ) roster),'[]'::json) AS roster`, [stationId])).rows[0];
  return {
    shift: row?.shift ?? null,
    releasedWatch: row?.released_watch ?? null,
    coverageUnconfirmed: Boolean(row?.coverage_unconfirmed),
    preparation: row?.preparation ?? null,
    roster: Array.isArray(row?.roster) ? row.roster : [],
  };
}

/** Names and gate assignments only, limited to the caller's authorized sites/company. */
export async function listActiveGateWatches(session: SessionPayload) {
  const sites = await listChangeOverSites(session);
  const rows = (await pool.query(`SELECT d.station_id AS "stationId",g.name AS "gateName",g.site_id AS "siteId",s.name AS "siteName",
    d.user_id AS "userId",coalesce(u.display_name,u.username) AS name,min(d.started_at) AS "startedAt",w.id AS "watchId"
    FROM (SELECT station_id,user_id,started_at FROM gate_duty_sessions WHERE ended_at IS NULL
      UNION ALL SELECT station_id,operator_id,started_at FROM gate_shifts WHERE ended_at IS NULL) d
    JOIN gate_stations g ON g.id=d.station_id JOIN site_locations s ON s.id=g.site_id JOIN users u ON u.id=d.user_id
    LEFT JOIN gate_shifts w ON w.station_id=d.station_id AND w.operator_id=d.user_id AND w.ended_at IS NULL
    WHERE g.active=true AND g.site_id=ANY($1::int[]) AND ($2::int IS NULL OR EXISTS(
      SELECT 1 FROM user_org_memberships m WHERE m.user_id=d.user_id AND m.vendor_id=$2 AND m.org_type='vendor'))
    GROUP BY d.station_id,g.name,g.site_id,s.name,d.user_id,u.display_name,u.username,w.id ORDER BY s.name,g.name,name`,[sites.map(s=>s.id),session.vendorId??null])).rows;
  const managed=new Set<string>();
  for(const row of rows) {
    try { await requireGateWatchAdmin(pool,session,row.stationId);managed.add(row.stationId); }
    catch(error) { if(!(error instanceof ChangeOverError) || error.status!==403)throw error; }
  }
  return { watches: rows.map(row=>({...row,canManage:managed.has(row.stationId)&&Boolean(row.watchId)})) };
}

async function requireGateWatchAdmin(client: Queryable, session:SessionPayload, stationId:string) {
  const access=await stationAccess(client,session,stationId);
  if(session.realm==="demo"||session.publicDemo)return fail(403,"read_only","Demo access is read only");
  const membership=session.role==="admin"?true:Boolean((await client.query(
    "SELECT id FROM user_org_memberships WHERE id=$1 AND user_id=$2 AND role='admin' AND org_type=$3 AND CASE WHEN org_type='vendor' THEN vendor_id ELSE partner_id END=$4",
    [session.activeMembershipId,session.userId,session.vendorId?"vendor":"partner",session.vendorId??session.partnerId])).rowCount);
  if(!access.supervisor||!membership)return fail(403,"admin_required","Administrator access required");
  return access;
}

type GateClosureDestination = { id: string; name: string; siteId: number; active: boolean };

async function gateClosureDestinations(client: Queryable, session: SessionPayload, access: Awaited<ReturnType<typeof requireGateWatchAdmin>>) {
  const { station, site } = access;
  const scope = await gateTrafficScope(client, session, site.id, station.id, true);
  const gates = (scope.gates as GateClosureDestination[])
    .filter(gate => gate.id !== station.id && gate.active)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const preferred = [station.topology?.parentGateId, station.topology?.parallelGateId]
    .map(id => gates.find(gate => gate.id === id)).find(Boolean) ?? gates[0];
  return { gates, defaultGateId: preferred?.id ?? null };
}

export async function getGateClosureOptions(session: SessionPayload, stationId: string) {
  const access = await requireGateWatchAdmin(pool, session, stationId);
  const [destinations, watch] = await Promise.all([
    gateClosureDestinations(pool, session, access),
    activeShift(pool, stationId),
  ]);
  return {
    ...destinations,
    watch: watch ? { id: watch.id, operatorName: watch.operator_name ?? "Gatekeeper" } : null,
  };
}

export async function getGateActivityStatusReceipt(session: SessionPayload, stationId: string, operationId: string) {
  const access = await requireGateWatchAdmin(pool, session, stationId);
  const receipt = (await pool.query(`SELECT metadata->'result' AS result FROM work_hub_audit_log
    WHERE actor_user_id=$1 AND operation_id=$2 AND action='gate.operating_status.changed'
      AND owner_org_type=$3 AND owner_org_id=$4 AND subject_id=$5`,
    [session.userId, operationId, session.vendorId ? "vendor" : "partner", session.vendorId ?? access.site.partner_id, stationId])).rows[0]?.result;
  return { receipt: receipt ?? null };
}

export async function setGateActivityStatus(session: SessionPayload, input: {
  stationId: string;
  active: boolean;
  expectedVersion: number;
  operationId: string;
  receivingGateId?: string;
  expectedReceivingGateId?: string | null;
  expectedWatchId?: string | null;
}) {
  return changeOverTransaction(async client => {
    const access = await requireGateWatchAdmin(client, session, input.stationId);
    const { stationId, active } = input;
    const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    // Serialize retries even if an operation ID is accidentally used for another gate.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`gate-status:${session.userId}:${input.operationId}`]);
    const ownerType = session.vendorId ? "vendor" : "partner";
    const ownerId = session.vendorId ?? access.site.partner_id;
    const previous = (await client.query(`SELECT metadata FROM work_hub_audit_log WHERE actor_user_id=$1 AND operation_id=$2
      AND action='gate.operating_status.changed' AND owner_org_type=$3 AND owner_org_id=$4`,
    [session.userId, input.operationId, ownerType, ownerId])).rows[0]?.metadata;
    if (previous) {
      if (previous.fingerprint !== fingerprint) return fail(409, "operation_conflict", "This operation belongs to a different gate change.");
      return previous.result;
    }

    // Lock both gates in a common order so two simultaneous closures cannot route to one another.
    const destinations = active ? null : await gateClosureDestinations(client, session, access);
    const receivingGateId = input.receivingGateId ?? destinations?.defaultGateId;
    if (input.receivingGateId && !destinations?.gates.some(gate => gate.id === input.receivingGateId))
      return fail(409, "receiving_gate_unavailable", "Choose an active linked gate or retry with the automatic choice.");
    const ids = receivingGateId ? [stationId, receivingGateId] : [stationId];
    const locked = (await client.query("SELECT id,name,version,active FROM gate_stations WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE", [ids])).rows;
    const gate = locked.find(row => row.id === stationId);
    if (!gate || gate.version !== input.expectedVersion || gate.active === active)
      return fail(409, "gate_version_conflict", "Gate status changed. Refresh and try again.");
    const receivingGate = locked.find(row => row.id === receivingGateId && row.active);
    if (input.receivingGateId && !receivingGate)
      return fail(409, "receiving_gate_unavailable", "The receiving gate closed. Choose another gate or retry with the automatic choice.");

    const now = new Date();
    const shift = active ? null : await activeShift(client, stationId);
    if (input.expectedWatchId !== undefined && input.expectedWatchId !== (shift?.id ?? null))
      return fail(409, "shift_changed", "The watch changed. Review who is on watch before closing the gate.");
    if (input.expectedReceivingGateId !== undefined && input.expectedReceivingGateId !== (receivingGate?.id ?? null))
      return fail(409, "receiving_gate_changed", "The receiving gate changed. Review the updated handoff before closing the gate.");
    if (shift) {
      const facts = await gateTrafficSnapshot(client, session, access.site.id, stationId, shift.started_at, false, true);
      const signed = shift.preparation_id
        ? (await client.query("SELECT notes,summary FROM gate_preparations WHERE id=$1", [shift.preparation_id])).rows[0]
        : null;
      const preparation = (await client.query(
        "INSERT INTO gate_preparations(shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [shift.id, session.userId, JSON.stringify(facts), signed?.notes ?? "", JSON.stringify({
          source: "structured_facts", facts: facts.facts, signature: signed?.summary?.signature,
          watchReleased: true, gateClosed: true, receivingGateId: receivingGate?.id ?? null,
        })],
      )).rows[0];
      await client.query("UPDATE gate_shifts SET ended_at=$2,preparation_id=$3 WHERE id=$1", [shift.id, now, preparation.id]);
    }
    if (!active) await client.query(
      "UPDATE gate_duty_sessions SET ended_at=$2,ended_by_user_id=$3,end_reason='Gate closed by administrator' WHERE station_id=$1 AND ended_at IS NULL",
      [stationId, now, session.userId],
    );
    await client.query("UPDATE gate_stations SET active=$2,version=version+1 WHERE id=$1", [stationId, active]);
    const result = {
      stationId, active, version: gate.version + 1, endedWatchId: shift?.id ?? null,
      receivingGate: receivingGate ? { id: receivingGate.id, name: receivingGate.name } : null,
    };
    await client.query(`INSERT INTO work_hub_audit_log(actor_user_id,owner_org_type,owner_org_id,action,subject_type,subject_id,prior_version,new_version,source,operation_id,metadata)
      VALUES($1,$2,$3,'gate.operating_status.changed','gate_location',$4,$5,$6,'web',$7,$8::jsonb)`,
    [session.userId, ownerType, ownerId, stationId, gate.version, result.version, input.operationId, JSON.stringify({ fingerprint, result })]);
    return result;
  });
}

async function availableWatchStanders(client:Queryable,session:SessionPayload,stationId:string) {
  const candidates=await recoveryOperators(client,session,stationId);
  if(!candidates.length)return [];
  const eligible=new Set((await client.query(`SELECT DISTINCT p.user_id FROM vendor_people p
    WHERE p.user_id=ANY($1::int[]) AND p.is_active=true AND p.deleted_at IS NULL
    AND ($2::int IS NULL OR p.vendor_id=$2)
    AND (p.vendor_role IN ('gatekeeper','gate_supervisor') OR EXISTS(SELECT 1 FROM vendor_person_operational_roles r WHERE r.vendor_people_id=p.id AND r.is_active=true AND r.role IN ('gatekeeper','gate_supervisor')))
    AND NOT EXISTS(SELECT 1 FROM gate_duty_sessions d WHERE d.user_id=p.user_id AND d.ended_at IS NULL)`,[candidates.map(p=>p.userId),session.vendorId??null])).rows.map(row=>row.user_id));
  return candidates.filter(p=>eligible.has(p.userId)&&p.userId!==session.userId);
}
export async function listAvailableGateWatchStanders(session:SessionPayload,stationId:string) {
  await requireGateWatchAdmin(pool,session,stationId);
  return {operators:(await availableWatchStanders(pool,session,stationId)).map(({session:_session,...person})=>person)};
}

type AdminWatchInput={stationId:string;expectedShiftId:string;operationId:string;action:"assume"|"assign";targetMembershipId?:number;preparationId?:string|null;reviewedRevision?:string;acknowledged?:boolean;allowUnprepared?:boolean};
async function adminWatchReceipt(client:Queryable,session:SessionPayload,stationId:string,operationId:string) {
  const row=(await client.query("SELECT result_json FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='gate.watch.admin' AND operation_id=$2",[session.userId,operationId])).rows[0];
  if(row&&row.result_json.stationId!==stationId)return fail(409,"operation_conflict","Operation belongs to a different gate");
  if(row&&(row.result_json.actorVendorId!==(session.vendorId??null)||row.result_json.actorPartnerId!==(session.partnerId??null)))return fail(409,"operation_conflict","Return to the original company to recover this assignment");
  return row?.result_json??null;
}
export async function getAdminGateWatchOperation(session:SessionPayload,stationId:string,operationId:string) {
  await requireGateWatchAdmin(pool,session,stationId);
  return {receipt:await adminWatchReceipt(pool,session,stationId,operationId)};
}

/** Immediate admin custody transfer; the assignment is not the recipient's attendance or paid-clock report. */
export async function administerGateWatch(session:SessionPayload,input:AdminWatchInput) {
  const receipt=await changeOverTransaction(async c=>{
    const access=await requireGateWatchAdmin(c,session,input.stationId);
    await lockStation(c,input.stationId);
    const prior=await adminWatchReceipt(c,session,input.stationId,input.operationId);
    if(prior) {
      if(prior.expectedShiftId!==input.expectedShiftId||prior.action!==input.action||prior.targetMembershipId!==(input.targetMembershipId??null))return fail(409,"operation_conflict","Operation already used for a different assignment");
      return prior;
    }
    const shift=await activeShift(c,input.stationId);
    if(!shift||shift.id!==input.expectedShiftId)return fail(409,"shift_changed","Watch changed; refresh before assigning");
    if(access.station.active===false)return fail(409,"station_inactive","This gate is inactive");
    const candidate=input.action==="assign"?(await availableWatchStanders(c,session,input.stationId)).find(p=>p.membershipId===input.targetMembershipId):null;
    if(input.action==="assign"&&!candidate)return fail(409,"operator_unavailable","This watch stander is no longer available");
    const incoming=candidate?.session??session,incomingName=candidate?.name??access.user.display_name??"Administrator";
    if(incoming.userId===shift.operator_id)return fail(409,"operator_on_watch","You already hold this watch");
    // Serialize assignments to the same worker across gates, then recheck availability.
    await c.query("SELECT id FROM users WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE",[[incoming.userId,shift.operator_id]]);
    if((await c.query("SELECT id FROM gate_shifts WHERE operator_id=$1 AND ended_at IS NULL UNION ALL SELECT id FROM gate_duty_sessions WHERE user_id=$1 AND ended_at IS NULL LIMIT 1",[incoming.userId])).rowCount)return fail(409,"operator_on_watch","Choose someone who is not currently on watch");
    await requireChangeOverAccess(c,incoming,access.station.site_id);
    if(input.action==="assume"&&session.userId&&(session.vendorId||session.partnerId))await assertRequiredWorkClear(c,session.userId,session.partnerId?{type:"partner",id:session.partnerId}:{type:"vendor",id:session.vendorId!});
    const facts=await gateTrafficSnapshot(c, session,access.station.site_id,input.stationId,shift.started_at),now=new Date();
    if(input.action==="assume"&&input.acknowledged!==undefined) {
      if(!input.acknowledged||(shift.preparation_id??null)!==(input.preparationId??null)||(!shift.preparation_id&&!input.allowUnprepared))return fail(409,"stale","The handover changed. Review it again before assuming the watch.");
      if(facts.revision!==input.reviewedRevision)return fail(409,"stale","Gate activity changed. Review it again before assuming the watch.");
    }
    const oldPreparation=shift.preparation_id?(await c.query("SELECT notes,summary FROM gate_preparations WHERE id=$1",[shift.preparation_id])).rows[0]:null;
    const oldNotes=oldPreparation?.notes??"";
    await c.query("INSERT INTO gate_preparations(id,shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5,$6)",[input.operationId,shift.id,session.userId,JSON.stringify(facts),oldNotes,JSON.stringify({source:"structured_facts",facts:facts.facts,handoverPrepared:Boolean(shift.preparation_id),signature:oldPreparation?.summary?.signature,administrativeTransfer:{actorId:session.userId,action:input.action,assignedUserId:incoming.userId,assigneeAcknowledged:input.action==="assume",physicalAttendanceVerified:false}})]);
    const scheduled=(await c.query(`SELECT s.id,s.title,s.ends_at FROM work_hub_shifts s WHERE s.gate_station_id=$1 AND s.owner_org_type='vendor' AND s.owner_org_id=$2 AND s.starts_at<=$3 AND s.ends_at>$3 AND s.milestone_status<>'cancelled' ORDER BY s.starts_at DESC LIMIT 1 FOR UPDATE`,[input.stationId,incoming.vendorId??null,now])).rows[0];
    if(scheduled) {
      await c.query("UPDATE work_hub_shift_assignments SET status='cancelled' WHERE shift_id=$1 AND user_id=$2 AND status IN ('assigned','accepted','claimed')",[scheduled.id,shift.operator_id]);
      await c.query("INSERT INTO work_hub_shift_assignments(shift_id,user_id,assigned_by_id,status) VALUES($1,$2,$3,'assigned') ON CONFLICT(shift_id,user_id) DO UPDATE SET status='assigned',assigned_by_id=excluded.assigned_by_id",[scheduled.id,incoming.userId,session.userId]);
      await c.query("UPDATE work_hub_shifts SET version=version+1,updated_at=$2 WHERE id=$1",[scheduled.id,now]);
    }
    await c.query("UPDATE gate_shifts SET ended_at=$2,preparation_id=$3 WHERE id=$1 AND ended_at IS NULL",[shift.id,now,input.operationId]);
    await c.query("UPDATE gate_duty_sessions SET ended_at=$3,ended_by_user_id=$2,end_reason='Administrative watch transfer; paid shift unchanged' WHERE station_id=$1 AND user_id=$4 AND ended_at IS NULL",[input.stationId,session.userId,now,shift.operator_id]);
    const next=(await c.query("INSERT INTO gate_shifts(station_id,operator_id,started_at) VALUES($1,$2,$3) RETURNING id",[input.stationId,incoming.userId,now])).rows[0];
    await c.query("INSERT INTO gate_duty_sessions(station_id,user_id,work_hub_shift_id,source_legacy_shift_id,started_at,source,idempotency_key,post_coverage) VALUES($1,$2,$3,$4,$5,'web',$6,$7::jsonb)",[input.stationId,incoming.userId,scheduled?.id??null,next.id,now,input.operationId,JSON.stringify({...(incoming.vendorId?{vendorId:incoming.vendorId}:{partnerId:incoming.partnerId}),assignedBy:session.userId,assigneeAcknowledged:input.action==="assume",physicalAttendanceVerified:false})]);
    const watchTicket = input.action === "assume" && incoming.vendorId ? await ensureGateWatchTicket(c, incoming, input.stationId, access.station.site_id) : null;
    if (watchTicket?.ticketBlocker) throw new ChangeOverError(409, watchTicket.ticketBlocker, "The watch ticket could not be opened. Check the approved Gate service and scheduled ticket; no watch change was committed.");
    await c.query("INSERT INTO gate_handovers(id,preparation_id,incoming_shift_id,incoming_user_id,outgoing_name,incoming_name,acknowledged_at) VALUES($1,$1,$2,$3,$4,$5,$6)",[input.operationId,next.id,incoming.userId,shift.operator_name??"Gatekeeper",incomingName,now]);
    await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'admin_assignment',$4)",[input.stationId,session.userId,next.id,`Watch ${input.action==="assume"?"assumed":"assigned"} by administrator to ${incomingName}; paid shifts and sign-ins unchanged.`]);
    let notification=null;
    if(input.action==="assign") {
      const title=`Watch assigned — ${access.site.name} · ${access.station.name}`;
      const body=`${access.user.display_name??"An administrator"} assigned you the current watch at ${access.site.name}, ${access.station.name}.${scheduled?` Scheduled through ${new Date(scheduled.ends_at).toLocaleString("en-US",{timeZone:"America/Chicago"})} (America/Chicago).`:""} Open Gate Dashboard to review the handoff.`;
      const link=`/gate/change-over?siteId=${access.station.site_id}&stationId=${input.stationId}`;
      notification=(await c.query("INSERT INTO notifications(user_id,type,category,title,body,link,dedupe_key,urgent_delivery_pending) VALUES($1,'gate_watch_assigned','system',$2,$3,$4,$5,true) RETURNING id,user_id AS \"userId\",type,title,body,link,created_at AS \"createdAt\"",[incoming.userId,title,body,link,`gate-watch-assigned:${input.operationId}`])).rows[0];
    }
    const result={operationId:input.operationId,actorVendorId:session.vendorId??null,actorPartnerId:session.partnerId??null,stationId:input.stationId,expectedShiftId:input.expectedShiftId,action:input.action,targetMembershipId:input.targetMembershipId??null,watchId:next.id,workerUserId:incoming.userId,workerName:incomingName,shiftId:watchTicket?.shiftId??scheduled?.id??null,...(watchTicket?{ticketId:watchTicket.ticketId}:input.action==="assume"?{ticketId:null,ticketStatus:"unavailable",ticketBlocker:"gate_ticket.vendor_context_required"}:{}),notification,assignedAt:now.toISOString()};
    await c.query("INSERT INTO work_hub_client_operations(user_id,command_kind,operation_id,owner_org_type,owner_org_id,result_json,applied_at) VALUES($1,'gate.watch.admin',$2,$3,$4,$5::jsonb,$6)",[session.userId,input.operationId,session.vendorId?"vendor":"partner",session.vendorId??access.site.partner_id,JSON.stringify(result),now]);
    return result;
  });
  if(receipt.notification) {
    // The durable marker is committed first; the existing alert worker recovers provider failures.
    try {
      const {publishNotificationCreated}=await import("../lib/notification-events");
      const n=receipt.notification;
      publishNotificationCreated({userId:n.userId,notificationId:n.id,notifType:n.type,category:"system",title:n.title,body:n.body,link:n.link,audible:false,createdAt:new Date(n.createdAt).toISOString()});
      const {processPendingGateAlert}=await import("./gate-alert-repository");await processPendingGateAlert(n);
    }catch { /* Delivery stays pending in the existing retry worker. */ }
  }
  if (input.action === "assume") await resolveStaffingAfterWatchCommit(input.stationId);
  return receipt;
}

/** Voluntary release ends watch custody/duty only. It never changes authentication or the paid workday. */
export async function releaseGateWatch(session: SessionPayload, input: {stationId:string; expectedShiftId:string; notes:string}) {
  return changeOverTransaction(async c => {
    const access=await stationAccess(c,session,input.stationId);
    if(session.realm==="demo"||session.publicDemo)return fail(403,"read_only","Demo access is read only");
    await lockStation(c,input.stationId);
    const shift=(await c.query("SELECT * FROM gate_shifts WHERE id=$1 AND station_id=$2 FOR UPDATE",[input.expectedShiftId,input.stationId])).rows[0];
    if(!shift || shift.operator_id!==session.userId)return fail(403,"owner_required","Only the current watch owner may hand off this watch");
    // The expected watch is the idempotent boundary: a retry cannot end a later watch.
    if(shift.ended_at)return {watchId:shift.id,endedAt:shift.ended_at,preparationId:shift.preparation_id};
    const facts=await gateTrafficSnapshot(c, session,access.station.site_id,input.stationId,shift.started_at);
    const signed=shift.preparation_id?(await c.query("SELECT notes,summary FROM gate_preparations WHERE id=$1",[shift.preparation_id])).rows[0]:null;
    const prep=(await c.query("INSERT INTO gate_preparations(shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [shift.id,session.userId,JSON.stringify(facts),signed?.summary?.signature ? signed.notes : input.notes,JSON.stringify({source:"structured_facts",facts:facts.facts,watchReleased:true,signature:signed?.summary?.signature})])).rows[0];
    const now=new Date();
    await c.query("UPDATE gate_shifts SET ended_at=$2,preparation_id=$3 WHERE id=$1",[shift.id,now,prep.id]);
    await c.query("UPDATE gate_duty_sessions SET ended_at=$3,ended_by_user_id=$2,end_reason='Watch handed off; paid shift remains active' WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL",[input.stationId,session.userId,now]);
    await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'watch_release',$4)",[input.stationId,session.userId,shift.id,"Watch released; handoff saved. Paid shift and signed-in session unchanged."]);
    return {watchId:shift.id,endedAt:now,preparationId:prep.id};
  });
}

async function releasedWatch(client: Queryable, stationId:string) {
  return (await client.query(`SELECT s.*,coalesce(u.display_name,u.username) AS operator_name FROM gate_shifts s JOIN users u ON u.id=s.operator_id
    JOIN gate_preparations p ON p.id=s.preparation_id WHERE s.station_id=$1 AND s.ended_at IS NOT NULL
    AND p.summary->>'watchReleased'='true' AND NOT EXISTS(SELECT 1 FROM gate_handovers h JOIN gate_preparations hp ON hp.id=h.preparation_id WHERE h.preparation_id=p.id OR hp.summary->>'originalPreparationId'=p.id::text)
    ORDER BY s.ended_at DESC LIMIT 1`,[stationId])).rows[0]??null;
}
/** Keep the shared site revision while hiding another vendor's task content.
 * Persisted handoff JSON is never rewritten by a viewer's projection. */
async function projectGateTaskItems(client: Queryable, value: any, vendorId?: number | null) {
  if (!value || !vendorId) return value;
  const ids = [...new Set<string>([...(value.openItems ?? []).map((item: ShiftItem) => item.id), ...(value.taskItems ?? []).map((item: ShiftItem) => item.id), ...(value.facts ?? []).filter((fact: ShiftFact) => fact.id.startsWith("item:")).map((fact: ShiftFact) => fact.id.slice(5))])].filter(id => /^[0-9a-f-]{36}$/i.test(id));
  if (!ids.length) return value;
  const foreign = new Set((await client.query("SELECT id FROM work_hub_tasks WHERE id=ANY($1::uuid[]) AND gate_hopper IS NOT NULL AND owner_org_id<>$2", [ids, vendorId])).rows.map(row => row.id));
  return { ...value, ...(value.taskItems ? { taskItems: value.taskItems.filter((item: ShiftItem) => !foreign.has(item.id)) } : {}), ...(value.openItems ? { openItems: value.openItems.filter((item: ShiftItem) => !foreign.has(item.id)) } : {}),
    ...(value.facts ? { facts: value.facts.filter((fact: ShiftFact) => !fact.id.startsWith("item:") || !foreign.has(fact.id.slice(5))) } : {}) };
}
async function projectGatePreparation(client: Queryable, preparation: any, vendorId?: number | null,stationIds?:string[],includeUnassigned=false) {
  if(preparation&&stationIds)preparation=scopeHistoricalGatePreparation(preparation,stationIds,includeUnassigned);
  if (!preparation || !vendorId) return preparation;
  return { ...preparation, snapshot: await projectGateTaskItems(client, preparation.snapshot, vendorId), summary: await projectGateTaskItems(client, preparation.summary, vendorId) };
}
async function currentItems(
  client: Queryable,
  stationId: string,
  vendorId?: number | null,
  linkedSiteIds?: number[],
  linkedStationIds?:string[],
): Promise<ShiftItem[]> {
  const rows = (
    await client.query(
      `SELECT DISTINCT ON (item_id) item_id AS id, text, kind,
    CASE WHEN kind='resolve' THEN 'resolved' ELSE 'open' END AS status FROM gate_shift_actions
    WHERE (station_id=$1::uuid OR station_id IN (SELECT id FROM gate_stations WHERE site_id=ANY($2::int[])) OR station_id=ANY($3::uuid[])) AND kind IN ('open','resolve','reopen') ORDER BY item_id, created_at DESC, id DESC`,
      [stationId, linkedSiteIds ?? [],linkedStationIds??[]],
    )
  ).rows;
  const items = rows.map((r) => ({ id: r.id, text: r.text, status: r.status }));
  return (await projectGateTaskItems(client, { openItems: items }, vendorId)).openItems as ShiftItem[];
}
export async function gateTrafficSnapshot(
  client: Queryable,
  session: SessionPayload,
  siteId: number,
  stationId: string,
  startedAt: Date | string,
  countsOnly = false,
  sourceAlreadyAuthorized = false,
): Promise<ShiftSnapshot> {
  const link = await gateTrafficScope(client, session, siteId, stationId, sourceAlreadyAuthorized);
  const sharedStart = link.groupId ? (await client.query(`SELECT min(w.started_at) AS started_at FROM gate_shifts w JOIN gate_stations g ON g.id=w.station_id WHERE g.site_id=ANY($1::int[]) AND w.ended_at IS NULL`,[link.siteIds])).rows[0]?.started_at : null;
  const windowStart = link.groupId ? sharedStart ?? new Date(Date.now()-86400000) : startedAt;
  // A shared parallel roster counts each retained visit once. Entry/exit evidence remains immutable.
  const result = await client.query(
    `SELECT 'visit:' || id AS id, 'visitor' AS kind,
    trim(first_name || ' ' || last_name) AS name, company,
    CASE WHEN vehicle_plate IS NULL THEN NULL ELSE coalesce(plate_state,'?') || ':' || vehicle_plate END AS plate,
    check_in_time AS "checkIn", check_out_time AS "checkOut", admission_status AS admission,
    expected_duration_minutes AS "expectedMinutes", reconciliation_state AS reconciliation,
    concat_ws(E'\\n', notes, check_out_notes, conflict_reason) AS notes,
    site_location_id AS "siteId", coalesce(gate_station_id::text,check_in_gps_evidence->>'gateStationId') AS "entryGateId", check_out_gps_evidence->>'gateStationId' AS "exitGateId"
    FROM site_visits WHERE site_location_id=ANY($1::int[])
    AND (coalesce(gate_station_id::text,check_in_gps_evidence->>'gateStationId')=ANY($3::text[]) OR check_out_gps_evidence->>'gateStationId'=ANY($3::text[]) OR EXISTS(SELECT 1 FROM jsonb_array_elements(gate_movements) m WHERE m->>'gateId'=ANY($3::text[])) OR ($4::boolean AND gate_station_id IS NULL AND check_in_gps_evidence->>'gateStationId' IS NULL AND gate_movements='[]'::jsonb))
    AND (check_out_time IS NULL OR check_out_time >= $2 OR check_in_time >= $2)
    UNION ALL
    SELECT 'checkin:' || c.id, 'employee', trim(p.first_name || ' ' || p.last_name), v.name, NULL,
    c.check_in_at, c.check_out_at, NULL, NULL, NULL, NULL,t.site_location_id,c.gate_station_id::text,NULL::text
    FROM ticket_check_ins c JOIN tickets t ON t.id=c.ticket_id
    JOIN vendor_people p ON p.id=c.employee_id AND p.vendor_id=t.vendor_id
    JOIN vendors v ON v.id=t.vendor_id WHERE t.site_location_id=ANY($1::int[])
    AND (c.gate_station_id::text=ANY($3::text[]) OR ($4::boolean AND c.gate_station_id IS NULL))
    AND (c.check_out_at IS NULL OR c.check_out_at >= $2 OR c.check_in_at >= $2)
    ORDER BY id LIMIT 25001`,
    [link.siteIds, windowStart, link.stationIds,link.includeUnassigned],
  );
  if (result.rows.length > 25000)
    return fail(
      413,
      "too_large",
      "Shift exceeds the safe snapshot limit; contact a supervisor",
    );
  const records: ShiftRecord[] = result.rows.map((r) => ({
    ...r,
    checkIn: new Date(r.checkIn).toISOString(),
    checkOut: r.checkOut ? new Date(r.checkOut).toISOString() : null,
  }));
  const assembled = assembleShiftSnapshot(
    records,
    // Revision describes the shared watch, before any viewer-specific redaction.
    countsOnly ? [] : await currentItems(client, stationId, undefined, undefined,link.stationIds),
    new Date(windowStart).toISOString(),
  );
  const linkedScope = {siteIds:link.siteIds,stationIds:link.stationIds,includeUnassigned:link.includeUnassigned, name:link.name, groupId:link.groupId??(link.stationIds.length>1?link.stationIds.slice().sort()[0]:null)};
  if (countsOnly) return { ...assembled, linkedScope };
  const linkedHandoffs = link.stationIds.length>1 ? (await client.query(`SELECT g.id AS "stationId",g.site_id AS "siteId",g.name AS "gateName",s.name AS "siteName",p.id,p.notes,p.created_at AS "createdAt",u.display_name AS "operatorName"
    FROM gate_stations g JOIN site_locations s ON s.id=g.site_id
    CROSS JOIN LATERAL(SELECT p.* FROM gate_preparations p JOIN gate_shifts w ON w.id=p.shift_id WHERE w.station_id=g.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1) p
    JOIN users u ON u.id=p.prepared_by WHERE g.id=ANY($1::uuid[]) AND g.id<>$2
    AND (g.active=true OR p.summary->>'receivingGateId'=($2::uuid)::text) ORDER BY s.name,g.name`, [link.stationIds,stationId])).rows : [];
  const visible = await projectGateTaskItems(client, assembled, session.vendorId);
  return {...visible, revision:link.stationIds.length>1 ? createHash("sha256").update(assembled.revision+JSON.stringify(linkedHandoffs)).digest("hex") : assembled.revision,
    coverage:link.stationIds.length>1?"Records shared across explicitly linked gates":"Records for this gate only",
    linkedScope, linkedHandoffs};
}
export type GateDiscoveryMode = "operational" | "history";
export async function listChangeOverSites(session: SessionPayload, mode: GateDiscoveryMode = "operational", includeStations = false) {
  if (!session.userId)
    return fail(403, "forbidden", "Assigned gate access required");
  const result = await pool.query(
    `WITH current_account AS MATERIALIZED (
       SELECT id,role,active_membership_id FROM users
       WHERE id=$1 AND session_version=$2 AND suspended_at IS NULL
     ), current_membership AS MATERIALIZED (
       SELECT membership.id,membership.role,membership.vendor_people_id
       FROM user_org_memberships membership
       JOIN current_account account ON account.id=membership.user_id
       WHERE ($6::int IS NULL OR membership.id=$6)
         AND (($3::text='partner' AND membership.org_type='partner' AND membership.partner_id=$4 AND membership.role IN ('admin','member'))
           OR ($3::text IN ('vendor','field_employee') AND membership.org_type='vendor' AND membership.vendor_id=$5))
     ), candidate_sites AS MATERIALIZED (
       SELECT site.id,site.name,site.latitude,site.longitude
       FROM site_locations site
       WHERE site.is_active IS DISTINCT FROM false AND site.hidden IS DISTINCT FROM true
         AND ($3::text='admin'
           OR ($3::text='partner' AND site.partner_id=$4)
           OR ($3::text IN ('vendor','field_employee') AND EXISTS (
             SELECT 1 FROM site_work_assignments assignment
             WHERE assignment.site_location_id=site.id AND assignment.vendor_id=$5 AND assignment.is_gate_contractor=true
           )))
       ORDER BY site.name
       LIMIT 2000
     ), visible_sites AS (
       SELECT site.id,site.name,site.latitude,site.longitude,
         CASE
           WHEN $3::text IN ('admin','partner') THEN true
           WHEN $3::text='vendor' AND $7::text='admin'
             AND EXISTS (SELECT 1 FROM current_membership membership WHERE membership.role='admin') THEN true
           WHEN $8::boolean THEN EXISTS (
             SELECT 1 FROM managed_subcontractor_worker_sponsorships sponsorship
             JOIN managed_subcontractor_role_grants role_grant ON role_grant.sponsorship_id=sponsorship.id
             WHERE sponsorship.worker_user_id=$1 AND sponsorship.sponsor_vendor_id=$5 AND sponsorship.status='active'
               AND role_grant.site_id=site.id AND role_grant.status='active' AND role_grant.role='gate_supervisor'
           )
           WHEN EXISTS (
             SELECT 1 FROM vendor_person_operational_roles role
             JOIN vendor_person_site_access access ON access.vendor_people_id=role.vendor_people_id
             WHERE role.vendor_people_id IN (SELECT membership.vendor_people_id FROM current_membership membership WHERE membership.vendor_people_id IS NOT NULL)
               AND role.is_active=true AND role.role IN ('gatekeeper','gate_supervisor')
               AND access.site_location_id=site.id AND access.is_active=true
           ) THEN EXISTS (
             SELECT 1 FROM vendor_person_operational_roles role
             JOIN vendor_person_site_access access ON access.vendor_people_id=role.vendor_people_id
             WHERE role.vendor_people_id IN (SELECT membership.vendor_people_id FROM current_membership membership WHERE membership.vendor_people_id IS NOT NULL)
               AND role.is_active=true AND role.role='gate_supervisor'
               AND access.site_location_id=site.id AND access.is_active=true
           )
           ELSE EXISTS (
             SELECT 1 FROM vendor_people person
             WHERE person.user_id=$1 AND person.vendor_id=$5 AND person.deleted_at IS NULL
               AND person.is_active=true AND person.vendor_role='gate_supervisor' AND NOT EXISTS(SELECT 1 FROM vendor_person_operational_roles configured_role WHERE configured_role.vendor_people_id=person.id) AND NOT EXISTS(SELECT 1 FROM vendor_person_site_access configured_access WHERE configured_access.vendor_people_id=person.id)
           )
         END AS supervisor
       FROM candidate_sites site
       CROSS JOIN current_account account
       WHERE ($3::text='admin' AND account.role='admin')
         OR ($3::text='partner' AND EXISTS (SELECT 1 FROM current_membership))
         OR ($3::text='vendor' AND $7::text='admin' AND EXISTS (SELECT 1 FROM current_membership membership WHERE membership.role='admin'))
         OR ($3::text IN ('vendor','field_employee') AND NOT $8::boolean AND EXISTS (
           SELECT 1 FROM current_membership membership
           JOIN vendor_people person ON person.id=membership.vendor_people_id AND person.user_id=$1 AND person.vendor_id=$5
             AND person.is_active=true AND person.deleted_at IS NULL
           JOIN gate_duty_sessions duty ON duty.user_id=$1 AND duty.ended_at IS NULL
             AND duty.post_coverage->>'vendorId'=$5::text
             AND duty.post_coverage->>'temporaryOfficeCoverage'='true'
             AND duty.post_coverage->>'assigneeAcknowledged' IS DISTINCT FROM 'false'
           JOIN gate_stations station ON station.id=duty.station_id AND station.site_id=site.id
           JOIN gate_shifts watch ON watch.station_id=station.id AND watch.operator_id=$1 AND watch.ended_at IS NULL
           WHERE membership.id=account.active_membership_id
             AND (person.vendor_role IN ('office','both') OR EXISTS(SELECT 1 FROM vendor_person_operational_roles office_role
               WHERE office_role.vendor_people_id=person.id AND office_role.is_active=true AND office_role.role='office'))
         ))
         OR ($3::text IN ('vendor','field_employee') AND EXISTS (SELECT 1 FROM current_membership) AND (
           ($8::boolean AND EXISTS (
             SELECT 1 FROM managed_subcontractor_worker_sponsorships sponsorship
             JOIN managed_subcontractor_role_grants role_grant ON role_grant.sponsorship_id=sponsorship.id
             WHERE sponsorship.worker_user_id=$1 AND sponsorship.sponsor_vendor_id=$5 AND sponsorship.status='active'
               AND role_grant.site_id=site.id AND role_grant.status='active' AND role_grant.role IN ('gatekeeper','gate_supervisor')
           )) OR (NOT $8::boolean AND (
             EXISTS (
               SELECT 1 FROM vendor_person_operational_roles role
               JOIN vendor_person_site_access access ON access.vendor_people_id=role.vendor_people_id
               WHERE role.vendor_people_id IN (SELECT membership.vendor_people_id FROM current_membership membership WHERE membership.vendor_people_id IS NOT NULL)
                 AND role.is_active=true AND role.role IN ('gatekeeper','gate_supervisor')
                 AND access.site_location_id=site.id AND access.is_active=true
             ) OR EXISTS (
               SELECT 1 FROM vendor_people person
               WHERE person.user_id=$1 AND person.vendor_id=$5 AND person.deleted_at IS NULL
                 AND person.is_active=true AND person.vendor_role IN ('gatekeeper','gate_supervisor') AND NOT EXISTS(SELECT 1 FROM vendor_person_operational_roles configured_role WHERE configured_role.vendor_people_id=person.id) AND NOT EXISTS(SELECT 1 FROM vendor_person_site_access configured_access WHERE configured_access.vendor_people_id=person.id)
             )
           ))
         ))
     )
     SELECT account.id AS session_user_id,site.id,site.name,site.latitude,site.longitude,site.supervisor,(SELECT p.name FROM partners p JOIN site_locations sl ON sl.partner_id=p.id WHERE sl.id=site.id) AS "partnerName",
       ${includeStations ? `(SELECT coalesce(jsonb_agg(jsonb_build_object('id', station.id, 'name', station.name, 'active', station.active, 'version', station.version, 'topology', station.topology) ORDER BY station.created_at,station.id),'[]'::jsonb)
         FROM gate_stations station WHERE station.site_id=site.id
         AND (${mode === "history" ? "true OR " : ""}station.active=true
           OR EXISTS(SELECT 1 FROM gate_shifts watch WHERE watch.station_id=station.id AND watch.operator_id=$1 AND watch.ended_at IS NULL)
           OR EXISTS(SELECT 1 FROM gate_duty_sessions duty WHERE duty.station_id=station.id AND duty.user_id=$1 AND duty.ended_at IS NULL)
           OR EXISTS(SELECT 1 FROM gate_work_sessions work JOIN work_hub_shifts shift ON shift.id=work.work_hub_shift_id WHERE shift.gate_station_id=station.id AND work.user_id=$1 AND work.ended_at IS NULL))
         AND (site.supervisor OR $8::boolean
           OR EXISTS(SELECT 1 FROM current_membership membership JOIN vendor_person_operational_roles role ON role.vendor_people_id=membership.vendor_people_id JOIN vendor_person_site_access access ON access.vendor_people_id=role.vendor_people_id WHERE role.is_active=true AND role.role IN ('gatekeeper','gate_supervisor') AND access.site_location_id=site.id AND access.is_active=true)
           OR EXISTS(SELECT 1 FROM vendor_people person WHERE person.user_id=$1 AND person.vendor_id=$5 AND person.deleted_at IS NULL AND person.is_active=true AND person.vendor_role IN ('gatekeeper','gate_supervisor') AND NOT EXISTS(SELECT 1 FROM vendor_person_operational_roles configured_role WHERE configured_role.vendor_people_id=person.id) AND NOT EXISTS(SELECT 1 FROM vendor_person_site_access configured_access WHERE configured_access.vendor_people_id=person.id))
           OR EXISTS(SELECT 1 FROM gate_duty_sessions duty JOIN gate_shifts watch ON watch.station_id=duty.station_id AND watch.operator_id=$1 AND watch.ended_at IS NULL WHERE duty.station_id=station.id AND duty.user_id=$1 AND duty.ended_at IS NULL AND duty.post_coverage->>'vendorId'=$5::text AND duty.post_coverage->>'temporaryOfficeCoverage'='true' AND duty.post_coverage->>'assigneeAcknowledged' IS DISTINCT FROM 'false'))
       )` : "NULL"} AS "lookupStations"
     FROM current_account account
     LEFT JOIN visible_sites site ON true
     ORDER BY site.name NULLS LAST`,
    [
      session.userId,
      session.sv ?? null,
      session.role ?? null,
      session.partnerId ?? null,
      session.vendorId ?? null,
      session.activeMembershipId ?? null,
      session.membershipRole ?? null,
      Boolean(session.managedSubcontractor),
    ],
  );
  if (!result.rowCount)
    return fail(401, "session_changed", "Sign in again to continue");
  return result.rows.flatMap(({ session_user_id: _sessionUserId, lookupStations, ...site }) =>
    site.id == null ? [] : [{ ...site, ...(includeStations ? { lookupStations } : {}) }],
  );
}
export async function listChangeOverStations(
  session: SessionPayload,
  siteId: number,
  mode: GateDiscoveryMode = "operational",
  includeInactive = false,
) {
  const access=await requireChangeOverAccess(pool, session, siteId);
  // History navigation uses the same current site authorization as notes/reports,
  // without requiring an active gate or a future scheduled shift.
  if (mode === "history") return (await pool.query(
      "SELECT id,name,site_id,latitude,longitude,active,version,topology FROM gate_stations WHERE site_id=$1 AND ($2::uuid[] IS NULL OR id=ANY($2::uuid[])) ORDER BY created_at,id",
      [siteId,access.temporaryStationIds??null],
  )).rows;
  // The operator's own boundary: a testing allowance widens it for that one user and never changes the saved gate.
  return (
    await pool.query(
      `SELECT * FROM (SELECT station.id, station.name, station.site_id, station.latitude, station.longitude, station.geofence_radius_m AS "geofenceRadiusM", station.active, station.version, station.topology, station.created_at,
         (station.active=true
           OR EXISTS (SELECT 1 FROM gate_shifts finishing WHERE finishing.station_id=station.id AND finishing.operator_id=$2 AND finishing.ended_at IS NULL)
           OR EXISTS (SELECT 1 FROM gate_duty_sessions finishing WHERE finishing.station_id=station.id AND finishing.user_id=$2 AND finishing.ended_at IS NULL)
           OR EXISTS (SELECT 1 FROM gate_work_sessions finishing JOIN work_hub_shifts finishing_shift ON finishing_shift.id=finishing.work_hub_shift_id WHERE finishing_shift.gate_station_id=station.id AND finishing.user_id=$2 AND finishing.ended_at IS NULL))
         AS operational
       FROM gate_stations station
       WHERE station.site_id=$1 AND ($3::uuid[] IS NULL OR station.id=ANY($3::uuid[]))) station
       WHERE $4::boolean OR station.operational
       ORDER BY station.created_at, station.id`,
      [
        siteId,
        session.userId ?? null,
        access.temporaryStationIds??null,
        includeInactive,
      ],
    )
  ).rows.map(({ operational, created_at: _createdAt, ...row }) => ({ ...row, ...(includeInactive ? { operational } : {}), geofenceRadiusM: gateRadiusFor(session.userId, siteId, row.geofenceRadiusM).radiusMeters }));
}
/** Gate creation is an office capability; it does not grant watch recovery. */
export async function requireGateStationManagementAccess(client: Queryable, session: SessionPayload, siteId: number, verifiedSiteAccess?: ChangeOverAccess) {
  try {
    const access = verifiedSiteAccess ?? await requireChangeOverAccess(client, session, siteId);
    if (access.supervisor) {
      // Partner site visibility alone is not gate-administration authority.
      if (session.role !== "partner") return;
      const administrator = await client.query(
        "SELECT id FROM user_org_memberships WHERE user_id=$1 AND partner_id=$2 AND org_type='partner' AND role='admin' AND ($3::int IS NULL OR id=$3)",
        [session.userId, session.partnerId, session.activeMembershipId ?? null],
      );
      if (administrator.rowCount) return;
    }
  } catch (error) {
    if (!(error instanceof ChangeOverError) || error.status !== 403) throw error;
  }
  if(await canMobilizeSiteCom(client,session,siteId))return;
  if (!session.managedSubcontractor && session.vendorId && ["vendor", "field_employee"].includes(session.role ?? "")) {
    const office = await client.query(
      `SELECT 1 FROM users u
       JOIN user_org_memberships m ON m.user_id=u.id AND m.org_type='vendor' AND m.vendor_id=$2
       JOIN vendor_people p ON p.id=m.vendor_people_id AND p.user_id=u.id AND p.vendor_id=m.vendor_id
       JOIN site_work_assignments a ON a.vendor_id=m.vendor_id AND a.site_location_id=$3 AND a.is_gate_contractor=true
       JOIN site_locations s ON s.id=a.site_location_id
       WHERE u.id=$1 AND u.session_version=$4 AND u.suspended_at IS NULL
         AND ($5::int IS NULL OR m.id=$5)
         AND p.deleted_at IS NULL AND p.is_active=true AND (p.vendor_role IN ('office','both') OR EXISTS(
           SELECT 1 FROM vendor_person_operational_roles office_role WHERE office_role.vendor_people_id=p.id AND office_role.is_active=true AND office_role.role='office'))
         AND s.is_active IS DISTINCT FROM false AND s.hidden IS DISTINCT FROM true LIMIT 1`,
      [session.userId, session.vendorId, siteId, session.sv, session.activeMembershipId ?? null],
    );
    if (office.rowCount) return;
  }
  return fail(403, "supervisor_required", "Supervisor, office or admin access required");
}

export async function listGateStationManagementSites(session: SessionPayload) {
  const candidates = (await pool.query(
    `SELECT s.id,s.name,(SELECT p.name FROM partners p WHERE p.id=s.partner_id) AS "partnerName",s.partner_id AS "partnerId",s.gate_link_id AS "gateLinkId",s.gate_link_name AS "gateLinkName" FROM site_locations s
     WHERE s.is_active IS DISTINCT FROM false AND s.hidden IS DISTINCT FROM true
       AND ($1='admin' OR ($1='partner' AND s.partner_id=$2)
         OR EXISTS (SELECT 1 FROM site_work_assignments a WHERE a.site_location_id=s.id AND a.vendor_id=$3 AND a.is_gate_contractor=true)
         OR EXISTS (SELECT 1 FROM partner_vendor_relationships r JOIN user_org_memberships m ON m.vendor_id=r.vendor_id AND m.org_type='vendor' AND m.role='admin' WHERE r.partner_id=s.partner_id AND r.vendor_id=$3 AND r.status NOT IN ('revoked','restricted') AND m.user_id=$4 AND ($5::int IS NULL OR m.id=$5)))
     ORDER BY s.name LIMIT 2000`,
    [session.role, session.partnerId ?? null, session.vendorId ?? null,session.userId,session.activeMembershipId??null],
  )).rows;
  const sites: { id: number; name: string; partnerId?: number; gateLinkId?: string | null; gateLinkName?: string | null }[] = [];
  // Retain the same per-site authorization, but do not serialize remote DB
  // round trips across the entire site's list. Bound concurrency for the pool.
  for (let offset = 0; offset < candidates.length; offset += 4) {
    const authorized = await Promise.all(candidates.slice(offset, offset + 4).map(async site => {
      try {
        await requireGateStationManagementAccess(pool, session, site.id);
        return site;
      } catch (error) {
        if (!(error instanceof ChangeOverError) || error.status !== 403) throw error;
        return null;
      }
    }));
    sites.push(...authorized.filter((site): site is NonNullable<typeof site> => site !== null));
  }
  return sites;
}

export async function addChangeOverStation(
  session: SessionPayload,
  siteId: number,
  name: string,
  location?: { latitude: number; longitude: number },
  link?: { targetSiteId?: number; name?: string },
  topology?: GateTopology,
) {
  if (location && (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90 || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180))
    return fail(400, "invalid_gate_location", "Enter valid gate coordinates");
  return changeOverTransaction(async (c) => {
    await requireGateStationManagementAccess(c, session, siteId);
    await c.query('SELECT pg_advisory_xact_lock($1)',[siteId]);
    const physicalLink=topology?validateGateTopology((await c.query('SELECT id,topology FROM gate_stations WHERE site_id=$1',[siteId])).rows,randomUUID(),topology):null;
    if (link) await linkGateSite(c, session, siteId, link.targetSiteId, link.name);
    if (location) {
      const result = await c.query(
        physicalLink?"INSERT INTO gate_stations(site_id,name,latitude,longitude,topology) VALUES($1,$2,$3,$4,$5) ON CONFLICT(site_id,name) DO NOTHING RETURNING *":"INSERT INTO gate_stations(site_id,name,latitude,longitude) VALUES($1,$2,$3,$4) ON CONFLICT(site_id,name) DO NOTHING RETURNING *",
        physicalLink?[siteId,name,location.latitude,location.longitude,JSON.stringify(physicalLink)]:[siteId,name,location.latitude,location.longitude],
      );
      if (!result.rows[0]) return fail(409, "gate_already_exists", "A gate with that name already exists at this site. Its location was not changed.");
      const ticket=session.vendorId?await ensureSiteComStartupTicket(c,session,result.rows[0].id,siteId):null;
      return {...result.rows[0],...(ticket?{ticketId:ticket.ticketId}:{})};
    }
    const station=(
      await c.query(
        "INSERT INTO gate_stations(site_id,name) VALUES($1,$2) ON CONFLICT(site_id,name) DO UPDATE SET name=excluded.name RETURNING *",
        [siteId, name],
      )
    ).rows[0];
    const ticket=session.vendorId?await ensureSiteComStartupTicket(c,session,station.id,siteId):null;
    return {...station,...(ticket?{ticketId:ticket.ticketId}:{})};
  });
}
export async function listGateStationManagementStations(session: SessionPayload, siteId: number) {
  await requireGateStationManagementAccess(pool, session, siteId);
  return (await pool.query(
    'SELECT id,site_id AS "siteId",name,latitude,longitude,version,active,topology FROM gate_stations WHERE site_id=$1 AND active IS DISTINCT FROM false ORDER BY name,id', [siteId],
  )).rows;
}

export async function moveGateStation(session: SessionPayload, input: {
  stationId: string; siteId: number; name: string; location: { latitude: number; longitude: number }; expectedVersion: number; operationId: string;
}) {
  return changeGateStation(session, { ...input, action: "save" });
}
export async function renameGateStation(session: SessionPayload, input: {
  stationId: string; siteId: number; name: string; expectedVersion: number; operationId: string;
}) {
  return changeGateStation(session, { ...input, action: "rename" });
}
export async function retireGateStation(session: SessionPayload, input: {
  stationId: string; siteId: number; expectedVersion: number; operationId: string;
}) {
  return changeGateStation(session, { ...input, action: "remove" });
}
type GateStationChange = { stationId: string; siteId: number; expectedVersion: number; operationId: string } &
  ({ action: "save"; name: string; location: { latitude: number; longitude: number } } | { action: "rename"; name: string } | { action: "remove" });
async function changeGateStation(session: SessionPayload, input: GateStationChange) {
  if (input.action === "save" && (!Number.isFinite(input.location.latitude) || Math.abs(input.location.latitude) > 90 || !Number.isFinite(input.location.longitude) || Math.abs(input.location.longitude) > 180))
    return fail(400, "invalid_gate_location", "Enter valid gate coordinates");
  const action = input.action === "remove" ? "gate.location.deactivated" : "gate.location.updated";
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return changeOverTransaction(async c => {
    await requireGateStationManagementAccess(c, session, input.siteId);
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`gate-location:${session.userId}:${input.operationId}`]);
    const before = (await c.query(
      `SELECT g.id,g.site_id AS "siteId",g.name,g.latitude,g.longitude,g.version,g.active,s.partner_id AS "partnerId"
       FROM gate_stations g JOIN site_locations s ON s.id=g.site_id WHERE g.id=$1 AND g.site_id=$2 FOR UPDATE OF g`,
      [input.stationId, input.siteId],
    )).rows[0];
    if (!before) return fail(404, "gate_not_found", "Gate not found at the selected site");
    const ownerType = session.vendorId ? "vendor" : "partner", ownerId = session.vendorId ?? before.partnerId;
    const prior = (await c.query(
      `SELECT metadata FROM work_hub_audit_log WHERE actor_user_id=$1 AND operation_id=$2 AND subject_type='gate_location'
       AND subject_id=$3 AND action=$6 AND owner_org_type=$4 AND owner_org_id=$5`,
      [session.userId, input.operationId, input.stationId, ownerType, ownerId, action],
    )).rows[0];
    if (prior) {
      if (prior.metadata.fingerprint !== fingerprint) return fail(409, "operation_conflict", "This save belongs to different gate changes");
      return prior.metadata.result;
    }
    if (before.version !== input.expectedVersion) return fail(409, "gate_version_conflict", "This gate changed since you opened it. Select it again after refreshing to load its latest details.");
    if (input.action === "remove") {
      if (before.active === false) return fail(409, "gate_inactive", "This gate has already been removed from active use");
      const activeWatch = await c.query(
        "SELECT 1 FROM gate_shifts WHERE station_id=$1 AND ended_at IS NULL UNION ALL SELECT 1 FROM gate_duty_sessions WHERE station_id=$1 AND ended_at IS NULL LIMIT 1", [input.stationId],
      );
      if (activeWatch.rowCount) return fail(409, "gate_in_use", "End the active watch before removing this gate. No gate history was changed.");
    }
    let result;
    try {
      result = input.action === "remove" ? (await c.query(
        `UPDATE gate_stations SET active=false,version=version+1 WHERE id=$1 AND site_id=$2 AND version=$3
         RETURNING id,site_id AS "siteId",name,latitude,longitude,version,active`,
        [input.stationId, input.siteId, input.expectedVersion],
      )).rows[0] : input.action === "rename" ? (await c.query(
        `UPDATE gate_stations SET name=$3,version=version+1 WHERE id=$1 AND site_id=$2 AND version=$4
         RETURNING id,site_id AS "siteId",name,latitude,longitude,version,active`,
        [input.stationId, input.siteId, input.name, input.expectedVersion],
      )).rows[0] : (await c.query(
        `UPDATE gate_stations SET name=$3,latitude=$4,longitude=$5,version=version+1 WHERE id=$1 AND site_id=$2 AND version=$6
         RETURNING id,site_id AS "siteId",name,latitude,longitude,version,active`,
        [input.stationId, input.siteId, input.name, input.location.latitude, input.location.longitude, input.expectedVersion],
      )).rows[0];
    } catch (error) {
      if ((error as { code?: string })?.code === "23505") return fail(409, "gate_name_conflict", "Another gate at this site already has that name");
      throw error;
    }
    if (!result) return fail(409, "gate_version_conflict", "This gate changed while you were editing. Refresh its details and try again.");
    await c.query(
      `INSERT INTO work_hub_audit_log(actor_user_id,owner_org_type,owner_org_id,action,subject_type,subject_id,prior_version,new_version,source,operation_id,metadata)
       VALUES($1,$2,$3,$9,'gate_location',$4,$5,$6,'web',$7,$8::jsonb)`,
      [session.userId, ownerType, ownerId, input.stationId, before.version, result.version, input.operationId, JSON.stringify({ fingerprint, before, result }), action],
    );
    return result;
  });
}
/** Fresh, gate-attributed activity using the dashboard's snapshot definitions and window. */
export async function readGateMapActivity(session: SessionPayload, stationId: string) {
  return changeOverTransaction(async c => {
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const access = await stationAccess(c, session, stationId);
    const shift = await activeShift(c, stationId);
    const released = !shift ? await releasedWatch(c, stationId) : null;
    const startedAt = shift?.started_at ?? released?.started_at ?? new Date(Date.now() - 86400000);
    const current = await gateTrafficSnapshot(c, session, access.station.site_id, stationId, startedAt, true);
    return {
      stationId: access.station.id, gateName: access.station.name,
      siteId: access.site.id, siteName: access.site.name,
      scope: current.linkedScope?.groupId ? "linked_gates" as const : "gate_attributed" as const, generatedAt: current.generatedAt,
      startedAt: current.startedAt,
      window: shift ? "current_shift" as const : released ? "released_watch" as const : "24h" as const,
      metrics: { checkIns: current.metrics.checkIns, checkOuts: current.metrics.checkOuts,
        pendingAdmission: current.metrics.pendingAdmission, itemsToReview: current.exceptions.length },
    };
  }, { repeatableRead: true });
}

export async function getChangeOverState(
  session: SessionPayload,
  stationId: string,
  options:{forSelfAssume?:boolean}={},
) {
  const started = performance.now();
  const stages: Record<string, number> = {};
  const measure = async <T>(name: string, read: () => Promise<T>) => {
    const start = performance.now();
    try { return await read(); } finally { stages[name] = Math.round(performance.now() - start); }
  };
  try { return await changeOverTransaction(async (c) => {
    stages.transactionSetup = Math.round(performance.now() - started);
    const access = await measure("access", () => options.forSelfAssume?stationForOfficeSelfAssume(c,session,stationId):stationAccess(c, session, stationId));
    const bundle = await measure("dashboardBundle", () => changeOverDashboardBundle(c, stationId));
    const shift = bundle.shift;
    const released = bundle.releasedWatch;
    const preparation = bundle.preparation;
    // Site activity and occupancy remain visible before anybody assumes a watch.
    const trafficClient: Queryable = process.env.VNDRLY_GATE_READ_TIMINGS === "1" ? {
      query: ((sql: string, ...args: unknown[]) => {
        const relation = /\bFROM\s+([a-z_]+)/i.exec(sql)?.[1] ?? "query";
        return measure(`traffic.${relation}.${Object.keys(stages).length}`, () => (c.query as any)(sql, ...args));
      }) as Queryable["query"],
    } : c;
    const current = await measure("traffic", () => gateTrafficSnapshot(trafficClient, session, access.station.site_id, stationId,
      shift?.started_at ?? released?.started_at ?? new Date(Date.now() - 24 * 60 * 60_000), false, true));
    return {
      station: access.station,
      site: access.site,
      supervisor: access.supervisor,
      shift,
      releasedWatch: released,
      coverageUnconfirmed: bundle.coverageUnconfirmed,
      preparation: await measure("preparationProjection", () => projectGatePreparation(c, preparation, session.vendorId,current.linkedScope?.stationIds,current.linkedScope?.includeUnassigned)),
      snapshot: current,
      // Elapsed time alone does not invalidate saved notes. The incoming
      // operation still checks the exact current facts revision transactionally.
      stale: Boolean(preparation && !released && preparation.snapshot.revision !== current?.revision),
      items: current.taskItems,
      roster: bundle.roster,
    };
  }, { repeatableRead: true }); } finally {
    if (process.env.VNDRLY_GATE_READ_TIMINGS === "1") console.info("[gate-read-timing]", JSON.stringify({ totalMs: Math.round(performance.now() - started), ...stages }));
  }
}
export async function startGateShift(
  session: SessionPayload,
  stationId: string,
) {
  return changeOverTransaction(async (c) => {
    await lockStation(c, stationId);
    const access = await stationAccess(c, session, stationId);
    const shift = await activeShift(c, stationId);
    if (shift) {
      if (shift.operator_id === session.userId) {await recordGateWorkday(c,session,"start_shift",shift.id,new Date());return shift;}
      return fail(
        409,
        "occupied",
        "This gate has an active shift; use Change Over to accept it",
      );
    }
    if (access.station.active === false)
      return fail(409, "station_inactive", "This gate is inactive");
    if (session.userId && (session.vendorId || session.partnerId)) await assertRequiredWorkClear(c, session.userId, session.partnerId ? {type:"partner",id:session.partnerId} : {type:"vendor",id:session.vendorId!});
    const started = (
      await c.query(
        "INSERT INTO gate_shifts(station_id,operator_id) VALUES($1,$2) RETURNING *",
        [stationId, session.userId],
      )
    ).rows[0];
    await recordGateWorkday(c,session,"start_shift",started.id,new Date(started.started_at));
    return started;
  });
}
export async function prepareGateHandoff(
  session: SessionPayload,
  stationId: string,
  notes: string,
  summarize: (
    facts: ShiftFact[],
  ) => Promise<{ source: string; facts: ShiftFact[] }>,
) {
  const state = await getChangeOverState(session, stationId);
  if (
    !state.shift ||
    (state.shift.operator_id !== session.userId && !state.supervisor &&
      !(await activeDutyMember(pool, stationId, session.userId)))
  )
    return fail(
      403,
      "owner_required",
      "Only the current gatekeeper can prepare this shift",
    );
  // Never hold database locks while waiting for an external AI provider.
  const summary = await summarize(state.snapshot!.facts);
  return changeOverTransaction(async (c) => {
    const access=await stationAccess(c, session, stationId);
    await lockStation(c, stationId);
    const shift = await activeShift(c, stationId);
    if (
      !shift ||
      shift.id !== state.shift.id ||
      (shift.operator_id !== session.userId && !access.supervisor &&
        !(await activeDutyMember(c, stationId, session.userId)))
    )
      return fail(409, "shift_changed", "Shift changed; refresh Change Over");
    const preparation = (
      await c.query(
        "INSERT INTO gate_preparations(shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [
          shift.id,
          session.userId,
          JSON.stringify(state.snapshot),
          notes,
          JSON.stringify(summary),
        ],
      )
    ).rows[0];
    await c.query("UPDATE gate_shifts SET preparation_id=$1 WHERE id=$2", [
      preparation.id,
      shift.id,
    ]);
    if(shift.operator_id!==session.userId&&access.supervisor)await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'edit_handoff','Handoff amended by supervisor; watch responsibility, paid shifts, and sign-ins unchanged.')",[stationId,session.userId,preparation.id]);
    return preparation;
  });
}
export async function listGateWatchNotes(session:SessionPayload,input:{stationId:string;watchId?:string}) {
  const client=await pool.connect();
  try {
    await stationAccess(client,session,input.stationId);
    const watches=input.watchId
      ? (await client.query("SELECT id FROM gate_shifts WHERE id=$1 AND station_id=$2",[input.watchId,input.stationId])).rows
      : (await client.query("SELECT id FROM gate_shifts WHERE station_id=$1 ORDER BY started_at DESC,id DESC LIMIT 2",[input.stationId])).rows;
    if(input.watchId&&!watches.length)return fail(404,"watch_not_found","Watch not found at this gate.");
    const result=await client.query(`SELECT a.id,COALESCE(r.text,a.text) AS text,COALESCE(r.id,a.id) AS version,a.created_at,u.display_name AS author_name,p.summary->'addedNote'->'photoPaths' AS photo_paths
      FROM gate_shift_actions a JOIN users u ON u.id=a.actor_id
      LEFT JOIN gate_preparations p ON p.id=a.id AND p.shift_id=a.item_id
      LEFT JOIN LATERAL (SELECT id,kind,text FROM gate_shift_actions WHERE station_id=a.station_id AND item_id=a.id AND kind IN ('shift_note_edit','shift_note_delete') ORDER BY created_at DESC,id DESC LIMIT 1) r ON true
      WHERE a.station_id=$1 AND a.item_id=ANY($2::uuid[]) AND a.kind='shift_note' AND COALESCE(r.kind,'')<>'shift_note_delete'
      ORDER BY a.created_at DESC,a.id DESC`,[input.stationId,watches.map(watch=>watch.id)]);
    return {notes:result.rows.map(row=>({id:row.id,version:row.version,text:row.text,createdAt:row.created_at,authorName:row.author_name??"Gatekeeper",photoPaths:Array.isArray(row.photo_paths)?row.photo_paths:[]}))};
  } finally {client.release();}
}

export async function canReadGateShiftNotePhoto(session:SessionPayload|null,objectPath:string):Promise<boolean> {
  if(!session?.userId)return false;
  const client=await pool.connect();
  try {
    const result=await client.query(`SELECT s.station_id FROM gate_preparations p JOIN gate_shifts s ON s.id=p.shift_id
      JOIN gate_shift_actions a ON a.id=p.id AND a.kind='shift_note'
      WHERE p.summary->'addedNote'->'photoPaths' @> jsonb_build_array($1::text) LIMIT 1`,[objectPath]);
    if(!result.rows[0])return false;
    await stationAccess(client,session,result.rows[0].station_id);
    return true;
  } catch {return false;} finally {client.release();}
}

export async function appendGateShiftNote(session:SessionPayload,input:{stationId:string;expectedWatchId:string;operationId:string;text:string;photoPaths?:string[]}) {
  const text=input.text.trim();
  if(!text||text.length>2000)return fail(400,"invalid_note","Enter a note of up to 2,000 characters.");
  const photoPaths=input.photoPaths??[];
  if(photoPaths.length>4||new Set(photoPaths).size!==photoPaths.length)return fail(400,"invalid_note_photos","Attach up to four different photos.");
  const storage=new ObjectStorageService();
  for(const path of photoPaths){
    if(!/^\/objects\/uploads\/[0-9a-f-]{36}$/i.test(path))return fail(400,"invalid_note_photo","Invalid photo path.");
    const photo=await storage.getStoredObject(path).catch(()=>null);
    if(!photo||photo.acl?.owner!==String(session.userId)||photo.acl.visibility!=="private"||photo.acl.purpose!=="gate-evidence"||!photo.contentType.startsWith("image/")||photo.size>8*1024*1024)return fail(400,"invalid_note_photo","Upload a private Gate photo before attaching it.");
  }
  return changeOverTransaction(async c=>{
    const access=await stationAccess(c,session,input.stationId);await lockStation(c,input.stationId);
    const prior=(await c.query("SELECT a.*,p.notes,p.summary FROM gate_shift_actions a JOIN gate_preparations p ON p.id=a.id WHERE a.id=$1",[input.operationId])).rows[0];
    if(prior){if(prior.station_id!==input.stationId||prior.actor_id!==session.userId||prior.item_id!==input.expectedWatchId||prior.kind!=="shift_note"||prior.text!==text||JSON.stringify(prior.summary?.addedNote?.photoPaths??[])!==JSON.stringify(photoPaths))return fail(409,"operation_conflict","This note request belongs to another note.");return {id:prior.id,notes:prior.notes};}
    const shift=await activeShift(c,input.stationId);
    if(!shift||shift.id!==input.expectedWatchId)return fail(409,"shift_changed","The watch changed. Refresh before adding a note.");
    if(shift.operator_id!==session.userId&&!access.supervisor&&!(await activeDutyMember(c,input.stationId,session.userId)))return fail(403,"owner_required","Current gatekeeper or supervisor required to add shift notes.");
    const previous=shift.preparation_id?(await c.query("SELECT notes FROM gate_preparations WHERE id=$1 AND shift_id=$2",[shift.preparation_id,shift.id])).rows[0]?.notes??"":"";
    const now=new Date(),entry=`${now.toISOString()} · ${access.user.display_name??"Gatekeeper"}\n${text}`,notes=[previous,entry].filter(Boolean).join("\n\n");
    if(notes.length>8000)return fail(400,"notes_full","These shift notes have reached the 8,000-character limit.");
    const live=await gateTrafficSnapshot(c, session,access.station.site_id,input.stationId,shift.started_at);
    await c.query("INSERT INTO gate_preparations(id,shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5,$6)",[input.operationId,shift.id,session.userId,JSON.stringify(live),notes,JSON.stringify({source:"structured_facts",facts:live.facts,addedNote:{id:input.operationId,text,authorId:session.userId,createdAt:now.toISOString(),photoPaths}})]);
    await c.query("UPDATE gate_shifts SET preparation_id=$2 WHERE id=$1",[shift.id,input.operationId]);
    await c.query("INSERT INTO gate_shift_actions(id,station_id,actor_id,item_id,kind,text,created_at) VALUES($1,$2,$3,$4,'shift_note',$5,$6)",[input.operationId,input.stationId,session.userId,shift.id,text,now]);
    return {id:input.operationId,notes};
  });
}
export async function signGateHandoff(session:SessionPayload,input:{stationId:string;expectedWatchId:string;expectedPreparationId:string|null;operationId:string;notes:string}) {
  return changeOverTransaction(async c=>{
    const access=await stationAccess(c,session,input.stationId);await lockStation(c,input.stationId);
    const prior=(await c.query("SELECT p.*,s.station_id FROM gate_preparations p JOIN gate_shifts s ON s.id=p.shift_id WHERE p.id=$1",[input.operationId])).rows[0];
    if(prior){if(prior.station_id!==input.stationId||prior.shift_id!==input.expectedWatchId||prior.prepared_by!==session.userId||prior.notes!==input.notes||prior.summary?.signature?.userId!==session.userId)return fail(409,"operation_conflict","This signature request belongs to another handoff.");return prior;}
    const shift=await activeShift(c,input.stationId);
    if(!shift||shift.id!==input.expectedWatchId||(shift.preparation_id??null)!==input.expectedPreparationId)return fail(409,"shift_changed","The watch or notes changed. Review them before signing.");
    if(shift.operator_id!==session.userId)return fail(403,"owner_required","Only the gatekeeper responsible for this watch can sign its notes.");
    const live=await gateTrafficSnapshot(c, session,access.station.site_id,input.stationId,shift.started_at),now=new Date();
    const signature={userId:session.userId,name:access.user.display_name??"Gatekeeper",signedAt:now.toISOString(),contentHash:createHash("sha256").update(JSON.stringify({stationId:input.stationId,watchId:shift.id,notes:input.notes})).digest("hex")};
    const saved=(await c.query("INSERT INTO gate_preparations(id,shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",[input.operationId,shift.id,session.userId,JSON.stringify(live),input.notes,JSON.stringify({source:"structured_facts",facts:live.facts,signature})])).rows[0];
    await c.query("UPDATE gate_shifts SET preparation_id=$2 WHERE id=$1",[shift.id,input.operationId]);
    await c.query("INSERT INTO gate_shift_actions(id,station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,$4,'handoff_signed','Gatekeeper signed responsibility for this version of the shift notes.')",[input.operationId,input.stationId,session.userId,shift.id]);
    return saved;
  });
}
export async function cancelGateHandoff(
  session: SessionPayload,
  stationId: string,
  reason: string,
) {
  return changeOverTransaction(async (c) => {
    const access = await stationAccess(c, session, stationId);
    await lockStation(c, stationId);
    const shift = await activeShift(c, stationId);
    if (!shift || (shift.operator_id !== session.userId && !access.supervisor))
      return fail(
        403,
        "owner_required",
        "Current gatekeeper or supervisor required",
      );
    if (shift.preparation_id) {
      await c.query(
        "INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'cancel',$4)",
        [stationId, session.userId, shift.preparation_id, reason],
      );
      await c.query("UPDATE gate_shifts SET preparation_id=NULL WHERE id=$1", [
        shift.id,
      ]);
    }
    return { cancelled: true };
  });
}
type RecoveryOperator = { userId: number; membershipId: number; name: string; companyName: string; session: SessionPayload };
async function recoveryOperators(client: Queryable, session: SessionPayload, stationId: string): Promise<RecoveryOperator[]> {
  const access = await stationAccess(client, session, stationId);
  if (!access.supervisor) return fail(403, "supervisor_required", "Supervisor access required");
  const rows = (await client.query(
    `SELECT m.id AS membership_id,m.user_id,m.vendor_id,m.vendor_people_id,m.role,
      u.session_version,coalesce(u.display_name,u.username) AS name,v.name AS company_name
     FROM user_org_memberships m JOIN users u ON u.id=m.user_id JOIN vendors v ON v.id=m.vendor_id
     WHERE m.org_type='vendor' AND u.suspended_at IS NULL AND u.must_change_password IS DISTINCT FROM true
       AND ($2::int IS NULL OR m.vendor_id=$2)
       AND EXISTS(SELECT 1 FROM site_work_assignments a WHERE a.vendor_id=m.vendor_id AND a.site_location_id=$1 AND a.is_gate_contractor=true)
       AND (m.role='admin'
         OR EXISTS(SELECT 1 FROM vendor_person_operational_roles r
           JOIN vendor_person_site_access a ON a.vendor_people_id=r.vendor_people_id
           WHERE r.vendor_people_id=m.vendor_people_id AND r.is_active=true
             AND r.role IN ('gatekeeper','gate_supervisor')
             AND a.site_location_id=$1 AND a.is_active=true)
         OR EXISTS(SELECT 1 FROM vendor_people p WHERE p.id=m.vendor_people_id
           AND p.user_id=m.user_id AND p.vendor_id=m.vendor_id
           AND p.is_active=true AND p.deleted_at IS NULL
           AND p.vendor_role IN ('gatekeeper','gate_supervisor')))
     ORDER BY name,m.id`, [access.station.site_id, session.vendorId ?? null],
  )).rows;
  const occupied = new Set<number>(rows.length ? (await client.query(
    "SELECT DISTINCT operator_id FROM gate_shifts WHERE ended_at IS NULL AND operator_id=ANY($1::int[])",
    [rows.map(row => row.user_id)],
  )).rows.map(row => row.operator_id) : []);
  return rows.filter(row => !occupied.has(row.user_id)).map((row): RecoveryOperator => {
    const candidate: SessionPayload = { userId: row.user_id, vendorId: row.vendor_id, activeMembershipId: row.membership_id,
      membershipRole: row.role, role: row.role === "field_employee" ? "field_employee" : "vendor",
      vendorPeopleId: row.vendor_people_id, sv: row.session_version };
    return { userId: row.user_id, membershipId: row.membership_id, name: row.name, companyName: row.company_name, session: candidate };
  });
}
export async function listGateRecoveryOperators(session: SessionPayload, stationId: string) {
  return { operators: (await recoveryOperators(pool, session, stationId)).map(({ session: _session, ...operator }) => operator) };
}
/** Emergency recovery is separate from normal handover and ordinary sign-out.
 * The supervisor acknowledges; an assigned employee is never recorded as having
 * personally reviewed notes, signed in, or started their paid shift. */
export async function recoverGateShift(
  session: SessionPayload, stationId: string, expectedShiftId: string, reason: string, targetMembershipId?: number,
) {
  return changeOverTransaction(async (c) => {
    await c.query("LOCK TABLE site_visits, ticket_check_ins, tickets, vendor_people, users, user_org_memberships, site_work_assignments, vendor_person_operational_roles, vendor_person_site_access, managed_subcontractor_worker_sponsorships, managed_subcontractor_role_grants IN SHARE ROW EXCLUSIVE MODE");
    const access = await stationAccess(c, session, stationId);
    if (!access.supervisor) return fail(403, "supervisor_required", "Supervisor access required");
    if (!reason.trim() || reason.trim().length > 2000) return fail(400, "reason_required", "Enter the reason or resolution");
    if (session.realm === "demo" || session.publicDemo) return fail(403, "read_only", "Demo access is read only");
    await lockStation(c, stationId);
    // Stable identity is the outgoing watch. A lost response cannot end another
    // shift, invalidate sessions twice, or silently assume a later watch.
    const prior = (await c.query(
      `SELECT s.*,p.summary FROM gate_handovers h JOIN gate_preparations p ON p.id=h.preparation_id
       JOIN gate_shifts s ON s.id=h.incoming_shift_id WHERE h.id=$1 AND s.station_id=$2`, [expectedShiftId, stationId],
    )).rows[0];
    if (prior) {
      const recovery = prior.summary?.recovery;
      if (!recovery || recovery.actorId !== session.userId || recovery.targetMembershipId !== (targetMembershipId ?? null) || recovery.reason !== reason.trim())
        return fail(409, "operation_conflict", "This watch has already been recovered with different details");
      const { summary: _summary, ...receipt } = prior;
      return receipt;
    }
    const shift = await activeShift(c, stationId);
    if (!shift || shift.id !== expectedShiftId || shift.operator_id === session.userId)
      return fail(409, "shift_changed", "Shift changed; refresh before accepting responsibility");
    if (access.station.active === false) return fail(409, "station_inactive", "This gate is inactive");
    let incoming = session, incomingName = access.user.display_name ?? "Supervisor";
    if (targetMembershipId !== undefined) {
      const target = (await recoveryOperators(c, session, stationId)).find(operator => operator.membershipId === targetMembershipId);
      if (!target || target.userId === shift.operator_id) return fail(403, "assignment_required", "Choose a currently authorized replacement operator for this Gate");
      incoming = target.session;
      incomingName = target.name;
    }
    if ((await c.query("SELECT id FROM gate_shifts WHERE operator_id=$1 AND ended_at IS NULL LIMIT 1", [incoming.userId])).rowCount)
      return fail(409, "operator_on_watch", "Choose an operator who is not currently assigned a watch");
    if (incoming.userId && (incoming.vendorId || incoming.partnerId)) await assertRequiredWorkClear(c, incoming.userId,
      incoming.partnerId ? { type: "partner", id: incoming.partnerId } : { type: "vendor", id: incoming.vendorId! });
    const incomingDuty = (await c.query("SELECT post_coverage FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL FOR UPDATE", [stationId, incoming.userId])).rows[0];
    if (incomingDuty?.post_coverage?.vendorId && incomingDuty.post_coverage.vendorId !== incoming.vendorId)
      return fail(409, "duty_employer_changed", "Return to the original employer before changing this watch");
    const facts = await gateTrafficSnapshot(c, session, access.station.site_id, stationId, shift.started_at);
    const previous = shift.preparation_id ? (await c.query("SELECT notes FROM gate_preparations WHERE id=$1", [shift.preparation_id])).rows[0]?.notes : "";
    const now = new Date();
    const clockReceipt = await endGateWorkdayForRecovery(c, session, {
      stationId, siteId: access.station.site_id, operatorId: shift.operator_id, watchId: shift.id, reason: reason.trim(), at: now,
    });
    const notes = `Supervisor recovery: ${reason.trim()}${previous ? `\nPrevious outgoing notes: ${previous}` : ""}`;
    const prep = (await c.query(
      "INSERT INTO gate_preparations(shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5) RETURNING id",
      [shift.id, session.userId, JSON.stringify(facts), notes, JSON.stringify({ source: "structured_facts", facts: facts.facts,
        recovery: { actorId: session.userId, targetMembershipId: targetMembershipId ?? null, assignedUserId: incoming.userId,
          reason: reason.trim(), acknowledgedBy: session.userId, assigneeAcknowledged: false, clockReceipt } })],
    )).rows[0];
    await c.query("UPDATE gate_shifts SET ended_at=$1,preparation_id=$2 WHERE id=$3", [now, prep.id, shift.id]);
    await c.query(`UPDATE gate_work_sessions w SET ended_at=$3,location_sharing_active=false,travel_status='ended'
      WHERE w.user_id=$2 AND w.ended_at IS NULL AND (
        EXISTS(SELECT 1 FROM gate_duty_sessions d WHERE d.work_session_id=w.id AND d.station_id=$1 AND d.user_id=$2 AND d.ended_at IS NULL)
        OR EXISTS(SELECT 1 FROM work_hub_shifts s WHERE s.id=w.work_hub_shift_id AND s.gate_station_id=$1))`, [stationId, shift.operator_id, now]);
    await c.query("UPDATE gate_duty_sessions SET ended_at=$3,ended_by_user_id=$4,end_reason=$5 WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL", [stationId, shift.operator_id, now, session.userId, reason.trim()]);
    const next = (await c.query("INSERT INTO gate_shifts(station_id,operator_id,started_at) VALUES($1,$2,$3) RETURNING *", [stationId, incoming.userId, now])).rows[0];
    await c.query(`INSERT INTO gate_duty_sessions(station_id,user_id,started_at,source,idempotency_key,post_coverage)
      SELECT $1,$2,$3,'web',$4,$5::jsonb WHERE NOT EXISTS(SELECT 1 FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL)`,
      [stationId, incoming.userId, now, expectedShiftId, JSON.stringify(incoming.vendorId ? { vendorId: incoming.vendorId } : incoming.partnerId ? { partnerId: incoming.partnerId } : {})]);
    await c.query("INSERT INTO gate_handovers(id,preparation_id,incoming_shift_id,incoming_user_id,outgoing_name,incoming_name,acknowledged_at) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [expectedShiftId, prep.id, next.id, incoming.userId, shift.operator_name ?? "Gatekeeper", incomingName, now]);
    await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'recovery',$4)",
      [stationId, session.userId, shift.id, `${reason.trim()} — Watch assigned to ${incomingName}; outgoing watch and shift ended; outgoing account signed out.`]);
    await c.query("UPDATE users SET session_version=session_version+1 WHERE id=$1", [shift.operator_id]);
    return next;
  });
}

export async function reportGateTurnoverDiscrepancy(
  session: SessionPayload,
  input: { stationId: string; expectedWatchId: string; operationId: string; text: string },
) {
  const text = `Turnover discrepancy: ${input.text.trim()}`;
  return changeOverTransaction(async (client) => {
    await stationAccess(client, session, input.stationId);
    await lockStation(client, input.stationId);
    const prior = (await client.query(
      "SELECT station_id, actor_id, kind, text FROM gate_shift_actions WHERE id=$1",
      [input.operationId],
    )).rows[0];
    if (prior) {
      if (prior.station_id !== input.stationId || prior.actor_id !== session.userId ||
        prior.kind !== "open" || prior.text !== text) {
        return fail(409, "operation_conflict", "This request belongs to another report.");
      }
      return { id: input.operationId };
    }
    const shift = await activeShift(client, input.stationId) ?? await releasedWatch(client, input.stationId);
    if (shift?.id !== input.expectedWatchId) {
      return fail(409, "shift_changed", "The watch changed. Review it again before reporting.");
    }
    await client.query(
      "INSERT INTO gate_shift_actions(id,station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,$1,'open',$4)",
      [input.operationId, input.stationId, session.userId, text],
    );
    return { id: input.operationId };
  });
}

export async function actOnShiftItem(
  session: SessionPayload,
  stationId: string,
  itemId: string,
  kind: "open" | "resolve" | "reopen",
  text: string,
) {
  return changeOverTransaction(async (c) => {
    const task = (await c.query("SELECT id,version,gate_hopper FROM work_hub_tasks WHERE id=$1", [itemId])).rows[0];
    if (kind === "open" && task) return fail(409, "item_exists", "Item already exists");
    if (kind === "open" || task?.gate_hopper?.stationId === stationId) {
      return (await mutateGateTaskInTransaction(c, session, { operationId: randomUUID(), action: kind === "open" ? "create" : kind === "resolve" ? "complete" : "reopen",
        taskId: itemId, expectedVersion: task?.version, vendorId: session.vendorId ?? undefined, stationId, text, note: text })).task;
    }
    const access = await stationAccess(c, session, stationId);
    await lockStation(c, stationId);
    const shift = await activeShift(c, stationId);
    if (!access.supervisor && shift?.operator_id !== session.userId)
      return fail(
        403,
        "owner_required",
        "Current gatekeeper or supervisor required",
      );
    const existing = (await currentItems(c, stationId)).find(
      (i) => i.id === itemId,
    );
    if (!existing)
      return fail(404, "item_missing", "Item not found");
    if (
      (kind === "resolve" && existing?.status === "resolved") ||
      (kind === "reopen" && existing?.status === "open")
    )
      return fail(409, "item_changed", "Item already changed; refresh");
    return (
      await c.query(
        "INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [
          stationId,
          session.userId,
          itemId,
          kind,
          `${existing.text}\n${kind === "resolve" ? "Resolution" : "Reopened"}: ${text}`,
        ],
      )
    ).rows[0];
  });
}

export async function transferGateShift(
  outgoing: SessionPayload,
  incoming: SessionPayload,
  input: {
    stationId: string;
    preparationId: string;
    revision: string;
    operationId: string;
    acknowledged: boolean;
  },
) {
  if (!input.acknowledged || incoming.userId === outgoing.userId)
    return fail(
      400,
      "acknowledgment_required",
      "A different incoming gatekeeper must acknowledge this handoff",
    );
  let notificationSiteId: number | undefined;
  const result = await changeOverTransaction(async (c) => {
    // Brief SHARE locks cover every writer, including existing visit/checkout
    // paths. No network/provider work occurs inside this atomic boundary.
    await c.query(
      "LOCK TABLE site_visits, ticket_check_ins, tickets, vendor_people, users, user_org_memberships, site_work_assignments, managed_subcontractor_worker_sponsorships, managed_subcontractor_role_grants IN SHARE ROW EXCLUSIVE MODE",
    );
    const access = await stationAccess(c, outgoing, input.stationId);
    const next = await requireChangeOverAccess(
      c,
      incoming,
      access.station.site_id,
    );
    await lockStation(c, input.stationId);
    const previous = (
      await c.query("SELECT * FROM gate_handovers WHERE id=$1", [
        input.operationId,
      ])
    ).rows[0];
    if (previous) {
      if (
        previous.preparation_id !== input.preparationId ||
        previous.incoming_user_id !== incoming.userId
      )
        return fail(409, "operation_conflict", "Operation already used");
      return previous;
    }
    if (incoming.userId && (incoming.vendorId || incoming.partnerId)) await assertRequiredWorkClear(c, incoming.userId, incoming.partnerId ? {type:"partner",id:incoming.partnerId} : {type:"vendor",id:incoming.vendorId!});
    const shift = await activeShift(c, input.stationId);
    if (
      !shift ||
      shift.operator_id !== outgoing.userId ||
      shift.preparation_id !== input.preparationId
    )
      return fail(
        409,
        "shift_changed",
        "This handoff is no longer active; refresh Change Over",
      );
    const prep = (
      await c.query(
        "SELECT * FROM gate_preparations WHERE id=$1 AND shift_id=$2",
        [input.preparationId, shift.id],
      )
    ).rows[0];
    const current = await gateTrafficSnapshot(
      c, outgoing,
      access.station.site_id,
      input.stationId,
      shift.started_at,
    );
    if (
      !prep ||
      prep.snapshot.revision !== input.revision ||
      current.revision !== input.revision ||
      Date.now() - new Date(prep.created_at).getTime() > 5 * 60000
    )
      return fail(
        409,
        "stale",
        "Activity changed or snapshot expired. Refresh the handoff and review it again.",
      );
    const now = new Date();
    await c.query(
      "UPDATE gate_shifts SET ended_at=$1 WHERE id=$2 AND ended_at IS NULL",
      [now, shift.id],
    );
    const nextShift = (
      await c.query(
        "INSERT INTO gate_shifts(station_id,operator_id,started_at) VALUES($1,$2,$3) RETURNING id",
        [input.stationId, incoming.userId, now],
      )
    ).rows[0];
    const handover = (
      await c.query(
        `INSERT INTO gate_handovers(id,preparation_id,incoming_shift_id,incoming_user_id,outgoing_name,incoming_name,acknowledged_at)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [
          input.operationId,
          prep.id,
          nextShift.id,
          incoming.userId,
          access.user.display_name ?? "Gatekeeper",
          next.user.display_name ?? "Gatekeeper",
          now,
        ],
      )
    ).rows[0];
    // The incoming acknowledgement and delivered notes are the Gate-specific
    // extra step. Both workers use the same Work Hub duty clock as every portal.
    const outgoingDuties=(await c.query("SELECT id FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL",[input.stationId,outgoing.userId])).rows;
    await recordGateWorkday(c,outgoing,"end_shift",shift.id,now,"America/Chicago",outgoingDuties.map(row=>row.id));
    await recordGateWorkday(c,incoming,"start_shift",nextShift.id,now);
    await c.query("UPDATE gate_duty_sessions SET ended_at=$3,ended_by_user_id=$2,end_reason='Completed acknowledged handoff' WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL",[input.stationId,outgoing.userId,now]);
    await c.query("INSERT INTO gate_duty_sessions(id,station_id,user_id,started_at,source,idempotency_key,post_coverage) SELECT $6,$1,$2,$3,'web',$4,$5::jsonb WHERE NOT EXISTS(SELECT 1 FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL)",[input.stationId,incoming.userId,now,input.operationId,JSON.stringify(incoming.vendorId?{vendorId:incoming.vendorId}:{}),nextShift.id]);
    // Same revocation mechanism as Sign Out; rollback also restores this version.
    await c.query(
      "UPDATE users SET session_version=session_version+1 WHERE id=$1",
      [outgoing.userId],
    );
    notificationSiteId = access.station.site_id;
    return handover;
  });
  if (notificationSiteId !== undefined) await notifyGateSiteEvent(notificationSiteId, {
    type: "gate_handoff_ready", title: "Gate handoff completed",
    body: "The acknowledged shift handoff is ready to review.",
    link: `/shift-notes?stationId=${input.stationId}&handoffId=${result.id}`,
    dedupeKey: `gate-handoff:${result.id}:1`,
  });
  return result;
}

async function watchReceipt(c: Pick<PoolClient, "query">, session: SessionPayload, stationId: string, operationId: string) {
  const saved=(await c.query("SELECT result_json FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='gate.watch.assume' AND operation_id=$2",[session.userId,operationId])).rows[0]?.result_json;
  if(saved) {
    if(saved.stationId!==stationId||saved.vendorId!==(session.vendorId??null)||saved.partnerId!==(session.partnerId??null))return fail(409,"operation_conflict","Operation belongs to another watch");
    return saved;
  }
  const handover = (await c.query(`SELECT h.*, s.station_id, p.summary->>'originalPreparationId' AS original_preparation_id
    FROM gate_handovers h JOIN gate_preparations p ON p.id=h.preparation_id
    JOIN gate_shifts s ON s.id=p.shift_id WHERE h.id=$1`, [operationId])).rows[0];
  if (handover) {
    if (handover.incoming_user_id !== session.userId || handover.station_id !== stationId)
      return fail(409, "operation_conflict", "Operation belongs to another watch");
    return handover;
  }
  const duty = (await c.query("SELECT * FROM gate_duty_sessions WHERE idempotency_key=$1", [operationId])).rows[0];
  if (duty && (duty.user_id !== session.userId || duty.station_id !== stationId))
    return fail(409, "operation_conflict", "Operation belongs to another watch");
  return duty ?? null;
}

export async function getGateWatchOperation(session: SessionPayload, stationId: string, operationId: string) {
  await stationAccess(pool, session, stationId);
  return { receipt: await watchReceipt(pool, session, stationId, operationId) };
}

async function resolveStaffingAfterWatchCommit(stationId: string) {
  try {
    const { resolveCoveredGateStaffingAlerts } = await import("./gate-staffing-alerts");
    await resolveCoveredGateStaffingAlerts(stationId);
  } catch {
    // Custody and its automatic ticket have committed. A transient incident
    // lookup must never turn that saved success into a failed watch response.
    logger.warn({stationId},"Saved watch staffing reconciliation will retry in the coverage monitor");
  }
}

/** A worker explicitly reviews and assumes a watch from their own signed-in device.
 * Authentication, paid shifts, and watch custody are separate boundaries. */
export async function assumeGateWatch(session: SessionPayload, input: {
  stationId: string; operationId: string; source: "web" | "ios";
  preparationId?: string | null; reviewedRevision?: string; acknowledged?: boolean;
  expectedWatchId?:string|null;allowUnprepared?:boolean;
}) {
  const result = await changeOverTransaction(async c => {
    await c.query("LOCK TABLE site_visits, ticket_check_ins, tickets, vendor_people, users, user_org_memberships, site_work_assignments, managed_subcontractor_worker_sponsorships, managed_subcontractor_role_grants IN SHARE ROW EXCLUSIVE MODE");
    const access = input.expectedWatchId!==undefined && input.acknowledged===true
      ? await stationForOfficeSelfAssume(c,session,input.stationId)
      : await stationAccess(c, session, input.stationId);
    const stationActive = await lockStation(c, input.stationId);
    // Check receipts before the current watch: a retry must not assume a later watch.
    const receipt = await watchReceipt(c, session, input.stationId, input.operationId);
    if (receipt) {
      if(receipt.command) {
        if(receipt.command!==JSON.stringify(input))return fail(409,"operation_conflict","Operation already used");
        return receipt;
      }
      if (receipt.incoming_user_id && (receipt.original_preparation_id ?? receipt.preparation_id) !== input.preparationId) return fail(409, "operation_conflict", "Operation already used");
      return receipt;
    }
    // Explicit self-assumption mobilizes this authorized post atomically with custody.
    // Any later validation/ticket failure rolls activation back with the transaction.
    if (stationActive === false) {
      await c.query("UPDATE gate_stations SET active=true,version=version+1 WHERE id=$1", [input.stationId]);
      await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'gate_activated','Gate activated by explicit watch assumption.')", [input.stationId, session.userId, input.operationId]);
    }
    const own = (await c.query("SELECT * FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL", [input.stationId, session.userId])).rows[0];
    if (own?.post_coverage?.vendorId && own.post_coverage.vendorId !== session.vendorId)
      return fail(409, "duty_employer_changed", "Return to the original employer before changing this watch");
    const active = await activeShift(c, input.stationId);
    const released = !active ? await releasedWatch(c,input.stationId) : null;
    const shift=active??released;
    const explicitReview=input.expectedWatchId!==undefined;
    if(explicitReview) {
      if(!input.acknowledged||(shift?.id??null)!==input.expectedWatchId)return fail(409,"shift_changed","The watch changed. Review it again before assuming.");
      if((shift?.preparation_id??null)!==(input.preparationId??null))return fail(409,"stale","The handover changed. Review it again before assuming.");
      if(!shift?.preparation_id&&!input.allowUnprepared)return fail(409,"acknowledgment_required","Confirm that no handover was prepared before assuming.");
      await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[session.userId]);
      if((await c.query("SELECT id FROM gate_shifts WHERE operator_id=$1 AND ended_at IS NULL AND station_id<>$2 LIMIT 1",[session.userId,input.stationId])).rowCount)return fail(409,"operator_on_watch","End your current watch before assuming another watch.");
    }
    const saveReceipt=async(result:Record<string,unknown>)=>{
      await c.query("UPDATE gate_duty_sessions SET post_coverage=post_coverage || $3::jsonb WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL",[input.stationId,session.userId,JSON.stringify({assigneeAcknowledged:true,...(access.temporaryOfficeCoverage?{temporaryOfficeCoverage:true}:{})})]);
      if (session.vendorId) {
        const ticket = await ensureGateWatchTicket(c, session, input.stationId, access.station.site_id);
        result = {
          ...result,
          ticketId: ticket.ticketId,
          shiftId: ticket.shiftId,
          ...(ticket.ticketBlocker ? { ticketStatus: "unavailable", ticketBlocker: ticket.ticketBlocker } : {}),
        };
      } else {
        // Partner/platform custody does not authorize a vendor billing ticket.
        result = { ...result, ticketId: null, ticketStatus: "unavailable", ticketBlocker: "gate_ticket.vendor_context_required" };
      }
      if(!explicitReview)return result;
      const saved={...result,stationId:input.stationId,vendorId:session.vendorId??null,partnerId:session.partnerId??null,command:JSON.stringify(input)};
      await c.query("INSERT INTO work_hub_client_operations(user_id,command_kind,operation_id,owner_org_type,owner_org_id,result_json,applied_at) VALUES($1,'gate.watch.assume',$2,$3,$4,$5::jsonb,now())",[session.userId,input.operationId,session.vendorId?"vendor":"partner",session.vendorId??access.site.partner_id,JSON.stringify(saved)]);
      return saved;
    };
    if (shift && (released || shift.operator_id !== session.userId)) {
      const unprepared=explicitReview&&!shift.preparation_id&&input.allowUnprepared;
      if (!unprepared&&(!input.acknowledged || !input.preparationId || input.preparationId !== shift.preparation_id)) return fail(409, "acknowledgment_required", "Review the handover before assuming this watch.");
      const prep = unprepared?null:(await c.query("SELECT * FROM gate_preparations WHERE id=$1 AND shift_id=$2", [input.preparationId, shift.id])).rows[0];
      const live = await gateTrafficSnapshot(c, session, access.station.site_id, input.stationId, shift.started_at);
      // Notes survive sign-out and elapsed time. Incoming review must still match
      // the live site revision, rather than silently acknowledge new activity.
      if ((!unprepared&&!prep) || live.revision !== input.reviewedRevision) return fail(409, "stale", "Activity changed. Review the current watch and handover notes again.");
      if (session.userId && (session.vendorId || session.partnerId)) await assertRequiredWorkClear(c, session.userId, session.partnerId ? { type: "partner", id: session.partnerId } : { type: "vendor", id: session.vendorId! });
      const now = new Date();
      // Keep outgoing notes immutable and save exactly the live facts acknowledged.
      await c.query("INSERT INTO gate_preparations(id,shift_id,prepared_by,snapshot,notes,summary) VALUES($1,$2,$3,$4,$5,$6)",
        [input.operationId, shift.id, prep?.prepared_by??session.userId, live, prep?.notes??"", { source: "structured_facts", facts: live.facts, originalPreparationId: prep?.id??null, signature:prep?.summary?.signature, handoverPrepared:!unprepared,acknowledgedBy: session.userId }]);
      await c.query("UPDATE gate_shifts SET ended_at=$1 WHERE id=$2 AND ended_at IS NULL", [now, shift.id]);
      const next = (await c.query("INSERT INTO gate_shifts(station_id,operator_id,started_at) VALUES($1,$2,$3) RETURNING id", [input.stationId, session.userId, now])).rows[0];
      const handover = (await c.query(`INSERT INTO gate_handovers(id,preparation_id,incoming_shift_id,incoming_user_id,outgoing_name,incoming_name,acknowledged_at)
        VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`, [input.operationId, input.operationId, next.id, session.userId, shift.operator_name ?? "Gatekeeper", access.user.display_name ?? "Gatekeeper", now])).rows[0];
      await c.query("UPDATE gate_duty_sessions SET ended_at=$3,ended_by_user_id=$2,end_reason=$5 WHERE station_id=$1 AND user_id=$4 AND ended_at IS NULL", [input.stationId, session.userId, now, shift.operator_id,unprepared?"Watch assumed without a prepared handover":"Completed acknowledged watch handover"]);
      await c.query(`INSERT INTO gate_duty_sessions(station_id,user_id,started_at,source,idempotency_key,post_coverage)
        SELECT $1,$2,$3,$4,$5,$6::jsonb WHERE NOT EXISTS (SELECT 1 FROM gate_duty_sessions WHERE station_id=$1 AND user_id=$2 AND ended_at IS NULL)`, [input.stationId, session.userId, now, input.source, input.operationId, JSON.stringify(session.vendorId ? { vendorId: session.vendorId } : {})]);
      if(unprepared)await c.query("INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text) VALUES($1,$2,$3,'assume_without_handoff','No handover prepared; incoming operator explicitly assumed watch responsibility. Paid shifts and sign-ins unchanged.')",[input.stationId,session.userId,input.operationId]);
      return saveReceipt(handover);
    }
    if (!shift) {
      if (input.preparationId) return fail(409, "stale", "The watch changed. Refresh before assuming it.");
      if (session.userId && (session.vendorId || session.partnerId)) await assertRequiredWorkClear(c, session.userId, session.partnerId ? { type: "partner", id: session.partnerId } : { type: "vendor", id: session.vendorId! });
      await c.query("INSERT INTO gate_shifts(station_id,operator_id,started_at) VALUES($1,$2,$3) RETURNING id", [input.stationId, session.userId, new Date()]);
    }
    if (own) {
      // An administrative assignment did not establish physical coverage. This
      // explicit saved assumption is the assignee's attendance confirmation.
      const confirmed=(await c.query("UPDATE gate_duty_sessions SET post_coverage=post_coverage || '{\"assigneeAcknowledged\":true}'::jsonb WHERE id=$1 RETURNING *",[own.id])).rows[0];
      return saveReceipt(confirmed);
    }
    return saveReceipt((await c.query(`INSERT INTO gate_duty_sessions(station_id,user_id,started_at,source,idempotency_key,post_coverage)
      VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING *`, [input.stationId, session.userId, new Date(), input.source, input.operationId, JSON.stringify({... (session.vendorId ? { vendorId: session.vendorId } : {}),handoverPrepared:Boolean(shift?.preparation_id)})])).rows[0]);
  });
  await resolveStaffingAfterWatchCommit(input.stationId);
  return result;
}

export async function getShiftNotes(
  session: SessionPayload,
  input: { stationId: string; days?: number; before?: string; beforeId?: string; search?: string; limit?: number; handoffId?: string },
) {
  const access = await stationAccess(pool, session, input.stationId);
  const scope=await gateTrafficScope(pool,session,access.station.site_id,input.stationId,true);
  const days = input.days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 3650)
    return fail(400, "invalid_range", "Choose between 1 and 3650 days");
  const before = input.before ? new Date(input.before) : new Date();
  if (!Number.isFinite(before.getTime()))
    return fail(400, "invalid_cursor", "Invalid notes cursor");
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50)
    return fail(400, "invalid_range", "Choose between 1 and 50 notes");
  // The compact latest-notes list and exact-note links must reach older notes,
  // independently of the history page's selected date range.
  const from = input.handoffId || (input.limit !== undefined && input.days === undefined)
    ? new Date(0) : new Date(Date.now() - days * 86400000);
  const result = await pool.query(
    `SELECT h.*, p.snapshot, p.notes, p.summary, p.created_at AS filed_at,
      s.operator_id AS outgoing_user_id, s.started_at, s.ended_at, s.station_id,
      (SELECT name FROM gate_stations WHERE id=s.station_id) AS station_name,
      (SELECT min(a.created_at) FROM gate_shift_actions a WHERE true
       AND a.item_id=h.id AND a.actor_id=$5 AND a.kind='note_viewed') AS viewed_at
    FROM gate_handovers h JOIN gate_preparations p ON p.id=h.preparation_id JOIN gate_shifts s ON s.id=p.shift_id
    WHERE s.station_id=ANY($1::uuid[]) AND h.acknowledged_at >= $2 AND (h.acknowledged_at < $3 OR ($8::uuid IS NOT NULL AND h.acknowledged_at=$3 AND h.id<$8))
    AND ($6::uuid IS NULL OR h.id=$6)
    AND position(lower($4) in lower(p.notes || ' ' || p.snapshot::text || ' ' || h.outgoing_name || ' ' || h.incoming_name)) > 0
    ORDER BY ${input.limit !== undefined ? "p.created_at" : "h.acknowledged_at"} DESC, h.id DESC LIMIT $7`,
    [scope.stationIds, from, before, (input.search ?? "").slice(0, 200), session.userId, input.handoffId ?? null, limit + 1, input.beforeId ?? null],
  );
  if (input.handoffId && !result.rows.length) return fail(404, "not_found", "Shift note not found at this gate");
  const rows = await Promise.all(result.rows.slice(0, limit).map(async row => ({ ...await projectGatePreparation(pool, row, session.vendorId,scope.stationIds,scope.includeUnassigned), site_id:scope.gates.find(g=>g.id===row.station_id)?.siteId??access.station.site_id })));
  const actions = input.limit !== undefined || input.handoffId ? [] : (
    await pool.query(
      "SELECT a.*, u.display_name AS actor_name FROM gate_shift_actions a JOIN users u ON u.id=a.actor_id WHERE station_id=ANY($1::uuid[]) AND a.created_at >= $2 AND a.kind <> 'note_viewed' AND ($3::int IS NULL OR NOT EXISTS(SELECT 1 FROM work_hub_tasks t WHERE t.id=a.item_id AND t.gate_hopper IS NOT NULL AND t.owner_org_id<>$3)) ORDER BY a.created_at DESC LIMIT 100",
      [scope.stationIds, from, session.vendorId ?? null],
    )
  ).rows;
  return {
    rows,
    nextBefore:
      input.limit === undefined && result.rows.length > limit
        ? new Date(rows[limit - 1].acknowledged_at).toISOString()
        : null,
    nextBeforeId: input.limit === undefined && result.rows.length > limit ? rows[limit - 1].id : null,
    actions,
    from: from.toISOString(),
    retention: "History is retained; this date range is a display filter.",
  };
}

/** Viewing notes is separate from acknowledging a handoff or assuming a watch. */
export async function markShiftNoteViewed(session: SessionPayload, stationId: string, handoffId: string) {
  return changeOverTransaction(async client => {
    const access=await stationAccess(client, session, stationId);
    const scope=await gateTrafficScope(client,session,access.station.site_id,stationId,true);
    await lockStation(client, stationId);
    const note = await client.query(`SELECT h.id FROM gate_handovers h
      JOIN gate_preparations p ON p.id=h.preparation_id JOIN gate_shifts s ON s.id=p.shift_id
      WHERE h.id=$1 AND s.station_id=ANY($2::uuid[])`, [handoffId, scope.stationIds]);
    if (!note.rowCount) return fail(404, "not_found", "Shift note not found at this gate");
    await client.query(`INSERT INTO gate_shift_actions(station_id,actor_id,item_id,kind,text)
      SELECT $1,$2,$3,'note_viewed','Shift note viewed'
      WHERE NOT EXISTS(SELECT 1 FROM gate_shift_actions WHERE station_id=$1 AND actor_id=$2 AND item_id=$3 AND kind='note_viewed')`,
      [stationId, session.userId, handoffId]);
    return { viewed: true };
  });
}

/** Operational authority is saved watch state, never the gate selected for browsing. */
export async function getGateOperatingContext(session: SessionPayload, client: Queryable = pool) {
  if (!session.userId || session.publicDemo || session.realm === "demo") return { operatingGate: null, reason: "read_only" };
  const rows = (await client.query(`SELECT DISTINCT g.id AS "stationId", g.site_id AS "siteId", g.name AS "gateName", s.name AS "siteName"
    FROM gate_stations g JOIN site_locations s ON s.id=g.site_id
    WHERE g.active=true AND g.id IN (
      SELECT station_id FROM gate_shifts WHERE operator_id=$1 AND ended_at IS NULL
      UNION SELECT station_id FROM gate_duty_sessions WHERE user_id=$1 AND ended_at IS NULL)
    ORDER BY g.id`,[session.userId])).rows;
  const allowed = [];
  for (const row of rows) {
    try { await requireChangeOverAccess(client,session,row.siteId,{stationId:row.stationId}); allowed.push(row); }
    catch(error) { if (!(error instanceof ChangeOverError) || error.status!==403) throw error; }
  }
  return { operatingGate: allowed.length===1 ? allowed[0] as {stationId:string;siteId:number;gateName:string;siteName:string} : null,
    reason: allowed.length===1 ? null : allowed.length ? "multiple_watches" : "no_watch" };
}
export async function requireGateOperatingContext(session: SessionPayload, siteId: number, stationId?: string, client: Queryable = pool) {
  const context=await getGateOperatingContext(session,client);
  if (!context.operatingGate) fail(403,"operating_gate_required",context.reason==="multiple_watches"
    ? "Resolve overlapping personal watches before recording gate activity."
    : "Assume your Gate watch before recording entry, exit or movement.");
  const gate=context.operatingGate!;
  if (gate.siteId!==siteId || (stationId && gate.stationId!==stationId)) fail(403,"viewing_gate_read_only","This is a viewing gate. Return to your operating gate to record activity.");
  return gate;
}

/** Explicit create-and-start on a brand new post records the creator's own duty only.
 * No paid shift, signature, handover or physical attendance is manufactured. */
export async function startCreatedSiteComDuty(c: import("pg").PoolClient, session: SessionPayload, stationId: string, siteId: number, operationId: string) {
  await requireGateStationManagementAccess(c,session,siteId);
  await c.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[session.userId]);
  const other=await c.query("SELECT station_id FROM gate_shifts WHERE operator_id=$1 AND ended_at IS NULL AND station_id<>$2 UNION SELECT station_id FROM gate_duty_sessions WHERE user_id=$1 AND ended_at IS NULL AND station_id<>$2 LIMIT 1",[session.userId,stationId]);
  if(other.rowCount) return fail(409,"operator_on_watch","End your existing watch before starting check-ins at a new gate.");
  await assertRequiredWorkClear(c,session.userId!,{type:"vendor",id:session.vendorId!});
  await c.query("INSERT INTO gate_duty_sessions(station_id,user_id,started_at,source,idempotency_key,post_coverage) VALUES($1,$2,now(),'web',$3,$4::jsonb)",[stationId,session.userId,operationId,JSON.stringify({vendorId:session.vendorId,assigneeAcknowledged:true,physicalAttendanceVerified:false,source:"sitecom_create_and_start"})]);
  return requireGateOperatingContext(session,siteId,stationId,c);
}
