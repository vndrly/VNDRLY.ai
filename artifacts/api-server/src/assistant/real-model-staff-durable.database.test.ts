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
import {readStaffProfiles,saveStaffProfile} from '../services/staff-profile-actions';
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
 const body=JSON.stringify({round,source:process.env.GITHUB_SHA,providerSha256,scope:'Synthetic isolated employee fixture only',input},null,2);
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
describe.skipIf(process.env.VNDRLY_ASKV_REAL_MODEL_CHAIN!=='1')('Real model employee profile confirmation and isolated durable save',()=>{
 beforeAll(()=>{assertFreshLocalTestDatabaseEnvironment(process.env);if(!process.env.OPENAI_API_KEY?.trim()&&!process.env.VNDRLY_ASKV_MODEL_RELAY_DIR)throw Error('Explicit real-model acceptance requires actual provider; no fallback');});
 it('reads a real new-profile baseline, prepares exact profile/access, confirms once and reads canonical SQL and fresh-process receipt',async()=>{
  const f=await actorFixture(),email=randomUUID()+'@example.invalid',conversationId=f.userId+8100000,contextKey='/vendor/field-employees';
  const phrase='Create an employee staff profile for Synthetic Chainkeeper, email '+email+', phone null, job title Gatekeeper, photo null, profile roles [Gatekeeper], operational access [gatekeeper], no sites. Read the new-profile baseline first. This is a staff profile only: do not create a login, send an invitation, notify or message anyone. Prepare exact fields for review before saving.';
  const pack=toolsForRealtime({role:'vendor',membershipRole:'admin',path:contextKey,workflow:'workforce'});
  const system=buildSystemPrompt({user:{...f.session,role:'vendor',vendorId:f.vendor,partnerId:null,displayName:'Synthetic isolated reviewer',preferredLanguage:'en'},docs:[],pageContext:{path:contextKey},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
  const messages:any[]=[{role:'user',content:phrase}],turns:any[]=[];
  let confirmed=false,preview:any=null,saved:any=null,baseline:any=null,modelInput:any=null,command:any=null,executionCount=0,acknowledgment='';
  const execute=async(raw:unknown)=>{
   expect(confirmed).toBe(true);executionCount++;
   const args=raw as any;expect(args.profile).toEqual({firstName:'Synthetic',lastName:'Chainkeeper',email,phone:null,jobTitle:'Gatekeeper',photoUrl:null,roles:['Gatekeeper']});expect(args.access).toEqual({operationalRoles:['gatekeeper'],siteLocationIds:[]});expect(args.profileId).toBeNull();expect(args.expectedFingerprint).toBe(baseline.fingerprint);
   const mapped=resolveExecutableWorkHubToolRequest('save_staff_profile',raw,true,f.session);if(!mapped||'error'in mapped)throw Error('Actual employee mapper refused approved input');
   command=mapped.body;saved=await saveStaffProfile(f.session,command);return JSON.stringify(saved);
  };
  for(let round=0;round<9;round++){
   const response=await realModelRound({system,messages,tools:pack.map(tool=>({name:tool.name,description:tool.description,input_schema:tool.inputSchema})),maxTokens:2200});turns.push({model:response.model,content:response.content,confirmed});
   const calls=response.content.filter(block=>block.type==='tool_use');
   if(!calls.length){const text=response.content.filter(block=>block.type==='text').map(block=>block.text).join('\n');
    if(preview&&!confirmed){expect(text).toMatch(/confirm|review|approval/i);expect(executionCount).toBe(0);expect((await pool.query('SELECT count(*)::int AS count FROM vendor_people WHERE vendor_id=$1 AND email=$2',[f.vendor,email])).rows[0].count).toBe(0);messages.push({role:'assistant',content:response.content},{role:'user',content:'Confirm'});confirmed=true;continue;}
    if(saved){acknowledgment=text;expect(text).toMatch(/created|saved|added/i);break;}throw Error('Model stopped before employee review/save');
   }
   const outputs:any[]=[];
   for(const call of calls){let value:string;
    if(call.name==='query_staff_profiles'){const mapped=resolveExecutableWorkHubToolRequest(call.name,call.input,false,f.session);if(!mapped||'error'in mapped)throw Error('Employee baseline canonical mapper failed');value=await runBoundTypedAskVTool({name:call.name,input:call.input,session:f.session,conversationId,turnId:confirmed?2:1,contextKey,phrase:confirmed?'Confirm':phrase,execute:async input=>JSON.stringify(await readStaffProfiles(f.session,input))});const result=JSON.parse(value);if((call.input as any).profileId===null)baseline=result;}
    else if(call.name==='save_staff_profile'){expect(baseline).toBeTruthy();value=await runBoundTypedAskVTool({name:call.name,input:call.input,session:f.session,conversationId,turnId:confirmed?2:1,contextKey,phrase:confirmed?'Confirm':phrase,execute});const parsed=JSON.parse(value);if(parsed.requiresConfirmation){if(confirmed)throw Error('Employee workflow requested second approval');preview=parsed;modelInput=parsed.arguments;expect(typedAskVPendingAction(f.session,conversationId,contextKey)?.arguments).toEqual({...call.input as any,expectedFingerprint:baseline.fingerprint});}}
    else if(call.name==='select_tool_pack'){expect((call.input as any).workflow).toBe('workforce');value=JSON.stringify({ok:true,workflow:'workforce',tools:pack.map(tool=>tool.name)});}
    else throw Error('Unexpected employee tool; no synthetic domain adapter: '+call.name);
    outputs.push({type:'tool_result',tool_use_id:call.id,content:value});
   }
   messages.push({role:'assistant',content:response.content},{role:'user',content:outputs});
  }
  expect(preview).toBeTruthy();expect(confirmed).toBe(true);expect(executionCount).toBe(1);expect(acknowledgment).toBeTruthy();expect(saved).toMatchObject({ok:true,status:'committed',accountCreated:false,invitationSent:false});
  const canonical=(await pool.query('SELECT id,first_name,last_name,email,user_id FROM vendor_people WHERE vendor_id=$1 AND email=$2',[f.vendor,email])).rows;expect(canonical).toEqual([{id:saved.profileId,first_name:'Synthetic',last_name:'Chainkeeper',email,user_id:null}]);
  const readback=await readStaffProfiles(f.session,{profileId:saved.profileId});expect(readback).toMatchObject({profile:{firstName:'Synthetic',lastName:'Chainkeeper',email},access:{operationalRoles:['gatekeeper'],siteLocationIds:[]}});
  const receipt=await readStaffProfiles(f.session,{operationId:command.operationId});expect(receipt).toMatchObject({ok:true,status:'committed',result:{profileId:saved.profileId}});
  const scope={userId:f.userId,organizationKey:organizationKeyFromSession(f.session),sessionId:'conversation:'+conversationId,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(f.userId,'save_staff_profile',modelInput)};
  expect(JSON.parse((await readPersistentAskVMutationResult(scope))!)).toEqual(saved);const restarted=await replayAfterProcessRestart(scope);expect(restarted.hit).toBe(true);expect(JSON.parse(restarted.value)).toEqual(saved);
  expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_client_operations WHERE user_id=$1 AND operation_id=$2 AND command_kind='staff_profile.save'",[f.userId,command.operationId])).rows[0].count).toBe(1);
  const report=process.env.VNDRLY_ASKV_MODEL_CHAIN_REPORT;if(report){mkdirSync(dirname(report),{recursive:true});writeFileSync(report,JSON.stringify({status:'passed',source:process.env.GITHUB_SHA,database:process.env.VNDRLY_FRESH_TEST_DB_NAME,scope:'One actual production-model employee staff-profile creation, actual baseline/read/save services, canonical mapper, exact single confirmation, SQL and durable fresh-process replay. No login/invitation/UI/device certification.',turns,preview,canonical,readback,receipt,executionCount,acknowledgment,restarted},null,2));}
 },1_200_000);
});

