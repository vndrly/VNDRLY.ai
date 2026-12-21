import { createHash, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { z } from "zod/v4";
import type { SessionPayload } from "../lib/session";
import { changeOverTransaction, ChangeOverError, startCreatedSiteComDuty } from "./gate-change-over";
import { ensureSiteComStartupTicket } from "./sitecom-startup-ticket";
export const SiteComStartupSchema=z.object({beginCheckIns:z.boolean().default(false),expectedActor:z.object({userId:z.number().int().positive(),vendorId:z.number().int().positive(),activeMembershipId:z.number().int().nullable()}).strict().optional(),operationId:z.uuid(),partnerId:z.number().int().positive(),name:z.string().trim().min(1).max(200),address:z.string().trim().max(500).default(""),latitude:z.number().finite().min(-90).max(90),longitude:z.number().finite().min(-180).max(180),gateName:z.string().trim().min(1).max(80)}).strict();
export async function createSiteComStartup(session:SessionPayload,raw:unknown){
 const input=SiteComStartupSchema.parse(raw);
 if(session.role!=="vendor"||!session.userId||!session.vendorId||session.managedSubcontractor)throw new ChangeOverError(403,"sitecom.forbidden","Vendor administrator access required");
 if(input.expectedActor&&(input.expectedActor.userId!==session.userId||input.expectedActor.vendorId!==session.vendorId||input.expectedActor.activeMembershipId!==(session.activeMembershipId??null)))throw new ChangeOverError(409,"sitecom.actor_changed","Startup actor or company changed");
 return changeOverTransaction(async c=>{
  const allowed=await c.query(`SELECT 1 FROM users u JOIN user_org_memberships m ON m.user_id=u.id AND m.org_type='vendor' AND m.vendor_id=$2 AND m.role='admin' JOIN partner_vendor_relationships r ON r.vendor_id=m.vendor_id AND r.partner_id=$3 AND r.status NOT IN ('revoked','restricted') WHERE u.id=$1 AND u.session_version=$4 AND u.suspended_at IS NULL AND ($5::int IS NULL OR m.id=$5) FOR SHARE OF u,m,r`,[session.userId,session.vendorId,input.partnerId,session.sv,session.activeMembershipId??null]);
  if(!allowed.rowCount)throw new ChangeOverError(403,"sitecom.forbidden","Current company administrator and connected partner required");
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`sitecom-startup:${session.userId}:${input.operationId}`]);
  const binding=createHash('sha256').update(JSON.stringify([session.userId,session.vendorId,session.activeMembershipId,session.sv,input])).digest('hex');
  const prior=(await c.query("SELECT result_json FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='sitecom.startup' AND operation_id=$2 FOR UPDATE",[session.userId,input.operationId])).rows[0];
  if(prior){if(prior.result_json.binding!==binding)throw new ChangeOverError(409,"sitecom.operation_changed","Startup operation changed");return prior.result_json.result;}
  const site=(await c.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code,site_radius_meters,source_type) VALUES($1,$2,$3,$4,$5,$6,500,'manual') RETURNING id",[input.partnerId,input.name,input.address,input.latitude,input.longitude,`SITE-${randomUUID().slice(0,8).toUpperCase()}`])).rows[0];
  const station=(await c.query("INSERT INTO gate_stations(site_id,name,latitude,longitude) VALUES($1,$2,$3,$4) RETURNING *",[site.id,input.gateName,input.latitude,input.longitude])).rows[0];
  const ticket=await ensureSiteComStartupTicket(c,session,station.id,site.id);
  const operatingGate=input.beginCheckIns ? await startCreatedSiteComDuty(c,session,station.id,Number(site.id),input.operationId) : undefined;
  const result={operatingGate,siteId:Number(site.id),stationId:station.id,ticketId:ticket.ticketId,station};
  await c.query("INSERT INTO work_hub_client_operations(user_id,command_kind,operation_id,owner_org_type,owner_org_id,result_json,applied_at) VALUES($1,'sitecom.startup',$2,'vendor',$3,$4::jsonb,now())",[session.userId,input.operationId,session.vendorId,JSON.stringify({binding,result})]);
  return result;
 });
}

export async function siteComStartupOptions(session:SessionPayload){
 if(session.role!=="vendor"||!session.userId||!session.vendorId||session.managedSubcontractor)throw new ChangeOverError(403,"sitecom.forbidden","Vendor administrator access required");
 const result=await pool.query(`SELECT DISTINCT p.id,p.name FROM users u JOIN user_org_memberships m ON m.user_id=u.id AND m.org_type='vendor' AND m.vendor_id=$2 AND m.role='admin' JOIN partner_vendor_relationships r ON r.vendor_id=m.vendor_id AND r.status NOT IN ('revoked','restricted') JOIN partners p ON p.id=r.partner_id WHERE u.id=$1 AND u.session_version=$3 AND u.suspended_at IS NULL AND ($4::int IS NULL OR m.id=$4) ORDER BY p.name,p.id`,[session.userId,session.vendorId,session.sv,session.activeMembershipId??null]);
 return {partners:result.rows};
}
