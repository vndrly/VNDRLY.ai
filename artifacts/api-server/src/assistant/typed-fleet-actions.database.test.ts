import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,afterEach,describe,expect,it,vi} from 'vitest';
import {db,pool,assetsTable} from '@workspace/db';
import {FleetRunSchema,buildFleetServiceTemplate} from '@workspace/api-zod';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import fleet from '../routes/fleet';
import {emptyFleetState,FleetStateSchema} from '../services/fleet-repository';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import {runBoundTypedAskVTool,typedAskVPendingAction,organizationKeyFromSession} from './askv-pending-confirmation';
import {mutationIdempotencyKey,readPersistentAskVMutationResult,type AskVMutationScope} from './askv-idempotency';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';
import {toolsForRealtime} from './tool-packs';
vi.mock('../routes/notifications',async original=>({...await original<typeof import('../routes/notifications')>(),notifyUsers:vi.fn(async()=>0),fanOutPushToUser:vi.fn(async()=>undefined)}));
const app=express().use(express.json()).use(cookieParser()).use(fleet);attachTestErrorMiddleware(app);

async function fixture(){
 const tag=randomUUID(),fleetId=randomUUID();
 const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed fleet '+tag])).rows[0].id as number;
 const partner=(await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id;
 const site=(await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,'Synthetic Fleet site','Fixture',30,-100,$2) RETURNING id",[partner,tag])).rows[0].id as number;
 await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')",[partner,vendor]);
 const work=(await pool.query("INSERT INTO work_types(name,category) VALUES($1,'hauling') RETURNING id,name",['Synthetic hauling '+tag])).rows[0] as {id:number;name:string};
 await pool.query("INSERT INTO vendor_work_types(vendor_id,work_type_id,unit,unit_price,currency) VALUES($1,$2,'per_job',12.34,'USD')",[vendor,work.id]);
 await pool.query('INSERT INTO partner_vendor_work_type_approvals(partner_id,vendor_id,work_type_id) VALUES($1,$2,$3)',[partner,vendor,work.id]);
 await pool.query('INSERT INTO site_work_assignments(site_location_id,work_type_id,vendor_id) VALUES($1,$2,$3)',[site,work.id,vendor]);
 const sessions:SessionPayload[]=[];
 for(let index=0;index<3;index++){
  const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture',$2,$3) RETURNING id",[`${tag}-${index}`,index?'field_employee':'vendor',`Synthetic Fleet ${index}`])).rows[0].id as number;
  const person=index?(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'field','Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId])).rows[0].id:null;
  const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,$3,$4) RETURNING id",[userId,vendor,index?'field_employee':'admin',person])).rows[0].id;
  await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
  sessions.push({userId,role:index?'field_employee':'vendor',vendorId:vendor,membershipRole:index?'field_employee':'admin',activeMembershipId:membership,...(person?{vendorPeopleId:person}:{}),sv:1});
 }
 const manager=sessions[0]!;
 const equipment=await db.insert(assetsTable).values([0,1].map(index=>({name:`Synthetic truck ${tag}-${index}`,category:'truck',legalOwnerName:'Synthetic',responsibleOrgType:'vendor',responsibleOrgId:vendor}))).returning();
 for(const asset of equipment)await pool.query("INSERT INTO asset_attachment_links(asset_id,attachment_type,attachment_id,linked_by_user_id) VALUES($1,'fleet_inventory',$2,$3)",[asset.id,String(vendor),manager.userId]);
 const state=FleetStateSchema.parse({...emptyFleetState(),enabled:true,fleets:[{id:fleetId,name:'Synthetic typed Fleet',equipmentAssetIds:equipment.map(row=>row.id),siteIds:[site],requiredCertifications:[]}],grants:sessions.map((session,index)=>({userId:session.userId,fleetIds:[fleetId],siteIds:[site],roles:[index?'driver':'fleet_manager'],safetyRelease:false,financeRead:false}))});
 await pool.query('UPDATE vendors SET fleet_ops_state=$2::jsonb WHERE id=$1',[vendor,JSON.stringify(state)]);
 return {vendor,site,work,fleetId,equipment,sessions,manager,state,cookie:buildTestCookie(manager)};
}
async function restart(scope:AskVMutationScope){
 const url=new URL('./askv-idempotency.ts',import.meta.url).href;
 const code=`const {runPersistentAskVMutation}=await import(${JSON.stringify(url)});const result=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('Fleet durable replay must not execute again')});console.log('DURABLE_RESULT:'+JSON.stringify(result));const {pool}=await import('@workspace/db');await pool.end();`;
 const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
 const line=stdout.split(/\r?\n/).find(value=>value.startsWith('DURABLE_RESULT:'));expect(line).toBeTruthy();return JSON.parse(line!.slice(15));
}
async function confirm(f:Awaited<ReturnType<typeof fixture>>,name:string,input:Record<string,unknown>,before:()=>Promise<void>){
 const session=f.manager,conversationId=session.userId!+4000000;let executions=0;
 const action={name,input,session,conversationId,turnId:1,contextKey:'/synthetic-fleet',phrase:'Prepare this exact Fleet action for review.',execute:async(raw:unknown)=>{
  executions++;expect((raw as {confirmed?:boolean}).confirmed).toBe(true);
  const mapped=resolveExecutableWorkHubToolRequest(name,raw,true,session);if(!mapped||'error'in mapped)throw Error('Missing canonical Fleet request for '+name);
  expect(mapped.method).toBe('POST');const response=await request(app).post(mapped.path).set('Cookie',f.cookie).send(mapped.body);
  expect(response.status,JSON.stringify(response.body)).toBe(200);return JSON.stringify(response.body);
 }};
 const preview=JSON.parse(await runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(executions).toBe(0);await before();
 const pending=typedAskVPendingAction(session,conversationId,action.contextKey)!;expect(pending.arguments).toEqual(input);
 const confirmed={...action,input:pending.arguments,turnId:2,phrase:'Confirm'},output=await runBoundTypedAskVTool(confirmed);
 expect(await runBoundTypedAskVTool(confirmed)).toBe(output);expect(executions).toBe(1);
 const scope={userId:session.userId!,organizationKey:organizationKeyFromSession(session),sessionId:`conversation:${conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(session.userId!,name,input)};
 expect(await readPersistentAskVMutationResult(scope)).toBe(output);const replay=await restart(scope);expect(replay.hit).toBe(true);expect(replay.value).toBe(output);
 return JSON.parse(output);
}

describe.skipIf(process.env.VNDRLY_TEST_DB_MODE!=='fresh-local')('Typed Fleet representative durable actions',()=>{
 beforeAll(()=>assertFreshLocalTestDatabaseEnvironment(process.env));afterEach(()=>vi.unstubAllEnvs());
 it('confirms one personal Fleet saved view with canonical SQL and fresh-process replay',async()=>{
  const f=await fixture(),operationId=randomUUID(),name='Synthetic personal Fleet filter';
  expect(toolsForRealtime({role:'vendor',workflow:'fleet'}).some(t=>t.name==='manage_fleet_saved_view')).toBe(true);
  const saved=await confirm(f,'manage_fleet_saved_view',{operationId,action:'save',name,filters:{fleetId:f.fleetId}},async()=>{expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-view'",[f.vendor])).rows[0].count).toBe(0);});
  expect(saved).toMatchObject({name,userId:f.manager.userId,companyId:f.vendor,version:1,archived:false});
  expect((await pool.query("SELECT tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-view' AND target_id=$2",[f.vendor,saved.id])).rows[0].tool_output).toMatchObject({name,version:1,userId:f.manager.userId});
  expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-view-operation' AND target_id=$2",[f.vendor,operationId])).rows[0].count).toBe(1);
 });
 it('confirms a scheduled-service record without claiming repair or releasing an Inventory hold',async()=>{
  const f=await fixture(),operationId=randomUUID(),assetId=f.equipment[0]!.id;
  const input={operationId,action:'create',fleetId:f.fleetId,assetId,title:'Synthetic scheduled service',notes:'User requested inspection next week',dueAt:'2026-12-15T12:00:00.000Z'};
  expect(toolsForRealtime({role:'vendor',workflow:'fleet_maintenance'}).some(t=>t.name==='manage_fleet_maintenance')).toBe(true);
  const saved=await confirm(f,'manage_fleet_maintenance',input,async()=>{expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-maintenance'",[f.vendor])).rows[0].count).toBe(0);});
  expect(saved).toMatchObject({companyId:f.vendor,fleetId:f.fleetId,assetId,kind:'scheduled_service',status:'reported',version:1,holdId:null});
  const row=(await pool.query("SELECT tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-maintenance' AND target_id=$2",[f.vendor,saved.id])).rows[0];expect(row.tool_output.events).toHaveLength(1);expect(row.tool_output.events[0].notes).toBe(input.notes);
  expect((await pool.query('SELECT count(*)::int AS count FROM asset_holds WHERE asset_id=$1',[assetId])).rows[0].count).toBe(0);
 });
 it('confirms a proposed cargo handoff plan only, preserving both driver acknowledgements and physical custody as unverified',async()=>{
  const f=await fixture(),sourceLoadId=randomUUID();
  const runs=[0,1].map(index=>{const pickup=randomUUID(),delivery=randomUUID();return FleetRunSchema.parse({id:randomUUID(),fleetId:f.fleetId,companyId:f.vendor,title:'Synthetic paused cargo '+index,driverUserId:f.sessions[index+1]!.userId,vehicleAssetId:f.equipment[index]!.id,trailerAssetId:null,siteIds:[f.site],status:'in_progress',phase:'paused',pausedFromPhase:'at_stop',version:1,stops:[{id:pickup,siteId:f.site,kind:'pickup',sequence:0},{id:delivery,siteId:f.site,kind:'delivery',sequence:1}],loads:index?[]:[{id:sourceLoadId,pickupStopId:pickup,deliveryStopId:null,commodity:'Synthetic bulk',quantity:20,unit:'tons',manifestReference:'Synthetic original manifest',deliveryReference:null,recordedByUserId:f.sessions[1]!.userId,recordedAt:'2026-12-05T12:00:00.000Z',deliveredAt:null,source:'user_report'}],inspections:[],currentStopId:pickup,visitedStopIds:[pickup],events:[],linkedTicketId:null,allowedActions:[]});});
  await pool.query('UPDATE vendors SET fleet_ops_state=$2::jsonb WHERE id=$1',[f.vendor,JSON.stringify({...f.state,runs})]);
  const operationId=randomUUID(),input={operationId,sourceRunId:runs[0]!.id,targetRunId:runs[1]!.id,sourceExpectedVersion:1,targetExpectedVersion:1,sourceLoadId,targetLoadId:randomUUID(),siteId:f.site,targetDeliveryStopId:runs[1]!.stops[1]!.id,quantity:20,reason:'Prepare a synthetic same-site full handoff plan'};
  expect(toolsForRealtime({role:'vendor',workflow:'fleet_cargo'}).some(t=>t.name==='prepare_fleet_cargo_transfer'&&t.mutating)).toBe(true);
  const saved=await confirm(f,'prepare_fleet_cargo_transfer',input,async()=>{expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-cargo-transfer'",[f.vendor])).rows[0].count).toBe(0);});
  expect(saved).toMatchObject({status:'proposed',sourceAcknowledgedBy:null,targetAcknowledgedBy:null,completedAt:null,physicalHandoffVerified:false,inventoryCustodyChanged:false});
  const actual=(await pool.query("SELECT tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-cargo-transfer' AND target_id=$2",[f.vendor,saved.id])).rows[0].tool_output;
  expect(actual.events).toHaveLength(1);expect(actual.originalCapture.manifestReference).toBe('Synthetic original manifest');
  expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-cargo-operation' AND target_id=$2",[f.vendor,operationId])).rows[0].count).toBe(1);
 });
 it('confirms an existing offered-service template through the canonical commercial assistant handler, retaining price and no activity creation',async()=>{
  const f=await fixture();vi.stubEnv('FLEET_COMMERCIAL_WORK_V2','1');
  const operationId=randomUUID(),template={...buildFleetServiceTemplate({family:'crude_condensate',serviceId:f.work.id,serviceName:f.work.name}),revision:1};
  expect(template.enabled).toBe(false);
  expect(toolsForRealtime({role:'vendor',workflow:'fleet_commercial'}).some(t=>t.name==='save_fleet_service_template')).toBe(true);
  const saved=await confirm(f,'save_fleet_service_template',{operationId,expectedRevision:0,template},async()=>{expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-service-template'",[f.vendor])).rows[0].count).toBe(0);});
  expect(saved.receipt.status).toBe('applied');
  // Commercial commands derive the canonical operation from the server-bound
  // confirmation key, rather than reusing the model-supplied operation ID.
  expect(saved.operationId).toBe(saved.receipt.operationId);
  const actual=(await pool.query("SELECT tool_output FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-service-template' AND target_id=$2 ORDER BY id DESC LIMIT 1",[f.vendor,String(f.work.id)])).rows[0].tool_output;expect(actual.template).toEqual(template);
  expect((await pool.query("SELECT count(*)::int AS count FROM assistant_action_audit WHERE vendor_id=$1 AND target_type='fleet-service-template-operation' AND target_id=$2",[f.vendor,saved.operationId])).rows[0].count).toBe(1);
  expect((await pool.query('SELECT unit_price::text FROM vendor_work_types WHERE vendor_id=$1 AND work_type_id=$2',[f.vendor,f.work.id])).rows[0].unit_price).toBe('12.34');
  expect((await pool.query('SELECT count(*)::int AS count FROM tickets WHERE vendor_id=$1',[f.vendor])).rows[0].count).toBe(0);
 });
});
