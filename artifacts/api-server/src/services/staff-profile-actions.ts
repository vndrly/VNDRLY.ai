import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { vendorPeopleTable } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import type { SessionPayload } from "../lib/session";
import { prepareAccessReplacement } from "../lib/vendor-person-access-management";
import { legacyOperationalRoles, projectLegacyVendorRole } from "../lib/vendor-person-access";
import { changeOverTransaction } from "./gate-change-over";
import { STAFF_PROFILE_ARGUMENTS, STAFF_PROFILE_FIELDS, STAFF_PROFILE_QUERY } from "../assistant/staff-profile-tools";
import { z } from "zod/v4";
export class StaffProfileActionError extends Error { constructor(public code:string,public status=409){super(code);} }
function fail(code:string,status=409):never {throw new StaffProfileActionError(`staff_profile.${code}`,status);}
export function staffProfileFingerprint(value:unknown){return createHash("sha256").update(JSON.stringify(value)).digest("hex");}
async function requireOffice(c:PoolClient,s:SessionPayload,vendorId:number){
 if(s.role==="admin"&&!s.publicDemo&&s.realm!=="demo"&&!s.managedSubcontractor&&s.userId&&s.sv!==undefined){
  const admin=(await c.query(`SELECT id FROM users WHERE id=$1 AND role='admin' AND session_version=$2 AND suspended_at IS NULL AND must_change_password IS DISTINCT FROM true FOR SHARE`,[s.userId,s.sv])).rows[0];
  if(!admin)fail("platform_admin_required",403);return;
 }
 if(s.publicDemo || s.realm==="demo" || s.managedSubcontractor || s.role!=="vendor" || s.vendorId!==vendorId || !s.vendorId || !s.userId || !s.activeMembershipId || s.sv===undefined)fail("current_company_office_required",403);
 const rows=(await c.query(`SELECT m.id FROM user_org_memberships m JOIN users u ON u.id=m.user_id AND u.session_version=$4 AND u.suspended_at IS NULL AND u.must_change_password IS DISTINCT FROM true WHERE m.id=$1 AND m.user_id=$2 AND m.vendor_id=$3 AND m.org_type='vendor' AND u.active_membership_id=m.id AND m.role=$5 AND (m.role='admin' OR EXISTS(SELECT 1 FROM vendor_people p WHERE p.user_id=m.user_id AND p.vendor_id=m.vendor_id AND p.is_active=true AND p.deleted_at IS NULL AND p.vendor_role IN ('office','both'))) FOR SHARE OF m,u`,[s.activeMembershipId,s.userId,s.vendorId,s.sv,s.membershipRole])).rows;
 if(!rows.length)fail("current_company_office_required",403);
 if(s.membershipRole!=="admin"){
  const office=(await c.query(`SELECT id FROM vendor_people WHERE user_id=$1 AND vendor_id=$2 AND is_active=true AND deleted_at IS NULL AND vendor_role IN ('office','both') FOR SHARE`,[s.userId,vendorId])).rows[0];
  if(!office)fail("current_company_office_required",403);
 }
}
async function siteIds(c:PoolClient,vendorId:number){return [...new Set<number>((await c.query(`SELECT s.id FROM site_work_assignments a JOIN site_locations s ON s.id=a.site_location_id JOIN partner_vendor_relationships r ON r.partner_id=s.partner_id AND r.vendor_id=a.vendor_id AND r.status='approved' WHERE a.vendor_id=$1 AND s.is_active=true AND s.hidden=false ORDER BY s.id FOR SHARE OF a,s,r`,[vendorId])).rows.map(r=>Number(r.id)))];}
const profileSelection=`id, vendor_id AS "vendorId", user_id AS "userId", vendor_role AS "vendorRole", first_name AS "firstName", last_name AS "lastName", email, phone, job_title AS "jobTitle", photo_url AS "photoUrl", roles`;
async function snapshot(c:PoolClient,session:SessionPayload,vendorId:number,profileId:number|null,lock=false){
 // Match the nullable no-membership context returned by /auth/me for platform admins.
 const actor={userId:session.userId,vendorId,activeMembershipId:session.activeMembershipId??null,sessionVersion:session.sv,membershipRole:session.membershipRole??null,role:session.role};
 const authorizedSiteIds=await siteIds(c,vendorId);
 if(profileId===null){const baseline={profileId:null,vendorId,profile:null,access:null,authorizedSiteIds,actor};return {...baseline,fingerprint:staffProfileFingerprint(baseline)};}
 const profile=(await c.query(`SELECT ${profileSelection} FROM vendor_people WHERE id=$1 AND vendor_id=$2 AND deleted_at IS NULL${lock?' FOR UPDATE':''}`,[profileId,vendorId])).rows[0];
 if(!profile)fail("profile_not_found",404);
 const membership=profile.userId?(await c.query(`SELECT id,role FROM user_org_memberships WHERE user_id=$1 AND vendor_id=$2 AND org_type='vendor' ORDER BY id FOR SHARE`,[profile.userId,vendorId])).rows:[];
 const roles=(await c.query(`SELECT role,is_active AS active FROM vendor_person_operational_roles WHERE vendor_people_id=$1 ORDER BY role`,[profileId])).rows;
 const sites=(await c.query(`SELECT site_location_id AS id,is_active AS active FROM vendor_person_site_access WHERE vendor_people_id=$1 ORDER BY site_location_id`,[profileId])).rows;
 const isAdmin=membership.some(r=>r.role==='admin');
 const baseline={profileId,vendorId,profile,access:{isAdmin,operationalRoles:roles.some(r=>r.active)?roles.filter(r=>r.active).map(r=>r.role):legacyOperationalRoles(profile.vendorRole),siteLocationIds:isAdmin?[]:sites.filter(r=>r.active).map(r=>Number(r.id)),siteAccessMode:isAdmin?'all_authorized':'selected'},authorizedSiteIds,membership,actor};
 return {...baseline,fingerprint:staffProfileFingerprint(baseline)};
}
export async function readStaffProfiles(session:SessionPayload,raw:unknown,targetVendorId=session.vendorId){
 const vendorId=z.number().int().positive().parse(targetVendorId);
 const input=STAFF_PROFILE_QUERY.parse(raw);
 return changeOverTransaction(async c=>{
  await requireOffice(c,session,vendorId);
  if(input.vendorId!==undefined&&input.vendorId!==vendorId)fail("target_company_changed",403);
  if(input.operationId){const receipt=(await c.query(`SELECT result_json FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='staff_profile.save' AND operation_id=$2 AND owner_org_type='vendor' AND owner_org_id=$3`,[session.userId,input.operationId,vendorId])).rows[0]?.result_json;
   if(!receipt)return {ok:false,operationId:input.operationId,status:'not_recorded',message:'No committed receipt found. Reuse the original approved action; never create a new operation to retry.'};
   if(receipt.binding!==staffProfileFingerprint([session.userId,vendorId,session.activeMembershipId,session.sv,session.membershipRole,session.role]))fail('receipt_account_changed',403);
   return {ok:true,operationId:input.operationId,status:'committed',result:receipt.result,current:await snapshot(c,session,vendorId,receipt.result.profileId)};
  }
  if(input.profileId!==undefined)return {ok:true,...await snapshot(c,session,vendorId,input.profileId)};
  const profiles=(await c.query(`SELECT ${profileSelection} FROM vendor_people WHERE vendor_id=$1 AND deleted_at IS NULL AND id>$2 ORDER BY id LIMIT 51`,[vendorId,input.after??0])).rows;
  return {ok:true,profiles:profiles.slice(0,50),hasMore:profiles.length>50,nextAfter:profiles.length>50?profiles[49].id:null,message:'Read the exact profileId before editing, or profileId null before creating. No account enrollment or invitation occurs.'};
 });
}
export async function saveStaffProfile(session:SessionPayload,raw:unknown,targetVendorId=session.vendorId){
 const vendorId=z.number().int().positive().parse(targetVendorId);
 const input=STAFF_PROFILE_ARGUMENTS.extend({operationId:z.uuid()}).parse(raw);
 return changeOverTransaction(async c=>{
  await requireOffice(c,session,vendorId);
  if(input.vendorId!==undefined&&input.vendorId!==vendorId)fail("target_company_changed",403);
  await c.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[`staff_profile:${session.userId}:${input.operationId}`]);
  const binding=staffProfileFingerprint([session.userId,vendorId,session.activeMembershipId,session.sv,session.membershipRole,session.role]);
  const commandHash=staffProfileFingerprint(input);
  const receipt=(await c.query(`SELECT owner_org_id,result_json FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='staff_profile.save' AND operation_id=$2 FOR UPDATE`,[session.userId,input.operationId])).rows[0];
  if(receipt){if(receipt.owner_org_id!==vendorId || receipt.result_json?.binding!==binding || receipt.result_json?.commandHash!==commandHash)fail('operation_binding_changed');return {...receipt.result_json.result,replayed:true,current:await snapshot(c,session,vendorId,receipt.result_json.result.profileId)};}
  // Lock the existing profile before comparing its complete baseline; new creates
  // are serialized by their durable operation identity, never by email guessing.
  const before=await snapshot(c,session,vendorId,input.profileId,true);
  if(before.fingerprint!==input.expectedFingerprint)fail('stale_review_read_again');
  const isAdmin=before.access?.isAdmin??false;
  // Empty non-admin access would project legacy office permission. Refuse that
  // implicit grant; an administrator profile retains its membership authority.
  if(!isAdmin&&input.access.operationalRoles.length===0)fail("explicit_operational_role_required",400);
  let access:ReturnType<typeof prepareAccessReplacement>;
  try{access=prepareAccessReplacement(input.access,{isAdmin,authorizedSiteIds:before.authorizedSiteIds});}catch{fail("site_access_not_authorized",400);}
  const profile=STAFF_PROFILE_FIELDS.parse(input.profile);
  const tx=drizzle(c);
  const vendorRole=projectLegacyVendorRole(access.operationalRoles)??'office';
  const [saved]=input.profileId===null
   ?await tx.insert(vendorPeopleTable).values({...profile,vendorId,vendorRole}).returning({id:vendorPeopleTable.id})
   :await tx.update(vendorPeopleTable).set({...profile,profilePendingReviewAt:null,...(!isAdmin?{vendorRole}:{})}).where(and(eq(vendorPeopleTable.id,input.profileId),eq(vendorPeopleTable.vendorId,vendorId))).returning({id:vendorPeopleTable.id});
  const id=saved.id;
  for(const role of access.operationalRoles)await c.query(`INSERT INTO vendor_person_operational_roles(vendor_people_id,role,is_active,granted_by_user_id) VALUES($1,$2,true,$3) ON CONFLICT(vendor_people_id,role) DO UPDATE SET is_active=true,granted_by_user_id=$3,updated_at=now()`,[id,role,session.userId]);
  await c.query(`UPDATE vendor_person_operational_roles SET is_active=false,updated_at=now() WHERE vendor_people_id=$1 AND NOT(role=ANY($2::text[]))`,[id,access.operationalRoles]);
  for(const siteId of access.siteLocationIds)await c.query(`INSERT INTO vendor_person_site_access(vendor_people_id,site_location_id,is_active,granted_by_user_id) VALUES($1,$2,true,$3) ON CONFLICT(vendor_people_id,site_location_id) DO UPDATE SET is_active=true,granted_by_user_id=$3,updated_at=now()`,[id,siteId,session.userId]);
  await c.query(`UPDATE vendor_person_site_access SET is_active=false,updated_at=now() WHERE vendor_people_id=$1 AND NOT(site_location_id=ANY($2::int[]))`,[id,access.siteLocationIds]);
  const current=await snapshot(c,session,vendorId,id);
  const result={ok:true,status:'committed',operationId:input.operationId,profileId:id,current,accountCreated:false,invitationSent:false,message:'Staff profile and access saved and read back. No login account or invitation was created.'};
  await c.query(`INSERT INTO work_hub_client_operations(user_id,command_kind,operation_id,owner_org_type,owner_org_id,result_json,applied_at) VALUES($1,'staff_profile.save',$2,'vendor',$3,$4::jsonb,now())`,[session.userId,input.operationId,vendorId,JSON.stringify({binding,commandHash,result})]);
  await c.query(`INSERT INTO work_hub_audit_log(actor_user_id,owner_org_type,owner_org_id,action,subject_type,subject_id,source,operation_id,metadata) VALUES($1,'vendor',$2,'staff_profile.save','profile',$3,'assistant',$4,$5::jsonb)`,[session.userId,vendorId,String(id),input.operationId,JSON.stringify({created:input.profileId===null,expectedFingerprint:input.expectedFingerprint})]);
  return result;
 });
}
