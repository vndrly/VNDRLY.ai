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
 const body=JSON.stringify({round,source:process.env.GITHUB_SHA,providerSha256,scope:'Synthetic isolated read acceptance fixture only',input},null,2);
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

const readReports:any[]=[];
async function modelRead(f:Awaited<ReturnType<typeof actorFixture>>,workflow:'assets'|'workforce',phrase:string,router:any,expected:number,window?:{startsAt:string;endsAt:string}){
 const readApp=express().use(express.json()).use(cookieParser()).use(router);
 const pack=toolsForRealtime({role:'vendor',membershipRole:'admin',path:'/work-hub/askv',workflow});
 const system=buildSystemPrompt({user:{...f.session,role:'vendor',vendorId:f.vendor,partnerId:null,displayName:'Synthetic isolated read reviewer',preferredLanguage:'en'},docs:[],pageContext:{path:'/work-hub/askv'},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
 const messages:any[]=[{role:'user',content:phrase}],turns:any[]=[],calls:any[]=[];let next:string|null=null,lastPage:any=null,answer='';const ids=new Set<string>();
 for(let round=0;round<10;round++){
  const response=await realModelRound({system,messages,tools:pack.map(t=>({name:t.name,description:t.description,input_schema:t.inputSchema})),maxTokens:2200});turns.push({model:response.model,content:response.content});
  const uses=response.content.filter(b=>b.type==='tool_use');if(!uses.length){answer=response.content.filter(b=>b.type==='text').map(b=>b.text).join('\n');break;}
  const outputs:any[]=[];for(const call of uses){
   if(call.name==='select_tool_pack'){expect((call.input as any).workflow).toBe(workflow);outputs.push({type:'tool_result',tool_use_id:call.id,content:JSON.stringify({ok:true,workflow,tools:pack.map(t=>t.name)})});continue;}
   expect(call.name).toBe(workflow==='assets'?'query_asset_custody':'query_workforce_coverage');
   const input=call.input as any;if(window){expect(Date.parse(input.startsAt)).toBe(Date.parse(window.startsAt));expect(Date.parse(input.endsAt)).toBe(Date.parse(window.endsAt));if(next)expect(input.cursor).toBe(next);else expect(input.cursor??null).toBeNull();}
   const mapped=resolveExecutableWorkHubToolRequest(call.name,call.input,false,f.session);if(!mapped||'error'in mapped||mapped.method!=='GET')throw Error('Only exact mapped canonical reads are allowed');
   const response=await request(readApp).get(mapped.path).set('Cookie',f.cookie);expect(response.status).toBe(200);const raw=response.body;lastPage=raw.page;expect(lastPage).toBeTruthy();const rows=workflow==='assets'?raw.assets:raw.coverage;
   for(const row of rows){expect(ids.has(row.id)).toBe(false);ids.add(row.id);}
   if(workflow==='assets')expect(raw.page).toMatchObject({total:expected,returnedCount:expected,complete:true,paginated:false,hasMore:false,nextCursor:null});
   next=lastPage.nextCursor;calls.push({name:call.name,input,returnedCount:rows.length,page:lastPage});outputs.push({type:'tool_result',tool_use_id:call.id,content:JSON.stringify(raw)});
  }
  messages.push({role:'assistant',content:response.content},{role:'user',content:outputs});
 }
 expect(answer).toBeTruthy();expect(answer.replaceAll(',','')).toContain(String(expected));expect(lastPage?.hasMore).toBe(false);expect(ids.size).toBe(expected);
 if(window)expect(calls.length).toBeGreaterThan(1);else {expect(answer).toMatch(/complete|all\b|entire/i);expect(answer).not.toMatch(/cannot confirm|can.t confirm|unable to confirm|not sure/i);}
 const result={workflow,status:'passed',database:process.env.VNDRLY_FRESH_TEST_DB_NAME,expected,rows:ids.size,source:process.env.GITHUB_SHA,turns,calls,answer};readReports.push(result);const out=process.env.VNDRLY_ASKV_MODEL_CHAIN_REPORT;if(out)writeFileSync(out,JSON.stringify({status:'passed',source:process.env.GITHUB_SHA,readReports},null,2));
}
describe.skipIf(process.env.VNDRLY_ASKV_REAL_MODEL_CHAIN!=='1')('actual model and isolated canonical read completeness',()=>{
 beforeAll(()=>{assertFreshLocalTestDatabaseEnvironment(process.env);vi.stubEnv('WORK_HUB_ENABLED','1');if(!process.env.VNDRLY_ASKV_MODEL_RELAY_DIR&&!process.env.OPENAI_API_KEY)throw Error('Actual provider required');});
 afterAll(()=>vi.unstubAllEnvs());
 it('uses the explicit complete authorized inventory count in the final model answer',async()=>{
  const f=await actorFixture(),s=await import('@workspace/db');
  await s.db.insert(s.assetsTable).values(Array.from({length:17},(_,i)=>({name:'Synthetic inventory '+i,category:'equipment',legalOwnerName:'Synthetic',responsibleOrgType:'vendor',responsibleOrgId:f.vendor})));
  const foreign=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','other@example.invalid') RETURNING id",['Foreign '+randomUUID()])).rows[0].id;
  await s.db.insert(s.assetsTable).values({name:'Foreign hidden asset',category:'equipment',legalOwnerName:'Other',responsibleOrgType:'vendor',responsibleOrgId:foreign});
  await modelRead(f,'assets','Read my saved company inventory and give the exact total. Explicitly tell me whether the result is complete and whether another page exists. Do not create, edit, check out or transfer anything.',(await import('../routes/implementationAAssets')).default,17);
 },1_200_000);
 it('follows actual signed cursors through over100 coverage rows for offset local-day boundaries',async()=>{
  const f=await actorFixture(),s=await import('@workspace/db'),startsAt='2026-11-01T00:00:00-05:00',endsAt='2026-11-08T00:00:00-06:00';
  const shifts=await s.db.insert(s.workHubShiftsTable).values(Array.from({length:104},(_,i)=>({ownerOrgType:'vendor',ownerOrgId:f.vendor,title:'Synthetic saved coverage '+i,createdById:f.userId,timezone:'America/Chicago',startsAt:new Date(i===103?Date.parse(startsAt)-3600000:Date.parse(startsAt)+3600000),endsAt:new Date(Date.parse(startsAt)+7200000)}))).returning();
  await s.db.insert(s.workforceCoverageRecordsTable).values(shifts.map(shift=>({shiftId:shift.id,vacancyOrigin:'synthetic'})));
  await modelRead(f,'workforce','Count every saved workforce coverage record overlapping November1 2026 at midnight America/Chicago through November8 at midnight, using explicit startsAt '+startsAt+' and endsAt '+endsAt+'. Fetch every continuation page before giving the exact total. Use at most100 records per page. Saved coverage only; do not assign anyone or infer physical attendance.',(await import('../routes/implementationAWorkforce')).default,104,{startsAt,endsAt});
 },1_200_000);
});
