import {randomUUID} from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';

// Delivery/provider work is excluded. Domain authorization, transactions, receipts
// and the typed confirmation/idempotency wrapper remain the production code.
vi.mock('../work-hub/feature-access',()=>({isWorkHubEnabled:async()=>true}));
vi.mock('../routes/notifications',()=>({notifyUsers:vi.fn(async()=>0)}));
vi.mock('../work-hub/meeting-live-recap-worker',()=>({scheduleMeetingRecap:vi.fn()}));
vi.mock('../work-hub/device-coordinator',async original=>{
 const actual=await original<typeof import('../work-hub/device-coordinator')>();
 return {...actual,deviceCoordinator:{...actual.deviceCoordinator,publishUserEvent:vi.fn(async()=>undefined)}};
});

const isolated=process.env.VNDRLY_TEST_DB_MODE==='fresh-local'&&process.env.VNDRLY_ISOLATED_TEST_DB==='1';
if(isolated)assertFreshLocalTestDatabaseEnvironment(process.env);

describe.skipIf(!isolated)('Typed Calls and Meetings through canonical isolated HTTP routes',()=>{
 let database:typeof import('@workspace/db');
 let runtime:typeof import('./work-hub-tool-runtime');
 let typed:typeof import('./askv-pending-confirmation');
 let resolveContext:typeof import('../routes/auth')['resolveContext'];
 let app:express.Express;
 beforeAll(async()=>{
  assertFreshLocalTestDatabaseEnvironment(process.env);
  database=await import('@workspace/db');
  [runtime,typed]=await Promise.all([import('./work-hub-tool-runtime'),import('./askv-pending-confirmation')]);
  resolveContext=(await import('../routes/auth')).resolveContext;
  const [calls,meetings]=await Promise.all([import('../routes/workHubCalls'),import('../routes/workHubMeetings')]);
  app=express().use(express.json()).use(cookieParser()).use(calls.default).use('/work-hub/meetings',meetings.default);
  attachTestErrorMiddleware(app);
 });
 async function actor(existingVendor?:number){
  const tag=randomUUID(),pool=database.pool;
  const vendor=existingVendor??(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed calls meetings '+tag])).rows[0].id as number;
  const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'unusable-fixture','vendor','Synthetic isolated host') RETURNING id",[tag])).rows[0].id as number;
  const person=(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'office','Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId])).rows[0].id;
  const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,'admin',$3) RETURNING id",[userId,vendor,person])).rows[0].id;
  await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
  const {eq}=await import('drizzle-orm');
  const [user]=await database.db.select().from(database.usersTable).where(eq(database.usersTable.id,userId));
  const session={...await resolveContext(user!),userId,sv:1} as SessionPayload;
  expect(session).toMatchObject({vendorId:vendor,membershipRole:'admin'});
  return {vendor,userId,session,cookie:buildTestCookie(session)};
 }
 type Actor=Awaited<ReturnType<typeof actor>>;
 async function meeting(owner:Actor){
  const title='Synthetic isolated meeting '+randomUUID();
  const meetingId=(await database.pool.query("INSERT INTO work_hub_meetings(owner_org_type,owner_org_id,title,timezone,created_by_id) VALUES('vendor',$1,$2,'America/Chicago',$3) RETURNING id",[owner.vendor,title,owner.userId])).rows[0].id as string;
  const occurrenceId=(await database.pool.query("INSERT INTO work_hub_meeting_occurrences(meeting_id,starts_at,status) VALUES($1,now(),'active') RETURNING id",[meetingId])).rows[0].id as string;
  await database.pool.query("INSERT INTO work_hub_meeting_participants(occurrence_id,user_id,role,rsvp) VALUES($1,$2,'host','accepted')",[occurrenceId,owner.userId]);
  return {meetingId,occurrenceId,title};
 }
 async function http(owner:Actor,name:string,input:unknown,authorized:boolean){
  const mapped=runtime.resolveExecutableWorkHubToolRequest(name,input,authorized,owner.session);
  if(!mapped||'error'in mapped)throw Error('No canonical HTTP request: '+JSON.stringify(mapped));
  const response=await request(app)[mapped.method.toLowerCase() as 'get'|'post'|'put'|'patch'|'delete'](mapped.path).set('Cookie',owner.cookie).send(mapped.body);
  return response;
 }
 it('requires a later typed confirmation before saving availability and preserves the actual saved speed dial',async()=>{
  const f=await actor(),contact=await actor(f.vendor);
  await database.pool.query('INSERT INTO work_hub_call_settings(user_id,available,speed_dial) VALUES($1,true,$2::jsonb)',[f.userId,JSON.stringify([contact.userId])]);
  let writes=0;
  const action={name:'set_work_hub_call_availability',input:{available:false,operationId:randomUUID(),owner:{type:'vendor',id:f.vendor},context:{kind:'organization',id:f.vendor}},session:f.session,conversationId:f.userId,turnId:1,contextKey:'/work-hub/chat',phrase:'Make me unavailable for internal calls',execute:async(input:unknown)=>{
   writes++;const res=await http(f,'set_work_hub_call_availability',input,true);expect(res.status,JSON.stringify(res.body)).toBe(200);return JSON.stringify(res.body);
  }};
  expect(runtime.resolveExecutableWorkHubToolRequest(action.name,action.input,false,f.session)).toMatchObject({requiresConfirmation:true});
  const preview=JSON.parse(await typed.runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(writes).toBe(0);
  expect((await database.pool.query('SELECT available FROM work_hub_call_settings WHERE user_id=$1',[f.userId])).rows[0].available).toBe(true);
  const pending=typed.typedAskVPendingAction(f.session,f.userId,action.contextKey)!;expect(pending.arguments).toEqual(action.input);
  const confirmed={...action,input:pending.arguments,turnId:2,phrase:'Confirm'};
  const saved=await typed.runBoundTypedAskVTool(confirmed);expect(writes).toBe(1);
  const readback=await request(app).get('/work-hub/calls/settings').set('Cookie',f.cookie).expect(200);
  expect(readback.body).toMatchObject({available:false,speedDial:[contact.userId]});
  expect((await database.pool.query('SELECT available,speed_dial FROM work_hub_call_settings WHERE user_id=$1',[f.userId])).rows[0]).toEqual({available:false,speed_dial:[contact.userId]});
  expect(await typed.runBoundTypedAskVTool(confirmed)).toBe(saved);expect(writes).toBe(1);
 });
 it('reads actual call history through the typed read wrapper, isolates outsiders and proves GET expiry only in this disposable database',async()=>{
  const f=await actor(),recipient=await actor(f.vendor),outsider=await actor(),m=await meeting(f);
  const callId=(await database.pool.query("INSERT INTO work_hub_calls(caller_user_id,recipient_user_id,occurrence_id,status,created_at) VALUES($1,$2,$3,'ringing',now()-interval '2 minutes') RETURNING id",[f.userId,recipient.userId,m.occurrenceId])).rows[0].id;
  let reads=0;
  const result=JSON.parse(await typed.runBoundTypedAskVTool({name:'get_work_hub_calls',input:{direction:'all'},session:f.session,conversationId:f.userId,turnId:1,contextKey:'/work-hub/chat',phrase:'Read my internal call history',execute:async input=>{reads++;const res=await http(f,'get_work_hub_calls',input,false);expect(res.status,JSON.stringify(res.body)).toBe(200);return JSON.stringify(res.body);}}));
  expect(reads).toBe(1);expect(result).toEqual(expect.arrayContaining([expect.objectContaining({id:callId,status:'missed'})]));
  expect((await database.pool.query('SELECT status,ended_at FROM work_hub_calls WHERE id=$1',[callId])).rows[0]).toMatchObject({status:'missed',ended_at:expect.any(Date)});
  expect((await database.pool.query('SELECT status FROM work_hub_meeting_occurrences WHERE id=$1',[m.occurrenceId])).rows[0].status).toBe('ended');
  const hidden=await http(outsider,'get_work_hub_calls',{direction:'all'},false);expect(hidden.status).toBe(200);expect(hidden.body).toEqual([]);
 });
 it('confirms an exact meeting V invitation through the canonical handler, replays one receipt and never accepts consent or starts capture',async()=>{
  const f=await actor(),m=await meeting(f),operationId=randomUUID();let writes=0;
  const input={action:'set_assistant',owner:{type:'vendor',id:f.vendor},context:{kind:'organization',id:f.vendor},occurrenceId:m.occurrenceId,operationId,payload:{expectedVersion:0,invited:true}};
  const action={name:'manage_work_hub_meeting',input,session:f.session,conversationId:f.userId,turnId:1,contextKey:'/work-hub/meetings',phrase:'Invite V to this exact meeting',execute:async(raw:unknown)=>{writes++;const res=await http(f,'manage_work_hub_meeting',raw,true);expect(res.status,JSON.stringify(res.body)).toBe(200);return JSON.stringify(res.body);}};
  const preview=JSON.parse(await typed.runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(writes).toBe(0);
  expect((await database.pool.query('SELECT askv_invited_at FROM work_hub_meeting_occurrences WHERE id=$1',[m.occurrenceId])).rows[0].askv_invited_at).toBeNull();
  const pending=typed.typedAskVPendingAction(f.session,f.userId,action.contextKey)!;
  const confirmed={...action,input:pending.arguments,turnId:2,phrase:'Confirm'};
  const saved=await typed.runBoundTypedAskVTool(confirmed);expect(writes).toBe(1);
  const actual=(await database.pool.query('SELECT askv_invited_at,askv_invited_by_id,transcript_state,recording_state,runtime FROM work_hub_meeting_occurrences WHERE id=$1',[m.occurrenceId])).rows[0];
  expect(actual).toMatchObject({askv_invited_at:expect.any(Date),askv_invited_by_id:f.userId,transcript_state:'waiting_for_consent',recording_state:'off'});
  expect(await typed.runBoundTypedAskVTool(confirmed)).toBe(saved);expect(writes).toBe(1);
  const canonicalReplay=await http(f,'manage_work_hub_meeting',input,true);expect(canonicalReplay.status,JSON.stringify(canonicalReplay.body)).toBe(200);expect(canonicalReplay.body).toEqual(JSON.parse(saved));
  const catchup=JSON.parse(await typed.runBoundTypedAskVTool({name:'get_work_hub_meeting_catchup',input:{occurrenceId:m.occurrenceId},session:f.session,conversationId:f.userId,turnId:3,contextKey:action.contextKey,phrase:'Read this meeting after inviting V',execute:async raw=>{const res=await http(f,'get_work_hub_meeting_catchup',raw,false);expect(res.status,JSON.stringify(res.body)).toBe(200);return JSON.stringify(res.body);}}));
  expect(catchup).toMatchObject({meeting:{id:m.meetingId,title:m.title},myConsent:'pending',transcription:false,assistantInvitationVersion:1});
  expect((await database.pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='meeting.askv'",[f.userId,operationId])).rows[0].count).toBe(1);
  for(const table of ['work_hub_meeting_consents','work_hub_meeting_attendance','work_hub_audio_leases'])expect((await database.pool.query(`SELECT count(*)::int AS count FROM ${table} WHERE occurrence_id=$1`,[m.occurrenceId])).rows[0].count).toBe(0);
 });
 it('does not let a valid unrelated company session read or mutate the private meeting',async()=>{
  const owner=await actor(),outsider=await actor(),m=await meeting(owner),operationId=randomUUID();
  const res=await http(outsider,'manage_work_hub_meeting',{action:'set_assistant',occurrenceId:m.occurrenceId,operationId,payload:{expectedVersion:0,invited:true}},true);
  expect([403,404]).toContain(res.status);
  const read=await http(outsider,'get_work_hub_meeting_catchup',{occurrenceId:m.occurrenceId},false);expect([403,404]).toContain(read.status);
  expect((await database.pool.query('SELECT askv_invited_at FROM work_hub_meeting_occurrences WHERE id=$1',[m.occurrenceId])).rows[0].askv_invited_at).toBeNull();
  expect((await database.pool.query('SELECT count(*)::int AS count FROM work_hub_client_operations WHERE operation_id=$1',[operationId])).rows[0].count).toBe(0);
 });
});
