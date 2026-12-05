import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {db,pool,usersTable} from '@workspace/db';
import {eq} from 'drizzle-orm';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import {resolveContext} from '../routes/auth';
import changes from '../routes/gateChangeOver';
import schedule from '../routes/ticketSchedule';
import trips from '../routes/implementationATrips';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import {loadAuthorizedVendorSiteIds} from '../lib/vendor-person-access';
import {runBoundTypedAskVTool,typedAskVPendingAction,organizationKeyFromSession} from './askv-pending-confirmation';
import {mutationIdempotencyKey,readPersistentAskVMutationResult,type AskVMutationScope} from './askv-idempotency';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';
import {runWriteTool} from './write-tools';
import {toolsForRealtime} from './tool-packs';

// Provider execution is separate. All mutations/reservations/routes below use
// real SQL; only outbound delivery is disabled for synthetic fixture accounts.
vi.mock('@workspace/integrations-anthropic-ai',()=>({anthropic:{}}));
vi.mock('../routes/notifications',async original=>({...await original<typeof import('../routes/notifications')>(),notifyUsers:vi.fn(async()=>0),fanOutPushToUser:vi.fn(async()=>undefined)}));
vi.mock('../lib/expo-push',()=>({sendPushToUser:vi.fn(async()=>undefined)}));
vi.mock('../lib/sendgrid',()=>({sendNotificationAlertEmail:vi.fn(async()=>undefined),sendNotificationDigestEmail:vi.fn(async()=>undefined),buildNotificationDeepLink:(value:unknown)=>value}));
const app=express().use(express.json()).use(cookieParser()).use(changes).use(schedule).use(trips);
attachTestErrorMiddleware(app);

async function fixture(worker=false){
 const tag=randomUUID();
 const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed field '+tag])).rows[0].id as number;
 const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture',$2,'Synthetic field reviewer') RETURNING id",[tag,worker?'field_employee':'vendor'])).rows[0].id as number;
 const person=(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,$3,'Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId,worker?'field':'gatekeeper'])).rows[0].id as number;
 const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,$3,$4) RETURNING id",[userId,vendor,worker?'field_employee':'admin',person])).rows[0].id;
 await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
 const [user]=await db.select().from(usersTable).where(eq(usersTable.id,userId));
 const session={...await resolveContext(user!),userId,sv:1} as SessionPayload;
 const partner=(await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id;
 await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')",[partner,vendor]);
 const site=(await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,'Synthetic field site','Fixture',30,-100,$2) RETURNING id",[partner,tag])).rows[0].id as number;
 const work=(await pool.query("INSERT INTO work_types(name,category) VALUES($1,'gate') RETURNING id",[tag])).rows[0].id as number;
 await pool.query('INSERT INTO site_work_assignments(site_location_id,work_type_id,vendor_id,is_gate_contractor) VALUES($1,$2,$3,true)',[site,work,vendor]);
 expect(await loadAuthorizedVendorSiteIds(vendor)).toContain(site);
 return {vendor,userId,person,site,work,session,cookie:buildTestCookie(session)};
}
async function restarted(scope:AskVMutationScope){
 const url=new URL('./askv-idempotency.ts',import.meta.url).href;
 const code=`const {runPersistentAskVMutation}=await import(${JSON.stringify(url)});const result=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('Durable retry executed twice')});console.log('DURABLE_RESULT:'+JSON.stringify(result));const {pool}=await import('@workspace/db');await pool.end();`;
 const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
 const line=stdout.split(/\r?\n/).find(value=>value.startsWith('DURABLE_RESULT:'));expect(line).toBeTruthy();return JSON.parse(line!.slice(15));
}
async function confirmedCase(f:Awaited<ReturnType<typeof fixture>>,name:string,input:Record<string,unknown>,execute:(raw:unknown)=>Promise<string>,before:()=>Promise<void>){
 let executions=0;const conversationId=f.userId+3000000;
 const action={name,input,session:f.session,conversationId,turnId:1,contextKey:'/synthetic-field-test',phrase:'Prepare this exact action for review.',execute:async(raw:unknown)=>{executions++;return execute(raw);}};
 const preview=JSON.parse(await runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(executions).toBe(0);await before();
 const pending=typedAskVPendingAction(f.session,conversationId,action.contextKey)!;expect(pending.arguments).toEqual(input);
 const confirmed={...action,input:pending.arguments,turnId:2,phrase:'Confirm'};
 const output=await runBoundTypedAskVTool(confirmed);expect(executions).toBe(1);
 expect(await runBoundTypedAskVTool(confirmed)).toBe(output);expect(executions).toBe(1);
 const scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:`conversation:${conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(f.userId,name,input)};
 expect(await readPersistentAskVMutationResult(scope)).toBe(output);
 const replay=await restarted(scope);expect(replay.hit).toBe(true);expect(replay.value).toBe(output);
 return JSON.parse(output);
}
async function canonicalPost(f:Awaited<ReturnType<typeof fixture>>,name:string,raw:unknown){
 const mapped=resolveExecutableWorkHubToolRequest(name,raw,true,f.session);
 if(!mapped||'error'in mapped)throw Error('Missing canonical request for '+name);
 expect(mapped.method).toBe('POST');
 const response=await request(app).post(mapped.path).set('Cookie',f.cookie).send(mapped.body);
 expect(response.status,JSON.stringify(response.body)).toBe(200);return JSON.stringify(response.body);
}

describe.skipIf(process.env.VNDRLY_TEST_DB_MODE!=='fresh-local')('Typed Gate/field actions with durable isolated SQL',()=>{
 beforeAll(()=>assertFreshLocalTestDatabaseEnvironment(process.env));
 it('keeps an actual dictated Gate shift note verbatim, confirms before saving and persists one preparation/action on restart replay',async()=>{
  const f=await fixture(),operationId=randomUUID();
  const station=(await pool.query("INSERT INTO gate_stations(site_id,name) VALUES($1,'Synthetic note gate') RETURNING id",[f.site])).rows[0].id;
  const watch=(await pool.query('INSERT INTO gate_shifts(station_id,operator_id) VALUES($1,$2) RETURNING id',[station,f.userId])).rows[0].id;
  expect(toolsForRealtime({role:'vendor',membershipRole:'admin',workflow:'gate_notes'}).some(t=>t.name==='manage_gate_shift')).toBe(true);
  const text='At 09:12 the north barrier stuck. Keep the emergency lane clear.';
  const input={action:'add_shift_note',stationId:station,expectedWatchId:watch,operationId,text};
  const saved=await confirmedCase(f,'manage_gate_shift',input,raw=>canonicalPost(f,'manage_gate_shift',raw),async()=>{expect((await pool.query('SELECT count(*)::int AS count FROM gate_shift_actions WHERE id=$1',[operationId])).rows[0].count).toBe(0);});
  expect(saved.id).toBe(operationId);expect(saved.notes).toContain(text);
  const action=(await pool.query('SELECT text,actor_id,item_id,kind FROM gate_shift_actions WHERE id=$1',[operationId])).rows[0];expect(action).toEqual({text,actor_id:f.userId,item_id:watch,kind:'shift_note'});
  expect((await pool.query('SELECT notes FROM gate_preparations WHERE id=$1',[operationId])).rows[0].notes).toContain(text);
  expect((await pool.query('SELECT count(*)::int AS count FROM gate_shift_actions WHERE id=$1',[operationId])).rows[0].count).toBe(1);
 });
 it('confirms only the actual worker ticket assignment and preserves the saved acknowledgement timestamp on durable replay',async()=>{
  const f=await fixture(true);
  const ticket=(await pool.query('INSERT INTO tickets(vendor_id,site_location_id,work_type_id) VALUES($1,$2,$3) RETURNING id',[f.vendor,f.site,f.work])).rows[0].id;
  const crew=(await pool.query('INSERT INTO ticket_crew(ticket_id,employee_id) VALUES($1,$2) RETURNING id',[ticket,f.person])).rows[0].id;
  const input={ticketId:ticket,status:'confirmed',note:'Ready for the reviewed assignment'};
  let originalAckAt:Date|null=null;
  await confirmedCase(f,'acknowledge_ticket_assignment',input,async raw=>{
   const output=await canonicalPost(f,'acknowledge_ticket_assignment',raw);
   originalAckAt=(await pool.query('SELECT ack_at FROM ticket_crew WHERE id=$1',[crew])).rows[0].ack_at;
   expect(originalAckAt).toBeInstanceOf(Date);return output;
  },async()=>{expect((await pool.query('SELECT ack_status FROM ticket_crew WHERE id=$1',[crew])).rows[0].ack_status).toBe('pending');});
  const saved=(await pool.query('SELECT ack_status,ack_note,ack_at FROM ticket_crew WHERE id=$1',[crew])).rows[0];expect(saved).toMatchObject({ack_status:'confirmed',ack_note:input.note,ack_at:expect.any(Date)});
  expect(saved.ack_at).toEqual(originalAckAt);
  expect((await pool.query('SELECT count(*)::int AS count FROM ticket_crew WHERE ticket_id=$1 AND employee_id=$2',[ticket,f.person])).rows[0].count).toBe(1);
 });
 it('confirms one own-account notification read without marking another notification or a foreign account notification',async()=>{
  const f=await fixture(),foreign=await fixture();
  const insert=async(userId:number)=>(await pool.query("INSERT INTO notifications(user_id,type,title) VALUES($1,'synthetic','Synthetic read status') RETURNING id",[userId])).rows[0].id as number;
  const own=await insert(f.userId),untouched=await insert(f.userId),outside=await insert(foreign.userId);
  const input={notificationId:own,markAll:false};
  const saved=await confirmedCase(f,'mark_notifications_read',input,raw=>runWriteTool('mark_notifications_read',raw,f.session),async()=>{expect((await pool.query('SELECT is_read FROM notifications WHERE id=$1',[own])).rows[0].is_read).toBe(false);});
  expect(saved).toMatchObject({ok:true,marked:1,notificationId:own});
  for(const id of [own,untouched,outside])expect((await pool.query('SELECT is_read FROM notifications WHERE id=$1',[id])).rows[0].is_read).toBe(id===own);
  const denied=JSON.parse(await runWriteTool('mark_notifications_read',{notificationId:outside,markAll:false,confirmed:true},f.session));expect(denied.error).toBeTruthy();
  expect((await pool.query('SELECT is_read FROM notifications WHERE id=$1',[outside])).rows[0].is_read).toBe(false);
 });
 it('confirms an own-driver trip pause through the canonical route and persists one version change without claiming device collection or arrival',async()=>{
  const f=await fixture(true),tripId=randomUUID();
  await pool.query("INSERT INTO field_trips(id,operation_id,owner_org_type,owner_org_id,driver_user_id,site_location_id,destination_source) VALUES($1,$2,'vendor',$3,$4,$5,'site_pin')",[tripId,randomUUID(),f.vendor,f.userId,f.site]);
  const input={action:'pause',resourceId:tripId,operationId:randomUUID(),payload:{expectedVersion:1}};
  const saved=await confirmedCase(f,'confirm_field_trips_action',input,raw=>canonicalPost(f,'confirm_field_trips_action',raw),async()=>{expect((await pool.query('SELECT tracking_state,version FROM field_trips WHERE id=$1',[tripId])).rows[0]).toEqual({tracking_state:'active',version:1});});
  expect(saved.trackingState).toBe('paused');
  expect((await pool.query('SELECT tracking_state,presence_state,version,paused_at,completed_at FROM field_trips WHERE id=$1',[tripId])).rows[0]).toMatchObject({tracking_state:'paused',presence_state:'en_route',version:2,paused_at:expect.any(Date),completed_at:null});
  expect((await pool.query('SELECT count(*)::int AS count FROM field_trip_location_points WHERE trip_id=$1',[tripId])).rows[0].count).toBe(0);
 });
});
