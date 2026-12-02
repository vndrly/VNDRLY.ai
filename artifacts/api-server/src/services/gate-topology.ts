import { getGateOperatingContext, requireGateOperatingContext } from "./gate-change-over";
import { pool } from '@workspace/db';
import { z } from 'zod';
import type { SessionPayload } from '../lib/session';
import { ChangeOverError, changeOverTransaction, requireChangeOverAccess, requireGateStationManagementAccess } from './gate-change-over';
import {gateTrafficScope} from './gate-links';
import {notifyGateCrossingException} from './gate-notification-events';

export const topologySchema = z.object({
  kind:z.enum(['independent','parallel','series']),
  area:z.string().trim().max(100).default(''),
  parentGateId:z.string().uuid().nullable().default(null),
  parallelGateId:z.string().uuid().nullable().default(null),
  boundaryCenter:z.literal('site').optional(),
  destinations:z.array(z.object({id:z.string().uuid(),name:z.string().trim().min(1).max(100),gateId:z.string().uuid().nullable(),latitude:z.number().min(-90).max(90).optional(),longitude:z.number().min(-180).max(180).optional(),active:z.boolean().optional()})).max(50).optional(),
  defaultDestinationId:z.string().uuid().nullable().optional(),
}).strict();
export type GateTopology = z.infer<typeof topologySchema>;
export type GateMovement = {operationId:string;kind:'enter'|'leave'|'route'|'site_exit'|'edit'|'undo_site_exit';gateId:string;gateName:string;area:string;destinationGateId:string|null;destination:string;at:string;actorId:number;actorName?:string;note?:string;destinationId?:string;reversesOperationId?:string;changes?:Record<string,unknown>};
const fail=(status:number,message:string):never=>{throw new ChangeOverError(status,'gate_topology.rejected',message);};
export function operativeGateMovements(history: GateMovement[]) {
  const reversed = new Set(history.filter(item => item.kind === "undo_site_exit").map(item => item.reversesOperationId));
  return history.filter(item => item.kind !== "edit" && item.kind !== "undo_site_exit" && !reversed.has(item.operationId));
}
export function movementPresence(movements:GateMovement[], entryGateId:string|null, closed:boolean) {
  movements = operativeGateMovements(movements);
  const last=movements.at(-1);
  let currentGateId=entryGateId, lastConfirmedGateId=entryGateId, lastConfirmedLocation='Property entrance';
  for(const movement of movements){
    if(movement.kind==='enter') {currentGateId=movement.gateId;lastConfirmedGateId=movement.gateId;lastConfirmedLocation=movement.area||movement.gateName;}
    else if(movement.kind==='leave'||movement.kind==='site_exit') {currentGateId=null;lastConfirmedGateId=movement.gateId;lastConfirmedLocation=movement.kind==='site_exit'?'Exited property':`Departed ${movement.area||movement.gateName}`;}
  }
  const expectedGateId=closed?null:last?.destinationGateId??null;
  const expectedSiteExit=!closed&&last?.destination==='site_exit';
  const intendedDestination=closed?null:last?.destination==='remain'?null:last?.destination??null;
  return {currentGateId:closed?null:currentGateId,lastConfirmedGateId,lastConfirmedLocation,expectedGateId,expectedSiteExit,intendedDestination,
    label:closed?'Departed site':last?.kind==='enter'?(last.area?`Inside ${last.area}`:`Checked in at ${last.gateName}`):expectedSiteExit?`On Site · Awaiting outer checkout`:expectedGateId?'On Site · Awaiting inner arrival':last?'On site · Outside secure areas':'On site'};
}

/** The sole configured child is the default; explicit destination lists also allow ungated places. */
export function gateDestinations(gates:Array<{id:string;name:string;active?:boolean;topology?:GateTopology|null}>,gateId:string) {
  const shared = new Set([gateId]);
  for (let size = 0; size !== shared.size;) {
    size = shared.size;
    for (const gate of gates) {
      const peer = gate.topology?.parallelGateId;
      if (peer && (shared.has(gate.id) || shared.has(peer))) { shared.add(gate.id); shared.add(peer); }
    }
  }
  const destinations = new Map<string, {id:string;name:string;gateId:string|null}>();
  for (const gate of gates) {
    if (gate.active === false) continue;
    if (shared.has(gate.id)) for (const item of gate.topology?.destinations ?? []) if (item.active !== false) destinations.set(item.id, item);
    if (gate.topology?.kind === "series" && shared.has(gate.topology.parentGateId ?? "")) {
      const named = [...destinations.values()].some(item => item.gateId === gate.id);
      if (!named) destinations.set(gate.id, { id: gate.id, name: gate.topology.area || gate.name, gateId: gate.id });
    }
  }
  const ordered = [...destinations.values()];
  return ordered.filter(item => item.id !== item.gateId || !ordered.some(other => other.id !== item.id && other.gateId === item.gateId));
}
export function resolveGateDestination(gates:Parameters<typeof gateDestinations>[0],gateId:string,destinationId?:string) {
  const choices=gateDestinations(gates,gateId),configured=gates.find(g=>g.id===gateId)?.topology?.defaultDestinationId;
  const id=destinationId??configured??(choices.length===1?choices[0].id:undefined);
  if(!id)return null;
  const destination=choices.find(d=>d.id===id);
  if(!destination)return fail(400,'Choose a configured destination at this gate.');
  if(destination.gateId&&!gates.some(g=>g.id===destination.gateId&&g.active!==false))fail(400,'Destination gate unavailable at this site.');
  return destination;
}
export function confirmedSecureArea(history:GateMovement[]) {
  let area='';
  for(const movement of operativeGateMovements(history)) {if(movement.kind==='enter')area=movement.area;else if(movement.kind==='leave'||movement.kind==='site_exit')area='';}
  return area;
}
/** Record the observed outer departure, retaining the unknown time of the missed inner crossing. */
export function siteDepartureMovements(history:GateMovement[],gate:{id:string;name:string},actorId:number,at=new Date().toISOString()) {
  const area=confirmedSecureArea(history);
  const exception=area?'Inner secure-area checkout missed; departure established at outer gate; actual inner departure time unknown':null;
  const base={gateId:gate.id,gateName:gate.name,destinationGateId:null,destination:'remain',at,actorId};
  const movements:GateMovement[]=[];
  if(exception)movements.push({...base,operationId:crypto.randomUUID(),kind:'leave',area,note:exception,changes:{actualDepartureTimeUnknown:true}});
  movements.push({...base,operationId:crypto.randomUUID(),kind:'site_exit',area:'',...(!area&&operativeGateMovements(history).at(-1)?.destinationGateId?{note:'Exited before inner arrival'}:{})});
  return {movements,exception};
}
export function validateGateTopology(gates:Array<{id:string;topology?:GateTopology|null}>,gateId:string,topology:GateTopology) {
  const byId=new Map(gates.map(g=>[g.id,g]));
  let value={...topology};
  if(value.kind==='parallel') {
    const peer=byId.get(value.parallelGateId??'');
    if(!peer||peer.id===gateId)return fail(400,'Choose another entrance at this site.');
    value={...value,area:peer.topology?.area??'',parentGateId:peer.topology?.parentGateId??null};
  } else if(value.kind==='series') {
    if(!value.area)fail(400,'Name the secure area.');
    if(!value.parentGateId||!byId.has(value.parentGateId))fail(400,'Choose the gate people pass through first.');
  } else value={...value,area:'',parentGateId:null,parallelGateId:null};
  if(value.destinations){
    if(new Set(value.destinations.map(d=>d.id)).size!==value.destinations.length)fail(400,'Destination IDs must be unique.');
    for(const d of value.destinations)if(d.gateId&&(!byId.has(d.gateId)||d.gateId===gateId))fail(400,'Choose another gate at this site for the destination.');
    if(value.defaultDestinationId&&!value.destinations.some(d=>d.id===value.defaultDestinationId))fail(400,'Choose a configured default destination.');
  }
  const seen=new Set([gateId]);let parent=value.parentGateId;
  while(parent){if(seen.has(parent))fail(400,'A gate cannot be upstream of itself.');seen.add(parent);parent=byId.get(parent)?.topology?.parentGateId??null;}
  return value;
}
async function readAuthorizedGateTopology(session:SessionPayload,siteId:number,access:Awaited<ReturnType<typeof requireChangeOverAccess>>) {
  const [gates, canManage] = await Promise.all([
    pool.query('SELECT id,name,site_id AS "siteId",latitude,longitude,active,version,topology FROM gate_stations WHERE site_id=$1 ORDER BY name',[siteId]).then(result => result.rows),
    requireGateStationManagementAccess(pool,session,siteId,access).then(() => true, error => {
      if (!(error instanceof ChangeOverError) || error.status !== 403) throw error;
      return false;
    }),
  ]);
  return {gates,canManage};
}
export async function readGateTopology(session:SessionPayload,siteId:number) {
  const access = await requireChangeOverAccess(pool,session,siteId);
  return readAuthorizedGateTopology(session,siteId,access);
}
export async function saveGateTopology(session:SessionPayload,siteId:number,gateId:string,topology:GateTopology,expectedVersion:number) {
  if(session.publicDemo||session.realm==='demo')fail(403,'This session is read only.');
  return changeOverTransaction(async c=>{
    await requireGateStationManagementAccess(c,session,siteId);
    // Serialize hierarchy edits so concurrent saves cannot create a cycle.
    await c.query('SELECT pg_advisory_xact_lock($1)',[siteId]);
    const gates=(await c.query('SELECT id,topology FROM gate_stations WHERE site_id=$1',[siteId])).rows;
    if(!gates.some(g=>g.id===gateId))fail(404,'Gate not found at this site.');
    const value=validateGateTopology(gates,gateId,topology);
    const row=(await c.query('UPDATE gate_stations SET topology=$3,version=version+1 WHERE id=$1 AND site_id=$2 AND version=$4 RETURNING *',[gateId,siteId,JSON.stringify(value),expectedVersion])).rows[0];
    if(!row)fail(409,'This gate changed. Refresh its details and try again.');
    return row;
  });
}
export async function readGateMovements(session:SessionPayload,siteId:number,stationId?:string) {
  const access = await requireChangeOverAccess(pool,session,siteId);
  // Topology administration and recording a crossing are different permissions.
  const operating = getGateOperatingContext(session);
  const scopeRead = stationId
    ? gateTrafficScope(pool,session,siteId,stationId,true)
    : operating.then(({ operatingGate }) => operatingGate?.siteId === siteId
      ? gateTrafficScope(pool,session,siteId,operatingGate.stationId,true)
      : null);
  const visitsRead = scopeRead.then(async scope => (await pool.query(`SELECT id,first_name AS "firstName",last_name AS "lastName",company,vehicle_plate AS "vehiclePlate",plate_state AS "plateState",gate_station_id AS "entryGateId",check_in_time AS "checkInTime",check_out_time AS "checkOutTime",gate_movements AS movements,reconciliation_state AS "reconciliationState",conflict_reason AS "conflictReason" FROM site_visits WHERE site_location_id=ANY($1::int[]) AND ($2::text[] IS NULL OR coalesce(gate_station_id::text,check_in_gps_evidence->>'gateStationId')=ANY($2) OR check_out_gps_evidence->>'gateStationId'=ANY($2) OR EXISTS(SELECT 1 FROM jsonb_array_elements(gate_movements) m WHERE m->>'gateId'=ANY($2)) OR ($3::boolean AND gate_station_id IS NULL AND check_in_gps_evidence->>'gateStationId' IS NULL AND gate_movements='[]'::jsonb)) AND admission_status IS DISTINCT FROM 'pending' AND admission_status IS DISTINCT FROM 'denied' AND reconciliation_state IS DISTINCT FROM 'confirmed_off_site' AND (check_out_time IS NULL OR check_out_time>now()-interval '30 days') ORDER BY check_in_time DESC`,[scope?.siteIds??[siteId],scope?.stationIds??null,scope?.includeUnassigned??false])).rows);
  const [topology, { operatingGate }, scope, visits] = await Promise.all([
    readAuthorizedGateTopology(session,siteId,access),
    operating,
    scopeRead,
    visitsRead,
  ]);
  const movementGateIds:string[]=[];
  if(operatingGate?.siteId===siteId&&topology.gates.some(gate=>gate.active&&gate.id===operatingGate.stationId))movementGateIds.push(operatingGate.stationId);
  const actorIds=[...new Set(visits.flatMap(v=>(v.movements as GateMovement[]).map(m=>m.actorId)))];
  const actors=actorIds.length?(await pool.query('SELECT id,display_name FROM users WHERE id=ANY($1::int[])',[actorIds])).rows:[];
  const names=new Map(actors.map(a=>[a.id,a.display_name]));
  return {...topology,...(scope?{gates:scope.gates}:{}),movementGateIds,visits:visits.map(v=>({...v,movements:v.movements.map((m:GateMovement)=>({...m,actorName:names.get(m.actorId)??`User #${m.actorId}`})),presence:movementPresence(v.movements,v.entryGateId,!!v.checkOutTime)}))};
}
export const movementSchema=z.object({siteId:z.number().int().positive(),gateId:z.string().uuid(),visitId:z.number().int().positive(),operationId:z.string().uuid(),kind:z.enum(['enter','leave','route','site_exit']),destinationGateId:z.string().uuid().nullable().optional(),destination:z.enum(['site_exit','remain']).optional(),destinationId:z.string().uuid().optional()}).strict();
export async function recordGateMovement(session:SessionPayload,input:z.infer<typeof movementSchema>) {
  if(session.publicDemo||session.realm==='demo')fail(403,'This session is read only.');
  const result=await changeOverTransaction(async c=>{
    await requireChangeOverAccess(c,session,input.siteId,{stationId:input.gateId});
    await requireGateOperatingContext(session,input.siteId,input.gateId,c);
    const gate=(await c.query('SELECT id,name,topology FROM gate_stations WHERE id=$1 AND site_id=$2 AND active=true',[input.gateId,input.siteId])).rows[0];
    if(!gate)fail(404,'Gate unavailable at this site.');
    const scope=await gateTrafficScope(c,session,input.siteId,input.gateId,true);
    const visit=(await c.query('SELECT id,gate_station_id,gate_movements,check_out_time FROM site_visits WHERE id=$1 AND site_location_id=ANY($2::int[]) FOR UPDATE',[input.visitId,scope.siteIds])).rows[0];
    if(!visit)fail(404,'Visit unavailable at this site.');
    const history:GateMovement[]=visit.gate_movements??[];
    if(!scope.stationIds.includes(visit.gate_station_id)&&!history.some(m=>scope.stationIds.includes(m.gateId))&&!(scope.includeUnassigned&&!visit.gate_station_id&&!history.length))fail(404,'Visit unavailable at this gate.');
    const prior=history.find(m=>m.operationId===input.operationId);
    if(prior){
      if(prior.gateId!==input.gateId||prior.kind!==input.kind||(prior.destinationId??null)!==(input.destinationId??null)||(!input.destinationId&&(prior.destinationGateId!==(input.destinationGateId??null)||(!input.destinationGateId&&prior.destination!==(input.kind==='enter'?'remain':input.destination??'remain')))))fail(409,'This movement was already saved with different details.');
      return {movement:prior};
    }
    if(visit.check_out_time)fail(409,'This site visit has already ended.');
    if(input.kind==='enter'&&!gate.topology?.area)fail(400,'Use property check-in at an outer gate.');
    const area=confirmedSecureArea(history);
    if(area&&(input.kind==='route'||input.kind==='enter'))fail(409,'Record checkout from the confirmed secure area before routing elsewhere.');
    if(input.kind==='leave'&&(!gate.topology?.area||(area&&area!==gate.topology?.area)))fail(409,'This vehicle is confirmed in a different secure area. Refresh the queue.');
    const exception=input.kind==='leave'&&!area?'Inner secure-area check-in missed; departure observed at this gate; actual entry time unknown':null;
    let destinationGateId=input.destinationGateId??null;
    let destination:string=input.destination??'remain';
    if(input.destinationId){
      const gates=(await c.query('SELECT id,name,active,topology FROM gate_stations WHERE site_id=$1',[input.siteId])).rows;
      const routingGateId=gate.topology?.parentGateId??(gates.some(g=>g.id===visit.gate_station_id)?visit.gate_station_id:gate.id);
      const target=resolveGateDestination(gates,routingGateId,input.destinationId);
      if(target){destinationGateId=target.gateId;destination=target.name;}
    }
    if(input.kind==='enter'){destinationGateId=null;destination='remain';}
    if(input.kind==='site_exit')fail(400,'Record site departure with the site check-out control.');
    if(destinationGateId){const target=(await c.query('SELECT name FROM gate_stations WHERE id=$1 AND site_id=$2 AND active=true',[destinationGateId,input.siteId])).rows[0];if(!target)fail(400,'Choose an active destination at this site.');destination=target.name;}
    const movement:GateMovement={operationId:input.operationId,kind:input.kind,gateId:gate.id,gateName:gate.name,area:gate.topology?.area??'',destinationGateId,destination,at:new Date().toISOString(),actorId:session.userId!,...(input.destinationId?{destinationId:input.destinationId}:{})};
    const additions:GateMovement[]=exception?[{...movement,operationId:crypto.randomUUID(),kind:'enter',destination:'remain',destinationGateId:null,note:'Missing inner entry; actual entry time unknown. Recorded when departure observed.',changes:{actualEntryTimeUnknown:true}},{...movement,note:exception}]:[movement];
    await c.query(`UPDATE site_visits SET gate_movements=gate_movements || $2::jsonb${exception?",reconciliation_state='needs_review',conflict_reason=concat_ws(E'\\n',nullif(conflict_reason,''),$3::text)":''} WHERE id=$1`,[visit.id,JSON.stringify(additions),...(exception?[exception]:[])]);
    return {movement:additions.at(-1)!,warning:exception,exception};
  });
  if('exception' in result&&result.exception)await notifyGateCrossingException(input.siteId,input.gateId,input.visitId,input.operationId,result.exception);
  return result;
}
