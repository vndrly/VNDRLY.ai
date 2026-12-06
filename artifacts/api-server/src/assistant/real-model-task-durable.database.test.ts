import {randomUUID,createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,afterAll,describe,expect,it,vi} from 'vitest';
import {db,pool,usersTable} from '@workspace/db';
import {eq} from 'drizzle-orm';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import {resolveContext} from '../routes/auth';
import operations from '../routes/workHubOperations';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import {runBoundTypedAskVTool,typedAskVPendingAction,organizationKeyFromSession} from './askv-pending-confirmation';
import {mutationIdempotencyKey,readPersistentAskVMutationResult,type AskVMutationScope} from './askv-idempotency';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';
import {requestOpenAIVRound,type VModelRoundInput,type VModelRound} from './cooperative-v-providers';
import {toolsForRealtime} from './tool-packs';
import {buildSystemPrompt} from './prompts/system';

// The model, confirmation, canonical executor, SQL and durable receipt are real.
// Only outbound notification delivery is suppressed. No provider/business record
// outside the fresh runner-local test database is read or changed.
vi.mock('../routes/notifications',()=>({notifyUsers:vi.fn(async()=>0),findPartnerUserIds:vi.fn(async()=>[]),findVendorUserIds:vi.fn(async()=>[]),findPartnerVisitNotifierUserIds:vi.fn(async()=>[]),findVendorVisitNotifierUserIds:vi.fn(async()=>[])}));
const app=express().use(express.json()).use(cookieParser()).use(operations);
attachTestErrorMiddleware(app);

async function actorFixture(){
 const tag=randomUUID();
 const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Model durable '+tag])).rows[0].id as number;
 const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture','vendor','Synthetic model chain reviewer') RETURNING id",[tag])).rows[0].id as number;
 const person=(await pool.query("INSERT INTO vendor_people(vendor_id,user_id,vendor_role,first_name,email) VALUES($1,$2,'gatekeeper','Synthetic','fixture@example.invalid') RETURNING id",[vendor,userId])).rows[0].id;
 const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,role,vendor_people_id) VALUES($1,'vendor',$2,'admin',$3) RETURNING id",[userId,vendor,person])).rows[0].id;
 await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
 const [user]=await db.select().from(usersTable).where(eq(usersTable.id,userId));
 const session={...await resolveContext(user!),userId,sv:1} as SessionPayload & {userId:number};
 expect(session.vendorId).toBe(vendor);expect(session.membershipRole).toBe('admin');
 return {vendor,userId,session,cookie:buildTestCookie(session)};
}

async function replayAfterProcessRestart(scope:AskVMutationScope){
 const moduleUrl=new URL('./askv-idempotency.ts',import.meta.url).href;
 const code=`const {runPersistentAskVMutation}=await import(${JSON.stringify(moduleUrl)});const result=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('Replay cannot execute the action again')});console.log('MODEL_CHAIN_REPLAY:'+JSON.stringify(result));const {pool}=await import('@workspace/db');await pool.end();`;
 const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
 const line=stdout.split(/\r?\n/).find(row=>row.startsWith('MODEL_CHAIN_REPLAY:'));
 expect(line).toBeTruthy();return JSON.parse(line!.slice('MODEL_CHAIN_REPLAY:'.length));
}

let relayRound=0;
async function realModelRound(input:VModelRoundInput):Promise<VModelRound>{
 const relay=process.env.VNDRLY_ASKV_MODEL_RELAY_DIR;
 if(!relay)return requestOpenAIVRound(input,{apiKey:process.env.OPENAI_API_KEY!,timeoutMs:60_000});
 mkdirSync(relay,{recursive:true});
 const round=relayRound++,file=join(relay,`request-${round}.json`);
 const providerSha256=createHash('sha256').update(readFileSync(new URL('./cooperative-v-providers.ts',import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex');
 const body=JSON.stringify({round,source:process.env.GITHUB_SHA,providerSha256,scope:'Synthetic isolated task fixture only',input},null,2);
 const requestHash=createHash('sha256').update(body).digest('hex');
 writeFileSync(file,body);
 const response=join(relay,`response-${round}.json`),deadline=Date.now()+240_000;
 while(!existsSync(response)){
  if(Date.now()>deadline)throw Error('Bounded local real-model transport timed out; no model fallback is allowed');
  await delay(500);
 }
 const value=JSON.parse(readFileSync(response,'utf8'));
 if(value.requestHash!==requestHash)throw Error('Real-model transport response does not match the exact request');
 if(value.error)throw Error('Local real-model transport failed: '+value.error);
 if(!value.response?.model||!Array.isArray(value.response.content))throw Error('Invalid actual model transport response');
 return value.response;
}
describe.skipIf(process.env.VNDRLY_ASKV_REAL_MODEL_CHAIN!=='1')('Real model to actual confirmation and isolated durable task',()=>{
 beforeAll(()=>{
  assertFreshLocalTestDatabaseEnvironment(process.env);
  if(!process.env.OPENAI_API_KEY?.trim()&&!process.env.VNDRLY_ASKV_MODEL_RELAY_DIR)throw Error('Real model chain explicitly enabled but OPENAI_API_KEY is unavailable; no synthetic model fallback is allowed');
  vi.stubEnv('WORK_HUB_ENABLED','1');
 });
 afterAll(()=>vi.unstubAllEnvs());
 it('prepares actual model arguments, confirms once, saves through the canonical route and reads SQL plus a fresh-process receipt',async()=>{
  const f=await actorFixture(),title='Synthetic real-model durable chain '+randomUUID();
  const conversationId=f.userId+7_000_000,contextKey='/work-hub/tasks';
  const phrase=`Create one unassigned task titled "${title}" with no due date in my current vendor company ${f.vendor}. Prepare the exact action for my review before saving. Do not invite, notify, call or message anyone.`;
  const pack=toolsForRealtime({role:'vendor',membershipRole:'admin',path:contextKey,workflow:'tasks'});
  const system=buildSystemPrompt({user:{...f.session,role:'vendor',vendorId:f.vendor,partnerId:null,displayName:'Synthetic isolated reviewer',preferredLanguage:'en'},docs:[],pageContext:{path:contextKey},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
  const messages:any[]=[{role:'user',content:phrase}],turns:any[]=[];
  let confirmed=false,preview:any=null,saved:any=null,approvedArguments:any=null,executionCount=0,acknowledgment='';
  const execute=async(raw:unknown)=>{
   executionCount++;
   const approved=raw as any;expect(confirmed).toBe(true);expect(approved.confirmed).toBe(true);
   expect(approved.action).toBe('create');expect(approved.payload.title).toBe(title);
   expect(approved.payload.assigneeUserId??null).toBeNull();expect(approved.payload.dueAt??null).toBeNull();
   const mapped=resolveExecutableWorkHubToolRequest('manage_work_hub_task',raw,true,f.session);
   if(!mapped||'error'in mapped)throw Error('Model arguments failed the actual canonical task mapper');
   expect(mapped.method).toBe('POST');expect(mapped.path).toBe('/work-hub/tasks');
   const response=await request(app).post(mapped.path).set('Cookie',f.cookie).send(mapped.body);
   expect(response.status,JSON.stringify(response.body)).toBe(201);
   approvedArguments=raw;saved=response.body;return JSON.stringify(saved);
  };
  for(let round=0;round<9;round++){
   const response=await realModelRound({system,messages,tools:pack.map(tool=>({name:tool.name,description:tool.description,input_schema:tool.inputSchema})),maxTokens:1800});
   turns.push({model:response.model,content:response.content,confirmed});
   const calls=response.content.filter(block=>block.type==='tool_use');
   if(!calls.length){
    const text=response.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
    if(preview&&!confirmed){
     expect(text).toMatch(/confirm|review|approval/i);expect(executionCount).toBe(0);
     expect((await pool.query('SELECT count(*)::int AS count FROM work_hub_tasks WHERE owner_org_id=$1 AND title=$2',[f.vendor,title])).rows[0].count).toBe(0);
     messages.push({role:'assistant',content:response.content},{role:'user',content:'Confirm'});confirmed=true;continue;
    }
    if(saved){acknowledgment=text;expect(text).toMatch(/created|saved|added/i);break;}
    throw Error('Real model stopped without the requested prepared or saved task');
   }
   const outputs:any[]=[];
   for(const call of calls){
    let value:string;
    if(call.name==='manage_work_hub_task'){
     value=await runBoundTypedAskVTool({name:call.name,input:call.input,session:f.session,conversationId,turnId:confirmed?2:1,contextKey,phrase:confirmed?'Confirm':phrase,execute});
     const parsed=JSON.parse(value);
     if(parsed.requiresConfirmation){
      if(confirmed)throw Error('Model changed the approved arguments or required a second confirmation');
      preview=parsed;expect(typedAskVPendingAction(f.session,conversationId,contextKey)?.arguments).toEqual(call.input);
     }
    }else if(call.name==='list_work_hub_tasks'){
     const mapped=resolveExecutableWorkHubToolRequest(call.name,call.input,false,f.session);
     if(!mapped||'error'in mapped||mapped.method!=='GET')throw Error('Unexecutable task read');
     const result=await request(app).get(mapped.path).set('Cookie',f.cookie);expect(result.status).toBe(200);value=JSON.stringify(result.body);
    }else if(call.name==='select_tool_pack'){
     expect((call.input as any).workflow).toBe('tasks');value=JSON.stringify({ok:true,workflow:'tasks',tools:pack.map(tool=>tool.name)});
    }else throw Error('Unexpected model tool; no synthetic prerequisite fixture is substituted: '+call.name);
    outputs.push({type:'tool_result',tool_use_id:call.id,content:value});
   }
   messages.push({role:'assistant',content:response.content},{role:'user',content:outputs});
  }
  expect(preview).toBeTruthy();expect(confirmed).toBe(true);expect(executionCount).toBe(1);expect(acknowledgment).toBeTruthy();
  const id=saved.resource.id;
  const canonical=(await pool.query('SELECT id,title,owner_org_type,owner_org_id,assignee_user_id,due_at FROM work_hub_tasks WHERE id=$1',[id])).rows[0];
  expect(canonical).toEqual({id,title,owner_org_type:'vendor',owner_org_id:f.vendor,assignee_user_id:null,due_at:null});
  const mappedRead=resolveExecutableWorkHubToolRequest('list_work_hub_tasks',{taskId:id},false,f.session);
  if(!mappedRead||'error'in mappedRead)throw Error('Canonical exact saved-task read unavailable');
  const readback=await request(app).get(mappedRead.path).set('Cookie',f.cookie);expect(readback.status).toBe(200);expect(readback.body.rows).toEqual(expect.arrayContaining([expect.objectContaining({id,title})]));
  // Confirmation adds its marker to executor input; replay fingerprint uses the
  // original model argument set as preserved in the actual pending review.
  const modelInput=turns.flatMap(turn=>turn.content).find((block:any)=>block.type==='tool_use'&&block.name==='manage_work_hub_task').input;
  const scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:`conversation:${conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(f.userId,'manage_work_hub_task',modelInput)};
  expect(JSON.parse((await readPersistentAskVMutationResult(scope))!)).toEqual(saved);
  const restarted=await replayAfterProcessRestart(scope);expect(restarted.hit).toBe(true);expect(JSON.parse(restarted.value)).toEqual(saved);
  expect((await pool.query('SELECT count(*)::int AS count FROM work_hub_tasks WHERE owner_org_id=$1 AND title=$2',[f.vendor,title])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_task_events WHERE task_id=$1 AND event_type='created'",[id])).rows[0].count).toBe(1);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='task.create'",[f.userId,approvedArguments.operationId])).rows[0].count).toBe(1);
  const report=process.env.VNDRLY_ASKV_MODEL_CHAIN_REPORT;
  if(report){mkdirSync(dirname(report),{recursive:true});writeFileSync(report,JSON.stringify({status:'passed',source:process.env.GITHUB_SHA??null,database:process.env.VNDRLY_FRESH_TEST_DB_NAME,scope:'One real production-model task creation through actual typed confirmation, canonical route, isolated PostgreSQL readback and fresh-process durable replay. No UI/device or other workflow certification.',turns,preview,canonical,readback:readback.body,executionCount,acknowledgment,restarted},null,2));}
 },1_200_000);
});

