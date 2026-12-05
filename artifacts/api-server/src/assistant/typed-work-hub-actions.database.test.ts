import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {afterAll,beforeAll,describe,expect,it,vi} from 'vitest';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import type {AskVMutationScope} from './askv-idempotency';
import type {VoiceWorkflow} from './tool-packs';

// Only delivery is stubbed. No product authority, command executor, SQL,
// typed confirmation or durable idempotency implementation is replaced.
vi.mock('../routes/notifications',()=>({notifyUsers:vi.fn(async()=>0)}));
const isolated=process.env.VNDRLY_TEST_DB_MODE==='fresh-local'&&process.env.VNDRLY_ISOLATED_TEST_DB==='1';
if(isolated)assertFreshLocalTestDatabaseEnvironment(process.env);

describe.skipIf(!isolated)('Typed Work Hub confirmed actions with canonical SQL and fresh-process replay',()=>{
 let database:typeof import('@workspace/db');
 let typed:typeof import('./askv-pending-confirmation');
 let runtime:typeof import('./work-hub-tool-runtime');
 let idempotency:typeof import('./askv-idempotency');
 let packs:typeof import('./tool-packs');
 let registry:typeof import('./tool-registry');
 let resolveContext:typeof import('../routes/auth')['resolveContext'];
 let app:express.Express;
 const originalWorkHubEnabled=process.env.WORK_HUB_ENABLED;
 afterAll(()=>{if(originalWorkHubEnabled===undefined)delete process.env.WORK_HUB_ENABLED;else process.env.WORK_HUB_ENABLED=originalWorkHubEnabled;});
 beforeAll(async()=>{
  assertFreshLocalTestDatabaseEnvironment(process.env);
  process.env.WORK_HUB_ENABLED='1';
  database=await import('@workspace/db');
  [typed,runtime,idempotency,packs,registry]=await Promise.all([import('./askv-pending-confirmation'),import('./work-hub-tool-runtime'),import('./askv-idempotency'),import('./tool-packs'),import('./tool-registry')]);
  resolveContext=(await import('../routes/auth')).resolveContext;
  const routers=await Promise.all([import('../routes/workHubCollaboration'),import('../routes/workHubScheduling'),import('../routes/workHubFileLibrary'),import('../routes/workHubGovernance')]);
  app=express().use(express.json()).use(cookieParser());for(const router of routers)app.use(router.default);attachTestErrorMiddleware(app);
 });
 async function actor(){
  const tag=randomUUID(),pool=database.pool;
  const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed workflow '+tag])).rows[0].id as number;
  const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'unusable-fixture','vendor','Synthetic isolated office administrator') RETURNING id",[tag])).rows[0].id as number;
  const person=(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'office','Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId])).rows[0].id;
  const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,'admin',$3) RETURNING id",[userId,vendor,person])).rows[0].id;
  await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
  const {eq}=await import('drizzle-orm');const [user]=await database.db.select().from(database.usersTable).where(eq(database.usersTable.id,userId));
  const session={...await resolveContext(user!),userId,sv:1} as SessionPayload;
  expect(session).toMatchObject({vendorId:vendor,membershipRole:'admin'});
  return {vendor,userId,session,cookie:buildTestCookie(session)};
 }
 type Actor=Awaited<ReturnType<typeof actor>>;
 function envelope(f:Actor,fields:Record<string,unknown>){return {operationId:randomUUID(),owner:{type:'vendor',id:f.vendor},context:{kind:'organization',id:f.vendor},...fields};}
 async function restartedReplay(scope:AskVMutationScope){
  const guardUrl=new URL('../../../../scripts/fresh-test-database.mjs',import.meta.url).href;
  const moduleUrl=new URL('./askv-idempotency.ts',import.meta.url).href;
  const code=`const {assertFreshLocalTestDatabaseEnvironment}=await import(${JSON.stringify(guardUrl)});assertFreshLocalTestDatabaseEnvironment(process.env);const {runPersistentAskVMutation}=await import(${JSON.stringify(moduleUrl)});const replay=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('Fresh-process replay attempted a second canonical mutation')});console.log('REPLAY_RESULT:'+JSON.stringify(replay));const {pool}=await import('@workspace/db');await pool.end();`;
  const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
  const line=stdout.split(/\r?\n/).find(x=>x.startsWith('REPLAY_RESULT:'));expect(line).toBeTruthy();return JSON.parse(line!.slice('REPLAY_RESULT:'.length));
 }
 async function confirmed(f:Actor,workflow:VoiceWorkflow,name:string,input:Record<string,unknown>,snapshot:()=>Promise<unknown>){
  // Consult the actual authenticated role/tool union, including mutations.
  const offered=packs.toolsForRealtime({role:f.session.role,membershipRole:f.session.membershipRole,path:'/work-hub',workflow});
  expect(offered.some(tool=>tool.name===name),`${workflow} actual vendor administrator tool union`).toBe(true);
  expect(registry.findAskVTool(name)).toMatchObject({mutating:true,confirmation:'required'});
  expect(runtime.resolveExecutableWorkHubToolRequest(name,input,false,f.session)).toMatchObject({requiresConfirmation:true});
  let executions=0;
  const action={name,input,session:f.session,conversationId:f.userId,turnId:1,contextKey:`/work-hub/${workflow}`,phrase:`Prepare the exact synthetic ${workflow} action`,execute:async(raw:unknown)=>{
   executions++;const mapped=runtime.resolveExecutableWorkHubToolRequest(name,raw,true,f.session);
   if(!mapped||'error'in mapped)throw Error('No executable canonical request: '+JSON.stringify(mapped));
   const response=await request(app)[mapped.method.toLowerCase() as 'post'|'put'|'patch'|'delete'|'get'](mapped.path).set('Cookie',f.cookie).send(mapped.body);
   expect([200,201],JSON.stringify(response.body)).toContain(response.status);return JSON.stringify(response.body);
  }};
  const before=await snapshot(),preview=JSON.parse(await typed.runBoundTypedAskVTool(action));
  expect(preview.requiresConfirmation).toBe(true);expect(executions).toBe(0);expect(await snapshot()).toEqual(before);
  const pending=typed.typedAskVPendingAction(f.session,f.userId,action.contextKey)!;expect(pending.arguments).toEqual(input);
  const approval={...action,input:pending.arguments,turnId:2,phrase:'Confirm'};
  const saved=await typed.runBoundTypedAskVTool(approval),after=await snapshot();expect(executions).toBe(1);expect(after).not.toEqual(before);
  expect(await typed.runBoundTypedAskVTool(approval)).toBe(saved);expect(executions).toBe(1);
  const scope={userId:f.userId,organizationKey:typed.organizationKeyFromSession(f.session),sessionId:`conversation:${f.userId}`,key:preview.confirmationReference,fingerprint:idempotency.mutationIdempotencyKey(f.userId,name,input)};
  expect(await idempotency.readPersistentAskVMutationResult(scope)).toBe(saved);
  const replay=await restartedReplay(scope);expect(replay.hit).toBe(true);expect(replay.value).toBe(saved);expect(await snapshot()).toEqual(after);
  return {saved:JSON.parse(saved),after};
 }
 it('collaboration: saves only this actor navigation preferences after confirmation and replays from a fresh process',async()=>{
  const f=await actor(),payload={pinned:['synthetic-work-hub'],order:['tasks','calendar'],favorites:[],muted:[],drafts:{},lastConversationId:null};
  const snapshot=async()=>(await database.pool.query('SELECT user_id,preferences FROM work_hub_preferences WHERE user_id=$1',[f.userId])).rows;
  const result=await confirmed(f,'collaboration','set_work_hub_preferences',envelope(f,{payload}),snapshot);
  expect(result.after).toEqual([{user_id:f.userId,preferences:payload}]);
  const read=await request(app).get('/work-hub/preferences').set('Cookie',f.cookie).expect(200);expect(read.body).toMatchObject(payload);
 });
 it('scheduling: changes exact host availability once with version CAS and a durable receipt',async()=>{
  const f=await actor();
  const typeId=(await database.pool.query("INSERT INTO work_hub_scheduling_types(owner_org_type,owner_org_id,host_user_id,title,duration_minutes,timezone) VALUES('vendor',$1,$2,'Synthetic availability',30,'America/Chicago') RETURNING id",[f.vendor,f.userId])).rows[0].id;
  const windows=[{startsAt:'2027-01-12T15:00:00.000Z',endsAt:'2027-01-12T17:00:00.000Z'}];
  const input=envelope(f,{action:'set_availability',meetingTypeId:typeId,expectedVersion:1,payload:{windows}});
  const snapshot=async()=>({type:(await database.pool.query('SELECT version FROM work_hub_scheduling_types WHERE id=$1',[typeId])).rows[0],windows:(await database.pool.query('SELECT starts_at,ends_at FROM work_hub_scheduling_availability WHERE type_id=$1 ORDER BY starts_at',[typeId])).rows});
  await confirmed(f,'scheduling','manage_work_hub_scheduling',input,snapshot);
  expect(await snapshot()).toEqual({type:{version:2},windows:[{starts_at:new Date(windows[0].startsAt),ends_at:new Date(windows[0].endsAt)}]});
  expect((await database.pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='scheduling.availability.update'",[f.userId,input.operationId])).rows[0].count).toBe(1);
 });
 it('files: favorites a synthetic existing document without storage/upload/network effects and cannot duplicate the saved favorite on restart',async()=>{
  const f=await actor(),documentId=randomUUID();
  await database.pool.query("INSERT INTO work_hub_file_library(id,org_type,org_id,kind,record_key,created_by,data) VALUES($1::uuid,'vendor',$2,'document',$1::text,$3,$4::jsonb)",[documentId,f.vendor,f.userId,JSON.stringify({scope:'company',name:'Synthetic fixture metadata.txt',state:'active',versions:[],currentFileId:null})]);
  const snapshot=async()=>(await database.pool.query("SELECT id,created_by,data FROM work_hub_file_library WHERE org_type='vendor' AND org_id=$1 AND kind='favorite' AND created_by=$2 ORDER BY id",[f.vendor,f.userId])).rows;
  const input=envelope(f,{action:'favorite',fileId:documentId,payload:{}});
  await confirmed(f,'files','manage_work_hub_file',input,snapshot);
  expect((await database.pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='file-library.favorite'",[f.userId,input.operationId])).rows[0].count).toBe(1);
  expect(await snapshot()).toEqual([expect.objectContaining({created_by:f.userId,data:{documentId,active:true}})]);
  expect((await database.pool.query("SELECT data FROM work_hub_file_library WHERE id=$1",[documentId])).rows[0].data).toEqual({scope:'company',name:'Synthetic fixture metadata.txt',state:'active',versions:[],currentFileId:null});
 });
 it('administration: creates a company-scoped legal hold after confirmation with real authority, SQL and fresh-process replay',async()=>{
  const f=await actor(),reason='Synthetic isolated retention investigation';
  const input=envelope(f,{action:'create',payload:{subject:{type:'organization',id:String(f.vendor)},reason}});
  const snapshot=async()=>(await database.pool.query('SELECT id,owner_org_type,owner_org_id,subject_type,subject_id,reason,created_by_id,released_at FROM work_hub_legal_holds WHERE owner_org_type=\'vendor\' AND owner_org_id=$1 ORDER BY id',[f.vendor])).rows;
  await confirmed(f,'administration','manage_work_hub_legal_hold',input,snapshot);
  expect(await snapshot()).toEqual([expect.objectContaining({owner_org_type:'vendor',owner_org_id:f.vendor,subject_type:'organization',subject_id:String(f.vendor),reason,created_by_id:f.userId,released_at:null})]);
  expect((await database.pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='retention.hold.create'",[f.userId,input.operationId])).rows[0].count).toBe(1);
 });
});
