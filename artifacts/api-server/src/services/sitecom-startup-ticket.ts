import type { PoolClient } from "pg";
import {drizzle} from "drizzle-orm/node-postgres";
import type {SessionPayload} from "../lib/session";
import {createTicketWithHistory} from "../lib/create-ticket";
import {gateTrafficScope} from "./gate-links";

const serviceName="SiteCom — Gate Setup and Watch";
export const siteComTicketKey=(stationId:string)=>`sitecom-post:${stationId}`;
/** Number and operational continuity are independent of rates and partner paperwork.
 * Caller has authorized this gate and holds its transaction lock. No price or approval is invented. */
export async function ensureSiteComStartupTicket(client:PoolClient,session:SessionPayload,stationId:string,siteId:number,workTypeId?:number,job?:{id:number;canonical_service_id:number|null;vendor_capability_id:number|null;vendor_partner_service_offer_id:number|null}) {
 if(!session.vendorId||!session.userId)throw new Error("A responsible vendor is required for the SiteCom ticket.");
 const scope=await gateTrafficScope(client,session,siteId,stationId,true);
 const shared=Boolean(scope.groupId)||scope.stationIds.length>1;
 const scopeId=shared ? scope.groupId??[...scope.stationIds].sort()[0] : stationId;
 await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`sitecom-ticket:${session.vendorId}:${scopeId}`]);
 const relationship=(await client.query(`SELECT r.status FROM partner_vendor_relationships r JOIN site_locations s ON s.partner_id=r.partner_id WHERE s.id=$1 AND r.vendor_id=$2 FOR SHARE OF r`,[siteId,session.vendorId])).rows[0];
 if(["revoked","restricted"].includes(relationship?.status))throw new Error("Commercial authority for this partner has been revoked or restricted.");
 const key=siteComTicketKey(scopeId);
 // Explicit topology/site links share their existing operational ticket. Merely
 // being on the same site does not merge independent gate tickets.
 const keys=[...new Set([key,...(shared?scope.stationIds.map(siteComTicketKey):[])])];
 const prior=(await client.query(`SELECT id,work_type_id FROM tickets WHERE vendor_id=$1 AND site_location_id=ANY($2::int[]) AND EXISTS(SELECT 1 FROM unnest($3::text[]) candidate(key) WHERE engagement_ticket_key=candidate.key OR engagement_ticket_key LIKE candidate.key||':%') AND closed_at IS NULL AND status NOT IN ('cancelled','denied','completed','approved','awaiting_payment','funds_dispersed') ORDER BY id LIMIT 1 FOR UPDATE`,[session.vendorId,shared?scope.siteIds:[siteId],keys])).rows[0];
 if(prior)return {ticketId:Number(prior.id),workTypeId:Number(prior.work_type_id)};
 let serviceId=workTypeId;
 if(!serviceId){
  const assigned=(await client.query("SELECT DISTINCT a.work_type_id FROM site_work_assignments a JOIN vendor_work_types v ON v.vendor_id=a.vendor_id AND v.work_type_id=a.work_type_id WHERE a.vendor_id=$1 AND a.site_location_id=$2 AND a.is_gate_contractor=true",[session.vendorId,siteId])).rows;
  if(assigned.length===1)serviceId=Number(assigned[0].work_type_id);
 }
 if(!serviceId){
  await client.query("INSERT INTO work_types(name,category,description) VALUES($1,'Site Security','Gate setup and continuous watch; commercial terms and partner review follow operational startup.') ON CONFLICT DO NOTHING",[serviceName]);
  const service=(await client.query("SELECT id FROM work_types WHERE lower(btrim(name))=lower($1) AND partner_id IS NULL",[serviceName])).rows[0];
  if(!service)throw new Error("SiteCom startup service could not be recorded.");
  serviceId=Number(service.id);
 }
 await client.query("INSERT INTO vendor_work_types(vendor_id,work_type_id,notes) VALUES($1,$2,'SiteCom startup; pricing and partner paperwork pending.') ON CONFLICT(vendor_id,work_type_id) DO NOTHING",[session.vendorId,serviceId]);
 await client.query("INSERT INTO site_work_assignments(site_location_id,vendor_id,work_type_id,is_gate_contractor) VALUES($1,$2,$3,true) ON CONFLICT(vendor_id,work_type_id,site_location_id) DO UPDATE SET is_gate_contractor=true",[siteId,session.vendorId,serviceId]);
 // Attribute the initial watch to its actual worker without inventing GPS attendance.
 const worker=(await client.query(`SELECT p.id FROM vendor_people p JOIN user_org_memberships m ON m.vendor_people_id=p.id
 WHERE m.user_id=$1 AND m.vendor_id=$2 AND m.org_type='vendor' AND ($3::int IS NULL OR m.id=$3)
 AND p.user_id=m.user_id AND p.vendor_id=m.vendor_id AND p.is_active=true AND p.deleted_at IS NULL
 ORDER BY p.id LIMIT 1 FOR SHARE OF p,m`,[session.userId,session.vendorId,session.activeMembershipId??null])).rows[0];
 const ticket=await createTicketWithHistory(drizzle(client),{vendorId:session.vendorId,siteLocationId:siteId,workTypeId:serviceId,engagementTicketKey:key,...(job?{engagementJobOfferId:job.id,canonicalServiceId:job.canonical_service_id,vendorCapabilityId:job.vendor_capability_id,vendorPartnerServiceOfferId:job.vendor_partner_service_offer_id}:{}),fieldEmployeeId:worker?.id??null,status:"initiated",intakeChannel:"vendor_field_self_service",createdById:session.userId,description:"SiteCom gate setup and continuous watch",notes:"Operational startup. Partner approval and commercial paperwork pending. Keep this ticket across watches until the administrator closes the billing period."},{userId:session.userId,role:session.role??null,reason:`sitecom_startup_pending_paperwork:${stationId}`});
 await client.query("UPDATE tickets SET engagement_ticket_key=$2 WHERE id=$1",[ticket.id,`${key}:${ticket.id}`]);
 return {ticketId:ticket.id,workTypeId:serviceId};
}
/** Vendor administrators may mobilize at an existing connected partner site before a Gate assignment is approved. */
export async function canMobilizeSiteCom(client:Pick<PoolClient,"query">,session:SessionPayload,siteId:number) {
 if(session.managedSubcontractor||!session.vendorId||!session.userId||session.role!=="vendor")return false;
 const result=await client.query(`SELECT 1 FROM users u JOIN user_org_memberships m ON m.user_id=u.id AND m.org_type='vendor' AND m.vendor_id=$2 AND m.role='admin'
 JOIN site_locations s ON s.id=$3 AND s.is_active IS DISTINCT FROM false AND s.hidden IS DISTINCT FROM true
 JOIN partner_vendor_relationships r ON r.partner_id=s.partner_id AND r.vendor_id=m.vendor_id AND r.status NOT IN ('revoked','restricted')
 WHERE u.id=$1 AND u.session_version=$4 AND u.suspended_at IS NULL AND ($5::int IS NULL OR m.id=$5) LIMIT 1`,[session.userId,session.vendorId,siteId,session.sv,session.activeMembershipId??null]);
 return Boolean(result.rowCount);
}
