import {describe,it,expect} from 'vitest';
import {toolsForRealtime} from './tool-packs';
import {resolveExecutableWorkHubToolRequest} from './work-hub-tool-runtime';
import {capabilityTools} from './capabilities/types';
import {FLEET_TOOLS} from './fleet-tools';
import {buildSystemPrompt} from './prompts/system';
const stationId='11111111-1111-4111-8111-111111111111',watchId='22222222-2222-4222-8222-222222222222',operationId='33333333-3333-4333-8333-333333333333';
const cargo={transferId:stationId,expectedVersion:1,sourceExpectedVersion:1,targetExpectedVersion:1,notes:'Actual reported handoff'};
const replacement={runId:stationId,replacementId:watchId,expectedVersion:1,runExpectedVersion:1,notes:'Actual requested replacement'};
const directFleetCases:[string,Record<string,unknown>][]=[
 ['prepare_fleet_cargo_transfer',{sourceRunId:stationId,targetRunId:watchId,sourceExpectedVersion:1,targetExpectedVersion:1,sourceLoadId:operationId,targetLoadId:stationId,siteId:399,targetDeliveryStopId:watchId,quantity:20,reason:'Actual requested proposal'}],
 ...['acknowledge_fleet_cargo_source','acknowledge_fleet_cargo_recipient','complete_fleet_cargo_transfer','cancel_fleet_cargo_transfer'].map(name=>[name,cargo] as [string,Record<string,unknown>]),
 ['prepare_fleet_equipment_replacement',{runId:stationId,expectedVersion:1,vehicleAssetId:watchId,trailerAssetId:null,reason:'Actual requested replacement'}],
 ...['accept_fleet_equipment_replacement','cancel_fleet_equipment_replacement'].map(name=>[name,replacement] as [string,Record<string,unknown>]),
 ['edit_fleet_draft',{runId:stationId,expectedVersion:1,title:'Actual draft title'}],
 ['reconcile_fleet_gate_visit',{runId:stationId,stopId:watchId,visitId:900991,expectedVersion:1,reason:'Actual reviewed observation'}],
 ['report_fleet_defect',{fleetId:stationId,assetId:watchId,title:'Actual reported defect',notes:'Reported by worker'}],
 ['manage_fleet_maintenance',{action:'create',fleetId:stationId,assetId:watchId,title:'Actual scheduled service',notes:'Requested inspection'}],
 ['record_fleet_driver_availability',{driverUserId:333333,recordId:null,expectedFingerprint:'a'.repeat(64),window:{plannedStartAt:'2027-01-12T15:00:00Z',plannedEndAt:'2027-01-12T17:00:00Z',timezone:'UTC'},available:false}],
 ['manage_fleet_run',{action:'dispatch',runId:stationId,expectedVersion:1}],
 ['acknowledge_fleet_assignment',{runId:stationId,expectedVersion:1}],
 ['transition_fleet_run',{runId:stationId,expectedVersion:1,action:'pause',reason:'Worker requested pause'}],
 ['review_fleet_closeout',{runId:stationId,expectedVersion:1,decision:'return',reason:'Needs correction'}],
];
describe('Model action schemas agree with canonical execution',()=>{
 it.each(['schedule_ticket_crew','set_ticket_flag','post_ticket_comment'])('registers %s pending preview before asking for approval',name=>{
  const tool=toolsForRealtime({role:'vendor',workflow:'tickets'}).find(t=>t.name===name)!;
  expect(tool.description).toContain('first call');expect(tool.description).toContain('confirmed:false');
  expect(tool.description).toContain('later explicit Confirm');
 });
 it('registers notification pending preview before asking for one explicit approval',()=>{
  const tool=toolsForRealtime({role:'vendor',workflow:'notifications'}).find(t=>t.name==='mark_notifications_read')!;
  expect(tool.description).toContain('first call');expect(tool.description).toContain('confirmed:false');
  expect(tool.description).toContain('later explicit Confirm');
  const system=buildSystemPrompt({user:{userId:333333,role:'vendor',vendorId:1115,partnerId:null,displayName:'Synthetic',preferredLanguage:'en'},docs:[],pageContext:{path:'/work-hub'},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
  expect(system).toContain('notification target selection is not action approval');
 });
 it.each(directFleetCases)('offers canonical required operation identity for %s',(name,input)=>{
  const tool=FLEET_TOOLS.find(t=>t.name===name)!;
  expect(tool.mutating).toBe(true);expect(tool.confirmation).toBe('required');
  const schema=tool.inputSchema as any;
  expect(schema.properties.operationId).toMatchObject({type:'string',format:'uuid'});
  if(name==='manage_fleet_run'){expect(schema).not.toHaveProperty('allOf');expect(schema.properties.operationId.description).toContain('Required for dispatch');expect(schema.required).not.toContain('operationId');}
  else expect(schema.required).toContain('operationId');
  expect(resolveExecutableWorkHubToolRequest(name,input,true)).toHaveProperty('error');
  expect(resolveExecutableWorkHubToolRequest(name,{...input,operationId},false)).toMatchObject({requiresConfirmation:true});
  const mapped=resolveExecutableWorkHubToolRequest(name,{...input,operationId},true);
  expect(mapped).toHaveProperty('method');expect(mapped&&'body'in mapped&&mapped.body).toHaveProperty('operationId',operationId);
 });
 it.each(['incident_response','workforce_coverage','field_trips','worker_subscriptions'])('describes %s observation separately from server-bound pending preparation',domain=>{
  const tools=capabilityTools(domain,'synthetic domain','directory.read',['vendor']);
  const observation=tools.find(t=>t.name.startsWith('prepare_'))!;
  const action=tools.find(t=>t.name.startsWith('confirm_'))!;
  expect(observation.mutating).toBe(false);expect(observation.description).toContain('observation only');
  expect(observation.description).toContain('does not register a pending action');
  expect(action.mutating).toBe(true);expect(action.confirmation).toBe('required');
  expect(action.description).toContain('first call this tool');
  expect(action.description).toContain('later explicit Confirm');
 });
 it('requires dictated add-shift-note text and exact watch/operation IDs without requiring note fields on other actions',()=>{
  const tool=toolsForRealtime({role:'vendor',workflow:'gate_notes'}).find(t=>t.name==='manage_gate_shift')!;
  const schema=tool.inputSchema as any;
  expect(schema).not.toHaveProperty('allOf');
  for(const field of ['expectedWatchId','operationId'])expect(schema.properties[field].description).toContain('Required for add_shift_note');
  expect(schema.properties.notes.description).toContain('never use for add_shift_note');
  expect(schema.required).toEqual(['action','stationId']);
  expect(schema.properties.text.description).toContain('add_shift_note');
  const recorded={action:'add_shift_note',stationId,expectedWatchId:watchId,operationId,notes:'Synthetic handoff: inspect the east latch at 09:12.'};
  expect(resolveExecutableWorkHubToolRequest(tool.name,recorded,true)).toHaveProperty('error');
  const {notes,...rest}=recorded;
  expect(resolveExecutableWorkHubToolRequest(tool.name,{...rest,text:notes},true)).toMatchObject({method:'POST',path:`/gate-change-over/${stationId}/notes/add`,body:{text:notes,expectedWatchId:watchId,operationId}});
  expect(resolveExecutableWorkHubToolRequest(tool.name,{action:'prepare_handoff',stationId,notes},true)).toMatchObject({method:'POST',body:{notes}});
  const actions=[
   {...rest,text:notes},
   {action:'prepare_handoff',stationId,notes},
   {action:'cancel_handoff',stationId,reason:'Synthetic cancellation'},
   {action:'end_duty',stationId,dutySessionId:watchId,reason:'Synthetic end',handoffCompleted:false},
   {action:'end_work',stationId,workSessionId:watchId,reason:'Synthetic end'},
   ...['open_item','resolve_item','reopen_item'].map(action=>({action,stationId,itemId:watchId,text:notes})),
  ];
  for(const input of actions){
   expect(resolveExecutableWorkHubToolRequest(tool.name,input,true)).toHaveProperty('method','POST');
  }
  for(const field of ['expectedWatchId','operationId','text']){
   const incomplete:Record<string,unknown>={...rest,text:notes};delete incomplete[field];expect(resolveExecutableWorkHubToolRequest(tool.name,incomplete,true)).toHaveProperty('error');
  }
 });
 it('offers and requires the saved-view operation UUID required by the canonical Fleet handler',()=>{
  const tool=toolsForRealtime({role:'vendor',workflow:'fleet'}).find(t=>t.name==='manage_fleet_saved_view')!;
  const schema=tool.inputSchema as any;
  expect(schema.properties.operationId).toMatchObject({type:'string',format:'uuid'});
  expect(schema.required).toContain('operationId');
  const recorded={action:'save',name:'Synthetic filter',filters:{fleetId:stationId}};
  expect(resolveExecutableWorkHubToolRequest(tool.name,{action:'archive',operationId,viewId:stationId,expectedVersion:1},true)).toHaveProperty('method','POST');
  expect(resolveExecutableWorkHubToolRequest(tool.name,recorded,true)).toHaveProperty('error');
  expect(resolveExecutableWorkHubToolRequest(tool.name,{...recorded,operationId},true)).toMatchObject({method:'POST',path:'/fleet/views',body:{...recorded,operationId}});
 });
});
