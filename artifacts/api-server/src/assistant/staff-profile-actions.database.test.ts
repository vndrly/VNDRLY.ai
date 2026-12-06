import {randomUUID} from "node:crypto";
import {beforeAll,describe,expect,it,vi} from "vitest";
import {pool} from "@workspace/db";
import {assertFreshLocalTestDatabaseEnvironment} from "../../../../scripts/fresh-test-database.mjs";
import type {SessionPayload} from "../lib/session";
import {readStaffProfiles,saveStaffProfile} from "../services/staff-profile-actions";
import {runBoundTypedAskVTool,typedAskVPendingAction} from "./askv-pending-confirmation";
import {resolveExecutableWorkHubToolRequest} from "./work-hub-tool-runtime";
vi.mock("@workspace/integrations-anthropic-ai",()=>({anthropic:{}}));
async function fixture(){
 const tag=randomUUID();
 const vendorId=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id;
 const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'not-a-login','vendor','Synthetic staff admin') RETURNING id",[tag])).rows[0].id;
 const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role) VALUES($1,'vendor',$2,'admin') RETURNING id",[userId,vendorId])).rows[0].id;
 await pool.query("UPDATE users SET active_membership_id=$2 WHERE id=$1",[userId,membership]);
 const session:SessionPayload={userId,role:'vendor',vendorId,membershipRole:'admin',activeMembershipId:membership,sv:1};
 const partner=(await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id;
 await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')",[partner,vendorId]);
 const siteId=(await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,'Synthetic staff site','Synthetic',35,-97,$2) RETURNING id",[partner,tag])).rows[0].id;
 const work=(await pool.query("INSERT INTO work_types(name,category) VALUES($1,'gate') RETURNING id",[tag])).rows[0].id;
 await pool.query("INSERT INTO site_work_assignments(site_location_id,vendor_id,work_type_id,is_gate_contractor) VALUES($1,$2,$3,true)",[siteId,vendorId,work]);
 const baseline=await readStaffProfiles(session,{profileId:null}) as {fingerprint:string};
 const input={profileId:null,expectedFingerprint:baseline.fingerprint,profile:{firstName:'Synthetic',lastName:'Gatekeeper',email:`${tag}@example.invalid`,phone:null,jobTitle:'Gatekeeper',photoUrl:null,roles:['Gatekeeper']},access:{operationalRoles:['gatekeeper'],siteLocationIds:[siteId]}};
 return {session,input,vendorId,userId,siteId};
}
async function count(vendorId:number){return (await pool.query('SELECT count(*)::int AS count FROM vendor_people WHERE vendor_id=$1',[vendorId])).rows[0].count;}
describe.skipIf(process.env.VNDRLY_TEST_DB_MODE!=='fresh-local')('Staff profile atomic durable isolated actions',()=>{
 beforeAll(()=>assertFreshLocalTestDatabaseEnvironment(process.env));
 it('prepares without writes, confirms and reads back canonical details/access, and recovers original receipt after a lost response',async()=>{
  const f=await fixture();let writes=0;let command:Record<string,unknown>={};
  const execute=async(raw:unknown)=>{const mapped=resolveExecutableWorkHubToolRequest('save_staff_profile',raw,true,f.session);if(!mapped||'error'in mapped)throw Error('Missing canonical staff action');command=mapped.body;writes++;return JSON.stringify(await saveStaffProfile(f.session,command));};
  const action={name:'save_staff_profile',input:f.input,session:f.session,conversationId:f.userId+8000000,turnId:1,contextKey:'/synthetic-staff',phrase:'Prepare this employee profile',execute};
  expect(JSON.parse(await runBoundTypedAskVTool(action)).requiresConfirmation).toBe(true);expect(writes).toBe(0);expect(await count(f.vendorId)).toBe(0);
  const pending=typedAskVPendingAction(f.session,action.conversationId,action.contextKey)!;expect(pending.arguments).toEqual(f.input);
  const saved=JSON.parse(await runBoundTypedAskVTool({...action,input:pending.arguments,turnId:2,phrase:'Confirm'}));
  expect(saved).toMatchObject({ok:true,status:'committed',profileId:expect.any(Number),accountCreated:false,invitationSent:false});expect(writes).toBe(1);
  expect(saved.current.profile).toMatchObject(f.input.profile);expect(saved.current.access.operationalRoles).toEqual(['gatekeeper']);expect(saved.current.access.siteLocationIds).toEqual([f.siteId]);
  for(const retry of await Promise.all([saveStaffProfile(f.session,command),saveStaffProfile(f.session,command)]))expect(retry).toMatchObject({profileId:saved.profileId,replayed:true});
  expect(await count(f.vendorId)).toBe(1);
  expect(await readStaffProfiles(f.session,{operationId:command.operationId})).toMatchObject({ok:true,status:'committed',result:{profileId:saved.profileId}});
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND command_kind='staff_profile.save'",[f.userId])).rows[0].count).toBe(1);
  const baseline=await readStaffProfiles(f.session,{profileId:saved.profileId}) as {fingerprint:string};
  const update={...f.input,profileId:saved.profileId,expectedFingerprint:baseline.fingerprint,operationId:randomUUID(),profile:{...f.input.profile,lastName:'Reviewed Edit'}};
  expect(await saveStaffProfile(f.session,update)).toMatchObject({profileId:saved.profileId,current:{profile:{lastName:'Reviewed Edit'}}});expect(await count(f.vendorId)).toBe(1);
  await expect(saveStaffProfile(f.session,{...update,operationId:randomUUID()})).rejects.toThrow('stale_review');
  await expect(saveStaffProfile(f.session,{...command,profile:{...f.input.profile,lastName:'Unreviewed'}})).rejects.toThrow('operation_binding_changed');
 });
 it('denies stale/cross-company authority and saves neither profile nor receipt when access validation fails',async()=>{
  const f=await fixture();const operationId=randomUUID();
  await expect(saveStaffProfile({...f.session,sv:99},{...f.input,operationId})).rejects.toThrow('office_required');
  await expect(saveStaffProfile({...f.session,vendorId:f.vendorId+1},{...f.input,operationId})).rejects.toThrow('office_required');
  await expect(saveStaffProfile(f.session,{...f.input,operationId,access:{...f.input.access,siteLocationIds:[2147483647]}})).rejects.toThrow('site_access_not_authorized');
  expect(await count(f.vendorId)).toBe(0);expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1",[f.userId])).rows[0].count).toBe(0);
  const saved=await saveStaffProfile(f.session,{...f.input,operationId});expect(saved).toMatchObject({ok:true,status:'committed'});
  const baseline=await readStaffProfiles(f.session,{profileId:saved.profileId}) as {fingerprint:string};
  await expect(saveStaffProfile(f.session,{...f.input,operationId:randomUUID(),profileId:saved.profileId,expectedFingerprint:baseline.fingerprint,profile:{...f.input.profile,lastName:'Must Roll Back'},access:{...f.input.access,siteLocationIds:[2147483647]}})).rejects.toThrow('site_access_not_authorized');
  expect(await readStaffProfiles(f.session,{profileId:saved.profileId})).toMatchObject({profile:{lastName:'Gatekeeper'},access:{operationalRoles:['gatekeeper']}});
 });
 it('preserves explicit platform-administrator targets without a fabricated company membership',async()=>{
  const f=await fixture();const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'not-a-login','admin','Synthetic platform admin') RETURNING id",[randomUUID()])).rows[0].id;
  const admin:SessionPayload={userId,role:'admin',sv:1};
  const baseline=await readStaffProfiles(admin,{profileId:null},f.vendorId) as {fingerprint:string};
  expect(JSON.parse(JSON.stringify(baseline))).toMatchObject({actor:{activeMembershipId:null,membershipRole:null}});
  const saved=await saveStaffProfile(admin,{...f.input,operationId:randomUUID(),expectedFingerprint:baseline.fingerprint},f.vendorId);
  expect(saved).toMatchObject({ok:true,current:{actor:{userId,role:'admin',vendorId:f.vendorId}}});
  expect((await pool.query('SELECT count(*)::int AS count FROM user_org_memberships WHERE user_id=$1',[userId])).rows[0].count).toBe(0);
  await pool.query('UPDATE users SET session_version=2 WHERE id=$1',[userId]);
  await expect(readStaffProfiles(admin,{profileId:saved.profileId},f.vendorId)).rejects.toThrow('platform_admin_required');
 });
 it('cancels an exact pending review without saving' ,async()=>{
  const f=await fixture();const execute=vi.fn(async()=>JSON.stringify(await saveStaffProfile(f.session,{...f.input,operationId:randomUUID()})));
  const action={name:'save_staff_profile',input:f.input,session:f.session,conversationId:f.userId+9000000,turnId:1,contextKey:'/synthetic-staff',phrase:'Prepare profile',execute};
  expect(JSON.parse(await runBoundTypedAskVTool(action)).requiresConfirmation).toBe(true);
  await runBoundTypedAskVTool({...action,turnId:2,phrase:'Cancel'});expect(execute).not.toHaveBeenCalled();expect(await count(f.vendorId)).toBe(0);
 });
});
