import { fastPassNoticeWindow, fastPassNoticeKey } from "./fast-pass-policy";
import { notifyGateSiteEvent } from "./gate-notification-events";
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  assetAliasesTable, assetsTable, db, fieldTripCrossingsTable, fieldTripLocationPointsTable, fieldTripsTable, gateStationsTable,
  partnersTable, pool, siteLocationsTable, siteVisitsTable, usersTable, vendorsTable,
} from "@workspace/db";
import type { FastPassTripInput, FastPassTripState } from "@workspace/api-zod";
import { normalizePlateNumber, normalizePlateState } from "@workspace/plate-state";
import { approvedPartnersForVendor } from "../lib/approved-partner-sites";
import { estimateMapboxDrivingRoute } from "../lib/mapbox-routing";
import type { SessionPayload } from "../lib/session";
import { requireChangeOverAccess, requireGateOperatingContext } from "./gate-change-over";
import { confirmedSecureArea, gateDestinations, operativeGateMovements, type GateMovement, type GateTopology } from "./gate-topology";
import { databaseFieldTripRepository } from "./field-trip-database-repository";
import { FieldTripError, type FieldTripRecord, type TripOwner } from "./field-trips";
import { crossingDeduplicationKey, evaluateDirectionalCrossing, type DirectionalCrossing } from "./geofence-crossings";
import { metersBetween } from "./gate-post-policy";

const ETA_WINDOW_MS = 6 * 60_000;
const COORDINATE_TTL_MS = 90_000;
const siteFields = { id: siteLocationsTable.id, name: siteLocationsTable.name, latitude: siteLocationsTable.latitude, longitude: siteLocationsTable.longitude, siteRadiusMeters: siteLocationsTable.siteRadiusMeters };
type Site = Pick<typeof siteLocationsTable.$inferSelect, keyof typeof siteFields>;
type Gate = typeof gateStationsTable.$inferSelect;
function topology(gate: Gate) { return gate.topology as GateTopology | null; }
function choices(gates: Gate[]) {
  const typed = gates.map(gate => ({ ...gate, topology: topology(gate) }));
  const outer = gates.filter(gate => gate.active && !topology(gate)?.area);
  return [...new Map(outer.flatMap(gate => gateDestinations(typed, gate.id)).map(destination => [destination.id, destination])).values()];
}
export function normalizeFastPassIdentity(identity: FastPassTripInput["identity"]) {
  const plateState = normalizePlateState(identity.plateState), vehiclePlate = normalizePlateNumber(identity.vehiclePlate);
  if (!plateState || !vehiclePlate) throw new FieldTripError("trip.invalid_plate", 400);
  return { ...identity, plateState, vehiclePlate };
}
export async function fastPassOptions(userId: number, owner: TripOwner | null) {
  if (!owner) throw new FieldTripError("trip.owner_forbidden", 403);
  const siteScope = owner.type === "vendor"
    ? inArray(siteLocationsTable.partnerId, approvedPartnersForVendor(owner.id))
    : eq(siteLocationsTable.partnerId, owner.id);
  const orgTable = owner.type === "vendor" ? vendorsTable : partnersTable;
  const [[user], [company], vehicles, sites] = await Promise.all([
    db.select({ name: usersTable.displayName }).from(usersTable).where(eq(usersTable.id,userId)).limit(1),
    db.select({ name: orgTable.name }).from(orgTable).where(eq(orgTable.id, owner.id)).limit(1),
    db.select({ id: assetsTable.id, name: assetsTable.name }).from(assetsTable)
      .where(and(eq(assetsTable.responsibleOrgType, owner.type),eq(assetsTable.responsibleOrgId, owner.id),isNull(assetsTable.retiredAt),sql`lower(${assetsTable.category}) in ('vehicle','truck')`)).orderBy(assetsTable.name),
    db.select(siteFields).from(siteLocationsTable)
      .where(and(siteScope,eq(siteLocationsTable.isActive,true),eq(siteLocationsTable.hidden,false),eq(siteLocationsTable.status,"active"))).orderBy(siteLocationsTable.name),
  ]);
  const gates = sites.length ? await db.select().from(gateStationsTable).where(and(inArray(gateStationsTable.siteId, sites.map(site=>site.id)),eq(gateStationsTable.active,true))) : [];
  const [firstName = "", ...lastName] = user?.name?.trim().split(/\s+/) ?? [];
  const plates = vehicles.length ? await db.select({
    assetId: assetAliasesTable.assetId, plate: assetAliasesTable.displayValue, state: assetAliasesTable.jurisdiction,
  }).from(assetAliasesTable).where(and(inArray(assetAliasesTable.assetId, vehicles.map(vehicle => vehicle.id)),
    eq(assetAliasesTable.active, true), eq(assetAliasesTable.kind, "plate"))).orderBy(desc(assetAliasesTable.createdAt)) : [];
  const rigs = await db.select({id:assetsTable.id,name:assetsTable.name}).from(assetsTable).where(and(eq(assetsTable.responsibleOrgType,owner.type),eq(assetsTable.responsibleOrgId,owner.id),isNull(assetsTable.retiredAt),sql`lower(${assetsTable.category}) in ('vehicle','truck','trailer','dolly','tank','pump','accessory','rig')`)).orderBy(assetsTable.name);
  const people = owner.type === "vendor" ? await pool.query("SELECT u.id,u.display_name,cdl.expiration_date, (cdl.employee_id IS NOT NULL) AS cdl_recorded FROM users u JOIN vendor_people vp ON vp.user_id=u.id LEFT JOIN LATERAL (SELECT ec.employee_id,ec.expiration_date FROM employee_certifications ec WHERE ec.employee_id=vp.id AND ec.deleted_at IS NULL AND (ec.name ILIKE '%CDL%' OR ec.name ILIKE '%commercial driver%') ORDER BY ec.expiration_date DESC NULLS LAST LIMIT 1) cdl ON true WHERE vp.vendor_id=$1 AND u.id=$2 AND vp.is_active=true AND vp.deleted_at IS NULL", [owner.id,userId]) : { rows: [] };
  return { owner, userId, firstName, lastName: lastName.join(" "), company: company?.name ?? "",
    drivers: people.rows.map(row => ({ id: row.id, name: row.display_name, cdlRecorded: row.cdl_recorded, cdlExpirationDate: row.expiration_date })),
    rigs,
    vehicles: vehicles.map(vehicle => {
      const plate = plates.find(alias => alias.assetId === vehicle.id);
      return { ...vehicle, vehiclePlate: plate?.plate ?? "", plateState: normalizePlateState(plate?.state) ?? "" };
    }),
    sites: sites.map(site=>({ ...site, destinations: choices(gates.filter(gate=>gate.siteId===site.id)) })) };
}
export async function makeFastPassTrip(siteId: number, input: FastPassTripInput): Promise<FastPassTripState> {
  const [site] = await db.select(siteFields).from(siteLocationsTable)
    .where(and(eq(siteLocationsTable.id,siteId),eq(siteLocationsTable.isActive,true),eq(siteLocationsTable.hidden,false),eq(siteLocationsTable.status,"active"))).limit(1);
  if (!site) throw new FieldTripError("trip.destination_not_found",404);
  const gates = await db.select().from(gateStationsTable).where(eq(gateStationsTable.siteId,siteId));
  const destination = input.destinationId ? choices(gates).find(location=>location.id===input.destinationId) : null;
  if (input.destinationId && !destination) throw new FieldTripError("trip.destination_not_found",404);
  return { ...input, identity: normalizeFastPassIdentity(input.identity), destinationId: input.destinationId,
    destinationName: destination?.name ?? site.name, destinationGateId: destination?.gateId ?? null };
}
export async function fastPassHistory(userId: number, owner: TripOwner | null, before?: Date) {
  if (!owner) throw new FieldTripError("trip.owner_forbidden", 403);
  const rows = await db.select({ id: fieldTripsTable.id, siteId: fieldTripsTable.siteLocationId,
    site: siteLocationsTable.name, vehicle: assetsTable.name, startedAt: fieldTripsTable.startedAt,
    completedAt: fieldTripsTable.completedAt, fastPass: fieldTripsTable.fastPass,
    version: fieldTripsTable.version, presenceState: fieldTripsTable.presenceState,
    trackingState: fieldTripsTable.trackingState, checkInTime: siteVisitsTable.checkInTime,
    checkOutTime: siteVisitsTable.checkOutTime, visitId: siteVisitsTable.id })
    .from(fieldTripsTable).innerJoin(siteLocationsTable, eq(siteLocationsTable.id,fieldTripsTable.siteLocationId))
    .leftJoin(assetsTable,eq(assetsTable.id,fieldTripsTable.vehicleAssetId))
    .leftJoin(siteVisitsTable,eq(siteVisitsTable.id,fieldTripsTable.finalVisitId))
    .where(and(eq(fieldTripsTable.driverUserId,userId),eq(fieldTripsTable.ownerOrgType,owner.type),eq(fieldTripsTable.ownerOrgId,owner.id),
      isNotNull(fieldTripsTable.fastPass),before ? sql`${fieldTripsTable.startedAt} < ${before.toISOString()}::timestamptz` : undefined))
    .orderBy(desc(fieldTripsTable.startedAt),desc(fieldTripsTable.id)).limit(51);
  return { trips: rows.slice(0,50), before: rows.length>50 ? rows[49].startedAt.toISOString() : null };
}
export async function fastPassRoute(trip: FieldTripRecord, includeGeometry = true) {
  if (!trip.fastPass || !trip.lastReliablePoint) return null;
  const [site] = await db.select(siteFields).from(siteLocationsTable).where(eq(siteLocationsTable.id,trip.siteLocationId)).limit(1);
  if (!site) return null;
  const origin = trip.lastReliablePoint;
  const gates = await db.select().from(gateStationsTable)
    .where(and(eq(gateStationsTable.siteId, site.id), eq(gateStationsTable.active, true)));
  const preferredGate = trip.presenceState === "on_site" && !trip.fastPass.checkoutRequestedAt
    ? trip.fastPass.destinationGateId : trip.fastPass.clearance?.gateId;
  const outerGates = gates.filter(gate => !topology(gate)?.area && gate.latitude != null && gate.longitude != null);
  const gate = gates.find(candidate => candidate.id === preferredGate) ??
    outerGates.sort((left, right) => metersBetween(origin, { latitude: left.latitude!, longitude: left.longitude! }) -
      metersBetween(origin, { latitude: right.latitude!, longitude: right.longitude! }))[0];
  const destination = { latitude: gate?.latitude ?? site.latitude, longitude: gate?.longitude ?? site.longitude };
  if (Date.now() - origin.recordedAt.getTime() > ETA_WINDOW_MS) return { origin, destination, estimate: null };
  const result = await estimateMapboxDrivingRoute({origin,destination}, { includeGeometry, cacheTtlMs: COORDINATE_TTL_MS });
  return { origin, destination, estimate: result.ok ? result : null };
}
export async function updateFastPassEta(trip: FieldTripRecord) {
  const pass = trip.fastPass;
  if (!pass || trip.presenceState !== "en_route" || (pass.etaAt && Date.now() - Date.parse(pass.etaAt) < COORDINATE_TTL_MS)) return trip;
  const route = await fastPassRoute(trip,false);
  if (!route) return trip;
  const next = { ...pass, arrivalEtaMinutes: route.estimate?.durationMinutes ?? null, etaAt: new Date().toISOString() };
  const [saved] = await db.update(fieldTripsTable).set({ fastPass: next }).where(and(eq(fieldTripsTable.id,trip.id),eq(fieldTripsTable.version,trip.version))).returning({ id:fieldTripsTable.id });
  const window = fastPassNoticeWindow(next.arrivalEtaMinutes);
  if (saved && window) {
    await notifyGateSiteEvent(trip.siteLocationId, { type: "gate_handoff_ready", title: window === 10 ? "V/PASS incoming" : "V/PASS pre-check-in", body: `${next.identity.firstName} ${next.identity.lastName} · ${Math.ceil(next.arrivalEtaMinutes!)} minutes away`, link: `/gate?siteId=${trip.siteLocationId}`, dedupeKey: fastPassNoticeKey(trip.id, window) });
  }
  return saved ? { ...trip, fastPass: next } : await databaseFieldTripRepository.get(trip.id) ?? trip;
}
export async function listFastPassGateTraffic(session: SessionPayload, siteId: number) {
  await requireChangeOverAccess(pool,session,siteId);
  const rows = await db.select({ id:fieldTripsTable.id, fastPass:fieldTripsTable.fastPass,
    presenceState:fieldTripsTable.presenceState, recordedAt:fieldTripsTable.lastRecordedAt,
    latitude:fieldTripsTable.lastLatitude, longitude:fieldTripsTable.lastLongitude, visitId:fieldTripsTable.finalVisitId })
    .from(fieldTripsTable).where(and(eq(fieldTripsTable.siteLocationId,siteId),eq(fieldTripsTable.trackingState,"active"),
      isNotNull(fieldTripsTable.fastPass))).orderBy(desc(fieldTripsTable.updatedAt)).limit(150);
  return { trips: rows.flatMap(row => {
    const pass = row.fastPass as FastPassTripState;
    const fresh = !!row.recordedAt && Date.now()-row.recordedAt.getTime() <= ETA_WINDOW_MS;
    const etaFresh = !!pass.etaAt && Date.now()-Date.parse(pass.etaAt) <= ETA_WINDOW_MS;
    const pending = fresh && (Boolean(pass.clearance) || etaFresh && pass.arrivalEtaMinutes != null && pass.arrivalEtaMinutes<=10);
    if (row.presenceState === "en_route" && !pending) return [];
    return [{...row, fastPass: pass, latitude:fresh?row.latitude:null, longitude:fresh?row.longitude:null}];
  }) };
}
export async function changeFastPassClearance(session: SessionPayload, input: { tripId:string; siteId:number; gateId:string; identity?: FastPassTripInput["identity"] }) {
  const gate = await requireGateOperatingContext(session,input.siteId,input.gateId);
  const [station] = await db.select().from(gateStationsTable).where(and(eq(gateStationsTable.id,gate.stationId),eq(gateStationsTable.siteId,input.siteId),eq(gateStationsTable.active,true))).limit(1);
  if (!station || topology(station)?.area) throw new FieldTripError("trip.outer_gate_required",403);
  return db.transaction(async tx=>{
    const [trip] = await tx.select().from(fieldTripsTable).where(and(eq(fieldTripsTable.id,input.tripId),eq(fieldTripsTable.siteLocationId,input.siteId))).for("update").limit(1);
    if (!trip?.fastPass || trip.trackingState!=="active" || trip.presenceState!=="en_route") throw new FieldTripError("trip.arrival_no_longer_pending",409);
    const pass = trip.fastPass as FastPassTripState;
    if (!trip.lastRecordedAt || Date.now() - +trip.lastRecordedAt > ETA_WINDOW_MS ||
        (!pass.clearance && (!pass.etaAt || Date.now() - Date.parse(pass.etaAt) > ETA_WINDOW_MS ||
          pass.arrivalEtaMinutes == null || pass.arrivalEtaMinutes > 10))) {
      throw new FieldTripError("trip.arrival_no_longer_pending", 409);
    }
    const next = input.identity ? { ...pass, identity:normalizeFastPassIdentity(input.identity) }
      : { ...pass, clearance:{ gateId:gate.stationId,gateName:gate.gateName,approvedAt:new Date().toISOString(),approvedBy:session.userId! } };
    await tx.update(fieldTripsTable).set({fastPass:next,version:trip.version+1,updatedAt:new Date()}).where(eq(fieldTripsTable.id,trip.id));
    return next;
  });
}
/** The staffed gate remains authoritative when the driver needs manual service. */
export async function reconcileFastPassVisit(trip: FieldTripRecord): Promise<FieldTripRecord> {
  const pass = trip.fastPass;
  if (!pass || trip.trackingState !== "active") return trip;
  const [visit] = await db.select({ id: siteVisitsTable.id, checkoutAt: siteVisitsTable.checkOutTime,
    actorId: siteVisitsTable.recordedByUserId })
    .from(siteVisitsTable).where(trip.finalVisitId ? eq(siteVisitsTable.id, trip.finalVisitId) : and(
      eq(siteVisitsTable.siteLocationId, trip.siteLocationId),
      eq(siteVisitsTable.vehiclePlate, pass.identity.vehiclePlate),
      eq(siteVisitsTable.plateState, pass.identity.plateState),
      sql`lower(${siteVisitsTable.firstName}) = lower(${pass.identity.firstName})`,
      sql`lower(${siteVisitsTable.lastName}) = lower(${pass.identity.lastName})`,
      eq(siteVisitsTable.admissionStatus, "admitted"),
      isNotNull(siteVisitsTable.recordedByUserId),
      gte(siteVisitsTable.checkInTime, trip.startedAt),
    )).orderBy(desc(siteVisitsTable.checkInTime)).limit(1);
  if (!visit || (trip.finalVisitId && !visit.checkoutAt)) return trip;
  const [updated] = await db.update(fieldTripsTable).set({
    finalVisitId: visit.id, version: trip.version + 1, updatedAt: new Date(),
    presenceState: visit.checkoutAt ? "off_site" : "on_site",
    ...(visit.checkoutAt ? { trackingState: "completed", completedAt: visit.checkoutAt,
      completionReason: "supervisor_confirmed", completedByUserId: visit.actorId } : {}),
  }).where(and(eq(fieldTripsTable.id, trip.id), eq(fieldTripsTable.version, trip.version))).returning({ id: fieldTripsTable.id });
  if (!updated) return trip;
  return await databaseFieldTripRepository.get(trip.id) ?? trip;
}

export async function requestFastPassExit(trip: FieldTripRecord) {
  if (!trip.fastPass || trip.presenceState!=="on_site" || trip.trackingState!=="active") throw new FieldTripError("trip.not_on_site",409);
  if (trip.fastPass.checkoutRequestedAt) return trip;
  const fastPass = {...trip.fastPass,checkoutRequestedAt:new Date().toISOString()};
  const [result] = await db.update(fieldTripsTable).set({fastPass,version:trip.version+1,updatedAt:new Date()})
    .where(and(eq(fieldTripsTable.id,trip.id),eq(fieldTripsTable.version,trip.version))).returning({ version:fieldTripsTable.version });
  if (!result) throw new FieldTripError("trip.version_conflict");
  return {...trip,fastPass,version:result.version};
}





export async function assertFastPassRigOwner(owner: TripOwner, rigId: string) {
  const [rig] = await db.select({id:assetsTable.id}).from(assetsTable).where(and(eq(assetsTable.id,rigId),eq(assetsTable.responsibleOrgType,owner.type),eq(assetsTable.responsibleOrgId,owner.id),isNull(assetsTable.retiredAt))).limit(1);
  if (!rig) throw new FieldTripError("trip.vehicle_forbidden",403);
}
