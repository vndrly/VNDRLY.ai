import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {assetsTable,db,pool,usersTable} from '@workspace/db';
import {eq} from 'drizzle-orm';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import {resolveContext} from '../routes/auth';
import operations from '../routes/workHubOperations';
import visits from '../routes/visits';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import {loadAuthorizedVendorSiteIds} from '../lib/vendor-person-access';
import {runBoundTypedAskVTool,typedAskVPendingAction,organizationKeyFromSession} from './askv-pending-confirmation';
import {mutationIdempotencyKey,readPersistentAskVMutationResult,type AskVMutationScope} from './askv-idempotency';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';

// Only outbound delivery/event publication is stubbed. SQL, durable AskV
// reservations, confirmation, domain routes and Work Hub command receipts are real.
vi.mock('../routes/notifications',()=>({notifyUsers:vi.fn(async()=>0),findPartnerUserIds:vi.fn(async()=>[]),findVendorUserIds:vi.fn(async()=>[]),findPartnerVisitNotifierUserIds:vi.fn(async()=>[]),findVendorVisitNotifierUserIds:vi.fn(async()=>[])}));
vi.mock('../lib/visit-events',()=>({publishVisitEvent:vi.fn(),getCurrentVisitEventSeq:vi.fn(async()=>0),subscribeVisitEvents:vi.fn(()=>()=>{})}));
vi.mock('../services/gate-notification-events',()=>({notifyGateSiteEvent:vi.fn(),notifyGateCrossingException:vi.fn()}));
vi.mock('../work-hub/feature-access',()=>({isWorkHubEnabled:async()=>true}));
const app=express().use(express.json()).use(cookieParser()).use(operations).use(visits);
attachTestErrorMiddleware(app);

async function actorFixture(){
 const tag=randomUUID();
 const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed durable '+tag])).rows[0].id as number;
 const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture','vendor','Synthetic durable reviewer') RETURNING id",[tag])).rows[0].id as number;
 const person=(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'gatekeeper','Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId])).rows[0].id;
 const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,'admin',$3) RETURNING id",[userId,vendor,person])).rows[0].id;
 await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
 const [user]=await db.select().from(usersTable).where(eq(usersTable.id,userId));
 const session={...await resolveContext(user!),userId,sv:1} as SessionPayload;
 expect(session.vendorId).toBe(vendor);expect(session.membershipRole).toBe('admin');
 return {vendor,userId,session,cookie:buildTestCookie(session)};
}

async function replayAfterProcessRestart(scope:AskVMutationScope){
 const moduleUrl=new URL('./askv-idempotency.ts',import.meta.url).href;
 const code=`const {runPersistentAskVMutation}=await import(${JSON.stringify(moduleUrl)});const result=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('A durable replay must not execute again')});console.log('DURABLE_RESULT:'+JSON.stringify(result));const {pool}=await import('@workspace/db');await pool.end();`;
 const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
 const line=stdout.split(/\r?\n/).find(row=>row.startsWith('DURABLE_RESULT:'));
 expect(line).toBeTruthy();return JSON.parse(line!.slice('DURABLE_RESULT:'.length));
}

describe.skipIf(process.env.VNDRLY_TEST_DB_MODE!=='fresh-local')('Typed actions with actual isolated durable persistence',()=>{
 beforeAll(()=>assertFreshLocalTestDatabaseEnvironment(process.env));
 it('creates only after exact confirmation, reads canonical SQL and replays after a fresh process without a second write',async()=>{
  const f=await actorFixture(),operationId=randomUUID(),conversationId=f.userId;
  const input={operationId,owner:{type:'vendor',id:f.vendor},context:{kind:'organization',id:f.vendor},action:'create',payload:{title:'Synthetic durable typed task '+operationId,assigneeUserId:null,dueAt:null}};
  let routeExecutions=0;
  const execute=async(raw:unknown)=>{
   routeExecutions++;
   const mapped=resolveExecutableWorkHubToolRequest('manage_work_hub_task',raw,true,f.session);
   if(!mapped||'error'in mapped)throw Error('Missing executable task request');
   expect(mapped.method).toBe('POST');
   const response=await request(app).post(mapped.path).set('Cookie',f.cookie).send(mapped.body);
   expect(response.status,JSON.stringify(response.body)).toBe(201);return JSON.stringify(response.body);
  };
  const action={name:'manage_work_hub_task',input,session:f.session,conversationId,turnId:1,contextKey:'/work-hub/tasks',phrase:'Create the synthetic durable typed task',execute};
  const preview=JSON.parse(await runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(routeExecutions).toBe(0);
  expect((await pool.query('SELECT count(*)::int AS count FROM work_hub_tasks WHERE owner_org_id=$1 AND title=$2',[f.vendor,input.payload.title])).rows[0].count).toBe(0);
  const pending=typedAskVPendingAction(f.session,conversationId,action.contextKey)!;expect(pending.arguments).toEqual(input);
  const confirmed={...action,input:pending.arguments,turnId:2,phrase:'Confirm'};
  const saved=JSON.parse(await runBoundTypedAskVTool(confirmed));
  const id=saved.resource.id;
  const canonical=(await pool.query('SELECT id,title,owner_org_type,owner_org_id,assignee_user_id,due_at FROM work_hub_tasks WHERE id=$1',[id])).rows[0];
  expect(canonical).toEqual({id,title:input.payload.title,owner_org_type:'vendor',owner_org_id:f.vendor,assignee_user_id:null,due_at:null});
  expect(JSON.parse(await runBoundTypedAskVTool(confirmed))).toEqual(saved);expect(routeExecutions).toBe(1);
  const scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:`conversation:${conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(f.userId,action.name,input)};
  expect(JSON.parse((await readPersistentAskVMutationResult(scope))!)).toEqual(saved);
  const restarted=await replayAfterProcessRestart(scope);expect(restarted.hit).toBe(true);expect(JSON.parse(restarted.value)).toEqual(saved);
  expect((await pool.query('SELECT count(*)::int AS count FROM work_hub_tasks WHERE owner_org_id=$1 AND title=$2',[f.vendor,input.payload.title])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_task_events WHERE task_id=$1 AND event_type='created'",[id])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='task.create'",[f.userId,operationId])).rows[0].count).toBe(1);
 });
 it('persists exact Gate checkout through the real route and preserves its original saved timestamp on durable replay',async()=>{
  const f=await actorFixture(),tag=randomUUID();
  const partner=(await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id;
  await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')",[partner,f.vendor]);
  const site=(await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,'Synthetic durable Gate','Fixture',30,-100,$2) RETURNING id",[partner,tag])).rows[0].id;
  const work=(await pool.query("INSERT INTO work_types(name,category) VALUES($1,'gate') RETURNING id",[tag])).rows[0].id;
  await pool.query('INSERT INTO site_work_assignments(site_location_id,work_type_id,vendor_id,is_gate_contractor) VALUES($1,$2,$3,true)',[site,work,f.vendor]);
  expect(await loadAuthorizedVendorSiteIds(f.vendor)).toContain(site);
  const station=(await pool.query("INSERT INTO gate_stations(site_id,name) VALUES($1,'Synthetic outer gate') RETURNING id",[site])).rows[0].id;
  await pool.query('INSERT INTO gate_shifts(station_id,operator_id) VALUES($1,$2)',[station,f.userId]);
  const visitId=(await pool.query("INSERT INTO site_visits(site_location_id,gate_station_id,first_name,last_name,host_type,admission_status) VALUES($1,$2,'Synthetic','Orchid','partner','admitted') RETURNING id",[site,station])).rows[0].id;
  const input={visitId,firstName:'Synthetic',lastName:'Orchid',gateStationId:station};let routeExecutions=0;
  const action={name:'confirm_visitor_check_out',input,session:f.session,conversationId:f.userId+1000000,turnId:1,contextKey:`/gate:${site}`,phrase:`Check Synthetic Orchid out at station ${station}.`,execute:async(raw:unknown)=>{
   routeExecutions++;const approved=raw as {confirmed?:boolean;visitId:number;gateStationId:string};
   expect(approved).toMatchObject({confirmed:true,visitId,gateStationId:station});
   const response=await request(app).post(`/visits/gate/${approved.visitId}/check-out`).set('Cookie',f.cookie).send({gateStationId:approved.gateStationId});
   expect(response.status,JSON.stringify(response.body)).toBe(200);return JSON.stringify(response.body);
  }};
  const saved=JSON.parse(await runBoundTypedAskVTool(action));expect(saved.id).toBe(visitId);expect(saved.checkOutTime).toBeTruthy();
  const canonical=(await pool.query('SELECT check_out_time,gate_movements FROM site_visits WHERE id=$1',[visitId])).rows[0];
  expect(canonical.check_out_time.toISOString()).toBe(saved.checkOutTime);
  expect(JSON.parse(await runBoundTypedAskVTool(action))).toEqual(saved);expect(routeExecutions).toBe(1);
  const fingerprint=mutationIdempotencyKey(f.userId,action.name,input),scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:`conversation:${action.conversationId}`,key:`typed:1:${fingerprint}`,fingerprint};
  const restarted=await replayAfterProcessRestart(scope);expect(restarted.hit).toBe(true);expect(JSON.parse(restarted.value)).toEqual(saved);
  expect((await pool.query('SELECT check_out_time FROM site_visits WHERE id=$1',[visitId])).rows[0].check_out_time).toEqual(canonical.check_out_time);
 });
 it('confirms an exact inventory transfer, persists canonical custody once and reads its saved receipt after durable replay',async()=>{
  const f=await actorFixture(),tag=randomUUID();
  const recipient=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture','vendor','Synthetic custody recipient') RETURNING id",[tag])).rows[0].id as number;
  await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role) VALUES($1,'vendor',$2,'admin')",[recipient,f.vendor]);
  const [asset]=await db.insert(assetsTable).values({name:'Synthetic typed transfer '+tag,category:'equipment',legalOwnerName:'Synthetic',responsibleOrgType:'vendor',responsibleOrgId:f.vendor,currentHolderUserId:f.userId,status:'checked_out'}).returning();
  const router=(await import('../routes/implementationAAssets')).default;
  const assetApp=express().use(express.json()).use(cookieParser()).use(router);attachTestErrorMiddleware(assetApp);
  const operationId=randomUUID(),input={assetId:asset!.id,action:'transfer',operationId,expectedVersion:asset!.version,payload:{condition:'good',toHolderUserId:recipient,photos:[]}};
  let routeExecutions=0;
  const action={name:'confirm_asset_custody_action',input,session:f.session,conversationId:f.userId+2000000,turnId:1,contextKey:'/work-hub/inventory',phrase:'Transfer this synthetic asset in good condition to the exact reviewed recipient',execute:async(raw:unknown)=>{
   routeExecutions++;const mapped=resolveExecutableWorkHubToolRequest('confirm_asset_custody_action',raw,true,f.session);
   if(!mapped||'error'in mapped)throw Error('Missing executable custody request');expect(mapped.method).toBe('POST');
   const response=await request(assetApp).post(mapped.path).set('Cookie',f.cookie).send(mapped.body);
   expect(response.status,JSON.stringify(response.body)).toBe(200);return JSON.stringify(response.body);
  }};
  const preview=JSON.parse(await runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(routeExecutions).toBe(0);
  expect((await pool.query('SELECT current_holder_user_id FROM assets WHERE id=$1',[asset!.id])).rows[0].current_holder_user_id).toBe(f.userId);
  const confirmed={...action,turnId:2,phrase:'Confirm'};
  const saved=JSON.parse(await runBoundTypedAskVTool(confirmed));expect(saved.status).toBe('applied');
  expect((await pool.query('SELECT current_holder_user_id,version FROM assets WHERE id=$1',[asset!.id])).rows[0]).toEqual({current_holder_user_id:recipient,version:asset!.version+1});
  const scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:`conversation:${action.conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(f.userId,action.name,input)};
  expect(JSON.parse((await replayAfterProcessRestart(scope)).value)).toEqual(saved);
  expect(JSON.parse(await runBoundTypedAskVTool(confirmed))).toEqual(saved);expect(routeExecutions).toBe(1);
  expect((await pool.query('SELECT count(*)::int AS count FROM asset_custody_events WHERE asset_id=$1 AND operation_id=$2',[asset!.id,operationId])).rows[0].count).toBe(1);
  const receipt=await request(assetApp).get(`/implementation-a/assets/${asset!.id}/transfers/${operationId}`).set('Cookie',f.cookie);
  expect(receipt.status).toBe(200);expect(receipt.body.receipt).toMatchObject({actorUserId:f.userId,fromHolderUserId:f.userId,toHolderUserId:recipient,physicalHandoffVerified:false});
 });
});
