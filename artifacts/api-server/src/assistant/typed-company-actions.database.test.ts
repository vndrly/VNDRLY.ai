import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {beforeAll,describe,expect,it,vi} from 'vitest';
import {pool} from '@workspace/db';
import {SEMANTIC_SERVICE_MARKETPLACE_FLAG} from '@workspace/db/schema';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../../scripts/fresh-test-database.mjs';
import safety from '../routes/implementationASafety';
import workforce from '../routes/implementationAWorkforce';
import subscriptions from '../routes/implementationASubscriptions';
import tickets from '../routes/tickets';
import marketplace from '../routes/serviceMarketplace';
import {runTool} from '../routes/assistant';
import {buildTestCookie} from '../test-utils/session';
import {attachTestErrorMiddleware} from '../test-utils/route-app';
import type {SessionPayload} from '../lib/session';
import {runBoundTypedAskVTool,typedAskVPendingAction,organizationKeyFromSession} from './askv-pending-confirmation';
import {mutationIdempotencyKey,readPersistentAskVMutationResult,type AskVMutationScope} from './askv-idempotency';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';
import {runMarketplaceTool,type MarketplaceDomainCall} from './marketplace-tools';
import {runOpsDataTool} from './data-tools-ops';
import {toolsForRealtime} from './tool-packs';
vi.mock('@workspace/integrations-anthropic-ai',()=>({anthropic:{}}));
vi.mock('../routes/notifications',async original=>({...await original<typeof import('../routes/notifications')>(),notifyUsers:vi.fn(async()=>0),fanOutPushToUser:vi.fn(async()=>undefined)}));
const app=express().use(express.json()).use(cookieParser()).use(safety).use(workforce).use(subscriptions).use(tickets).use(marketplace);attachTestErrorMiddleware(app);
type Actor={userId:number;session:SessionPayload;cookie:string};
async function fixture(){
 const tag=randomUUID();
 const vendor=(await pool.query("INSERT INTO vendors(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",['Typed company '+tag])).rows[0].id as number;
 const partner=(await pool.query("INSERT INTO partners(name,contact_name,contact_email) VALUES($1,'Synthetic','fixture@example.invalid') RETURNING id",[tag])).rows[0].id as number;
 const actors:Actor[]=[];
 for(const side of ['vendor','partner'] as const){
  const userId=(await pool.query("INSERT INTO users(username,password_hash,role,display_name) VALUES($1,'fixture',$2,'Synthetic company admin') RETURNING id",[tag+'-'+side,side])).rows[0].id as number;
  const membership=(await pool.query("INSERT INTO user_org_memberships(user_id,org_type,vendor_id,partner_id,role) VALUES($1,$2,$3,$4,'admin') RETURNING id",[userId,side,side==='vendor'?vendor:null,side==='partner'?partner:null])).rows[0].id;
  await pool.query('UPDATE users SET active_membership_id=$2 WHERE id=$1',[userId,membership]);
  const session:SessionPayload={userId,role:side,...(side==='vendor'?{vendorId:vendor}:{partnerId:partner}),membershipRole:'admin',activeMembershipId:membership,sv:1};actors.push({userId,session,cookie:buildTestCookie(session)});
 }
 await pool.query("INSERT INTO partner_vendor_relationships(partner_id,vendor_id,status) VALUES($1,$2,'approved')",[partner,vendor]);
 const site=(await pool.query("INSERT INTO site_locations(partner_id,name,address,latitude,longitude,site_code) VALUES($1,'Synthetic company site','Fixture',30,-100,$2) RETURNING id",[partner,tag])).rows[0].id as number;
 const work=(await pool.query("INSERT INTO work_types(name,category,partner_id) VALUES($1,'service',$2) RETURNING id",[tag,partner])).rows[0].id as number;
 await pool.query("INSERT INTO vendor_work_types(vendor_id,work_type_id,unit_price,unit) VALUES($1,$2,25,'per_hour')",[vendor,work]);
 return {vendor,partner,site,work,manager:actors[0]!,partnerAdmin:actors[1]!};
}
async function restarted(scope:AskVMutationScope){
 const moduleUrl=new URL('./askv-idempotency.ts',import.meta.url).href;
 const code=`const {runPersistentAskVMutation}=await import(${JSON.stringify(moduleUrl)});const result=await runPersistentAskVMutation(${JSON.stringify(scope)},async()=>{throw Error('Company action durable replay executed twice')});console.log('DURABLE_RESULT:'+JSON.stringify(result));const {pool}=await import('@workspace/db');await pool.end();`;
 const {stdout}=await promisify(execFile)(process.execPath,['--import','tsx','--input-type=module','-e',code],{cwd:process.cwd(),env:process.env,timeout:30000});
 const line=stdout.split(/\r?\n/).find(value=>value.startsWith('DURABLE_RESULT:'));expect(line).toBeTruthy();return JSON.parse(line!.slice(15));
}
async function confirmed(actor:Actor,name:string,input:Record<string,unknown>,execute:(raw:unknown)=>Promise<string>,before:()=>Promise<void>){
 let executions=0;const conversationId=actor.userId+5000000;
 const action={name,input,session:actor.session,conversationId,turnId:1,contextKey:'/synthetic-company',phrase:'Prepare this exact company action for review.',execute:async(raw:unknown)=>{executions++;return execute(raw);}};
 const preview=JSON.parse(await runBoundTypedAskVTool(action));expect(preview.requiresConfirmation).toBe(true);expect(executions).toBe(0);await before();
 const pending=typedAskVPendingAction(actor.session,conversationId,action.contextKey)!;expect(pending.arguments).toEqual(input);
 const approved={...action,input:pending.arguments,turnId:2,phrase:'Confirm'},output=await runBoundTypedAskVTool(approved);
 expect(await runBoundTypedAskVTool(approved)).toBe(output);expect(executions).toBe(1);
 const scope={userId:actor.userId,organizationKey:organizationKeyFromSession(actor.session),sessionId:`conversation:${conversationId}`,key:preview.confirmationReference,fingerprint:mutationIdempotencyKey(actor.userId,name,input)};
 expect(await readPersistentAskVMutationResult(scope)).toBe(output);const replay=await restarted(scope);expect(replay.hit).toBe(true);expect(replay.value).toBe(output);
 return JSON.parse(output);
}
async function post(actor:Actor,name:string,raw:unknown,status=200){
 const mapped=resolveExecutableWorkHubToolRequest(name,raw,true,actor.session);if(!mapped||'error'in mapped)throw Error('Missing canonical company request '+name);
 expect(mapped.method).toBe('POST');const response=await request(app).post(mapped.path).set('Cookie',actor.cookie).send(mapped.body);
 expect(response.status,JSON.stringify(response.body)).toBe(status);return JSON.stringify(response.body);
}
describe.skipIf(process.env.VNDRLY_TEST_DB_MODE!=='fresh-local')('Typed company representative isolated durable actions',()=>{
 beforeAll(()=>assertFreshLocalTestDatabaseEnvironment(process.env));
 it('confirms a manual safety response to the exact saved event with one canonical response and no external delivery',async()=>{
  const f=await fixture(),tag=randomUUID();
  const event=(await pool.query("INSERT INTO safety_events(event_number,event_type,title,site_location_id,partner_id,vendor_id,reported_by_user_id) VALUES($1,'observation','Synthetic safety observation',$2,$3,$4,$5) RETURNING id",[tag,f.site,f.partner,f.vendor,f.manager.userId])).rows[0].id as number;
  const input={action:'create',operationId:randomUUID(),payload:{organizationId:f.vendor,safetyEventId:event,source:'manual',severity:'low',originalReport:'Synthetic worker-reported observation; no physical verification claimed',degradedCapabilities:[]}};
  const saved=await confirmed(f.manager,'confirm_incident_response_action',input,raw=>post(f.manager,'confirm_incident_response_action',raw,201),async()=>{expect((await pool.query('SELECT count(*)::int AS count FROM safety_incident_responses WHERE event_id=$1',[event])).rows[0].count).toBe(0);});
  expect(saved).toMatchObject({eventId:event,originalReport:input.payload.originalReport,responseStatus:'open',persisted:true});
  const rows=(await pool.query('SELECT original_report,response_status FROM safety_incident_responses WHERE event_id=$1',[event])).rows;expect(rows).toEqual([{original_report:input.payload.originalReport,response_status:'open'}]);
 });
 it('confirms escalation of an owned saved coverage record without assigning staff or asserting physical coverage',async()=>{
  const f=await fixture();
  const shift=(await pool.query("INSERT INTO work_hub_shifts(owner_org_type,owner_org_id,title,starts_at,ends_at,timezone,created_by_id) VALUES('vendor',$1,'Synthetic staffing',now()+interval '1 day',now()+interval '1 day 1 hour','UTC',$2) RETURNING id",[f.vendor,f.manager.userId])).rows[0].id;
  const coverage=(await pool.query("INSERT INTO workforce_coverage_records(shift_id,vacancy_origin,required_count,assigned_count) VALUES($1,'synthetic_test',1,0) RETURNING id",[shift])).rows[0].id;
  const input={action:'escalate',resourceId:coverage,operationId:randomUUID(),payload:{shiftId:shift,expectedVersion:1}};
  const saved=await confirmed(f.manager,'confirm_workforce_coverage_action',input,raw=>post(f.manager,'confirm_workforce_coverage_action',raw),async()=>{expect((await pool.query('SELECT state FROM workforce_coverage_records WHERE id=$1',[coverage])).rows[0].state).toBe('uncovered');});
  expect(saved).toMatchObject({id:coverage,state:'escalated',version:2});
  expect((await pool.query('SELECT state,version,assigned_count,actual_count FROM workforce_coverage_records WHERE id=$1',[coverage])).rows[0]).toEqual({state:'escalated',version:2,assigned_count:0,actual_count:0});
  expect((await pool.query('SELECT count(*)::int AS count FROM work_hub_shift_assignments WHERE shift_id=$1',[shift])).rows[0].count).toBe(0);
 });
 it('confirms a paused zero-cost employee subscription expense record without buying service or granting access',async()=>{
  const f=await fixture(),operationId=randomUUID();
  const input={action:'create',operationId,payload:{name:'Synthetic expense record',employeeKey:`account:${f.manager.userId}`,amountCents:0,currency:'USD',billingInterval:'month',category:'Synthetic bookkeeping',purpose:'Test record only; no purchase or entitlement',renewalDate:null,status:'paused'}};
  const saved=await confirmed(f.manager,'confirm_worker_subscriptions_action',input,raw=>post(f.manager,'confirm_worker_subscriptions_action',raw,201),async()=>{expect((await pool.query("SELECT count(*)::int AS count FROM work_hub_finance_records WHERE org_type='vendor' AND org_id=$1 AND kind='employee_subscription'",[f.vendor])).rows[0].count).toBe(0);});
  expect(saved.subscription).toMatchObject({name:input.payload.name,status:'paused',amountCents:0,version:1});
  const rows=(await pool.query("SELECT data FROM work_hub_finance_records WHERE org_type='vendor' AND org_id=$1 AND kind='employee_subscription' AND record_key=$2",[f.vendor,operationId])).rows;
  expect(rows).toHaveLength(1);expect(rows[0].data.fields).toMatchObject({status:'paused',amountCents:0,employeeKey:input.payload.employeeKey});
 });
 it('confirms partner-AP offline payment bookkeeping exactly once without a payment rail or provider transaction',async()=>{
  const f=await fixture();
  const ticket=(await pool.query("INSERT INTO tickets(vendor_id,site_location_id,work_type_id,status,lifecycle_state) VALUES($1,$2,$3,'approved','off_site') RETURNING id",[f.vendor,f.site,f.work])).rows[0].id as number;
  const input={ticketId:ticket,paymentMethod:'other',paymentReference:'SYNTHETIC-OFFLINE-RECORD',note:'Fixture bookkeeping of a reported prior settlement; no money movement'};
  let originalAt:Date|null=null;
  await confirmed(f.partnerAdmin,'record_ticket_payment',input,async raw=>{const result=await post(f.partnerAdmin,'record_ticket_payment',raw);originalAt=(await pool.query('SELECT payment_dispersed_at FROM tickets WHERE id=$1',[ticket])).rows[0].payment_dispersed_at;return result;},async()=>{expect((await pool.query('SELECT status FROM tickets WHERE id=$1',[ticket])).rows[0].status).toBe('approved');});
  const row=(await pool.query('SELECT status,payment_method,payment_reference,payment_note,payment_dispersed_at,payment_dispersed_by_id FROM tickets WHERE id=$1',[ticket])).rows[0];
  expect(row).toMatchObject({status:'funds_dispersed',payment_method:'other',payment_reference:input.paymentReference,payment_note:input.note,payment_dispersed_by_id:f.partnerAdmin.userId});expect(originalAt).toBeInstanceOf(Date);expect(row.payment_dispersed_at).toEqual(originalAt);
  expect((await pool.query("SELECT count(*)::int AS count FROM ticket_status_history WHERE ticket_id=$1 AND to_status='funds_dispersed'",[ticket])).rows[0].count).toBe(1);
 });
 it('confirms and merges an actual onboarding payload field without inviting or creating an employee',async()=>{
  const f=await fixture();
  const progress=(await pool.query("INSERT INTO onboarding_progress(org_type,vendor_id,current_step,payload) VALUES('vendor',$1,'first-employee',$2::jsonb) RETURNING id",[f.vendor,JSON.stringify({firstEmployee:{lastName:'Preserved synthetic surname'}})])).rows[0].id;
  const input={path:'firstEmployee.firstName',value:'Synthetic first name'};
  const saved=await confirmed(f.manager,'set_onboarding_field',input,raw=>runTool('set_onboarding_field',raw,f.manager.session,f.manager.cookie,false,true),async()=>{expect((await pool.query('SELECT payload FROM onboarding_progress WHERE id=$1',[progress])).rows[0].payload.firstEmployee.firstName).toBeUndefined();});
  expect(saved).toMatchObject({ok:true,path:input.path,value:input.value});
  expect((await pool.query('SELECT payload FROM onboarding_progress WHERE id=$1',[progress])).rows[0].payload.firstEmployee).toEqual({firstName:input.value,lastName:'Preserved synthetic surname'});
  expect((await pool.query('SELECT count(*)::int AS count FROM vendor_people WHERE vendor_id=$1',[f.vendor])).rows[0].count).toBe(0);
 });
 it('confirms one marketplace radius using only the canonical saved fixture base and reads the actual saved area back',async()=>{
  const f=await fixture();
  await pool.query("UPDATE vendors SET physical_address='Synthetic verified fixture base',latitude=30,longitude=-100,geocoded_at=now()-interval '1 hour' WHERE id=$1",[f.vendor]);
  await pool.query("INSERT INTO capability_flags(owner_org_type,owner_org_id,flag_name,enabled,configured_by_user_id) VALUES('vendor',$1,$2,true,$3)",[f.vendor,SEMANTIC_SERVICE_MARKETPLACE_FLAG,f.manager.userId]);
  const input={vendorId:f.vendor,payload:{vendorCapabilityId:null,radiusMiles:25}};
  const call:MarketplaceDomainCall=async(path,method,body,_session,headers)=>{
   expect(['GET','PUT']).toContain(method);const operation=method==='GET'?request(app).get(path):request(app).put(path);
   operation.set('Cookie',f.manager.cookie);if(headers)operation.set(headers);const response=await operation.send(body);
   expect(response.status,JSON.stringify(response.body)).toBe(200);return response.body;
  };
  const saved=await confirmed(f.manager,'confirm_marketplace_service_area',input,async raw=>JSON.stringify(await runMarketplaceTool('confirm_marketplace_service_area',raw,f.manager.session,true,call)),async()=>{expect((await pool.query('SELECT count(*)::int AS count FROM vendor_service_areas WHERE vendor_id=$1',[f.vendor])).rows[0].count).toBe(0);});
  expect(saved).toMatchObject({vendorId:f.vendor,coordinateProvenance:'saved_vendor_geocoded_base',active:true});
  const rows=(await pool.query('SELECT radius_miles::text,latitude,longitude FROM vendor_service_areas WHERE vendor_id=$1',[f.vendor])).rows;expect(rows).toEqual([{radius_miles:'25.000',latitude:30,longitude:-100}]);
  expect((await pool.query('SELECT count(*)::int AS count FROM tickets WHERE vendor_id=$1',[f.vendor])).rows[0].count).toBe(0);
 });
 it('keeps the explicit catalog workflow read-only across legitimate roles and reads the actual offered price',async()=>{
  for(const role of ['admin','partner','vendor','field_employee'] as const)expect(toolsForRealtime({role,membershipRole:'admin',path:'/neutral',workflow:'catalog'}).every(tool=>!tool.mutating)).toBe(true);
  const f=await fixture(),output=JSON.parse(await runBoundTypedAskVTool({name:'query_vendor_catalog',input:{vendorId:f.vendor},session:f.manager.session,conversationId:f.manager.userId,turnId:1,contextKey:'/catalog',phrase:'Read the actual saved catalog price',execute:raw=>runOpsDataTool('query_vendor_catalog',raw as Record<string,unknown>,f.manager.session)}));
  expect(output.rows).toHaveLength(1);expect(output.rows[0]).toMatchObject({workTypeId:f.work,unitPrice:'25.00',unit:'per_hour'});
 });
});
