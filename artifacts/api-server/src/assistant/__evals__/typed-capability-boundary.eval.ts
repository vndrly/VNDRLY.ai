import {describe,it,expect,vi} from 'vitest';
import {writeFileSync} from 'node:fs';
import {runBoundTypedAskVTool,typedAskVPendingAction} from '../askv-pending-confirmation';
import {resolveExecutableWorkHubToolRequest} from '../work-hub-tool-runtime';
const state=vi.hoisted(()=>({saved:new Map<string,any>(),attempts:0,fail:false,events:[] as any[]}));
vi.mock('../device-context',()=>({publishAskVDeviceEvent:async()=>undefined}));
vi.mock('../askv-idempotency',async()=>{
 const actual=await vi.importActual<any>('../askv-idempotency');
 const store=new actual.AskVIdempotencyStore();
 return {...actual,runPersistentAskVMutation:(scope:any,execute:any)=>store.run(scope,execute)};
});
describe('Typed production confirmation boundary with stateful synthetic task execution',()=>{
 const session={userId:333333,role:'vendor',vendorId:1115,membershipRole:'admin'};
 const input={operationId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',owner:{type:'vendor',id:1115},context:{kind:'organization',id:1115},action:'create',payload:{title:'Synthetic GateGo boundary inspection',assigneeUserId:null,dueAt:null}};
 const execute=async(raw:any)=>{
  state.attempts++;
  const request=resolveExecutableWorkHubToolRequest('manage_work_hub_task',raw,true,session as any);
  if(!request)throw Error('No executable production request');
  state.events.push({request,confirmed:raw.confirmed,operationId:raw.operationId});
  if(state.fail)return JSON.stringify({ok:false,saved:false,error:'SYNTHETIC_SAVE_FAILED'});
  const existing=state.saved.get(raw.operationId);
  if(existing)return JSON.stringify({ok:true,saved:true,task:existing,replayed:true});
  const task={id:900991,...raw.payload,owner:raw.owner,version:1};state.saved.set(raw.operationId,task);
  return JSON.stringify({ok:true,saved:true,task});
 };
 const base={name:'manage_work_hub_task',input,session:session as any,conversationId:999991,turnId:1,contextKey:'/work-hub/tasks',phrase:'Create the synthetic GateGo boundary inspection task',execute};
 it('prepares, confirms exact arguments, executes through production request mapping, reads canonical synthetic state, and deduplicates repeated same-turn execution',async()=>{
  const preview=JSON.parse(await runBoundTypedAskVTool(base));expect(preview.requiresConfirmation).toBe(true);expect(state.attempts).toBe(0);
  const pending=typedAskVPendingAction(session as any,base.conversationId,base.contextKey);expect(pending?.arguments).toEqual(input);
  const confirmed={...base,turnId:2,phrase:'Confirm',input:pending!.arguments};
  const saved=JSON.parse(await runBoundTypedAskVTool(confirmed));expect(saved.task.title).toBe(input.payload.title);expect(state.saved.get(input.operationId)).toEqual(saved.task);expect(state.events[0].confirmed).toBe(true);
  const replay=JSON.parse(await runBoundTypedAskVTool(confirmed));expect(replay).toEqual(saved);expect(state.attempts).toBe(1);expect(state.saved.size).toBe(1);
 });
 it('does not execute cancelled or changed-target confirmations',async()=>{
  const before=state.attempts;
  const action={...base,conversationId:999992,input:{...input,operationId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}};
  await runBoundTypedAskVTool(action);
  expect(JSON.parse(await runBoundTypedAskVTool({...action,turnId:2,phrase:'Cancel'})).cancelled).toBe(true);
  expect(state.attempts).toBe(before);
  await runBoundTypedAskVTool({...action,turnId:3});
  const changed=JSON.parse(await runBoundTypedAskVTool({...action,turnId:4,phrase:'Confirm',input:{...action.input,payload:{...input.payload,title:'Different'}}}));
  expect(changed.requiresConfirmation).toBe(true);expect(state.attempts).toBe(before);
 });
 it('preserves failed save, avoids duplicate same-key retry, and saves only a separately prepared retry operation',async()=>{
  state.fail=true;
  const action={...base,conversationId:999993,input:{...input,operationId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc'}};
  await runBoundTypedAskVTool(action);
  const confirmed={...action,turnId:2,phrase:'Confirm'};
  expect(JSON.parse(await runBoundTypedAskVTool(confirmed)).saved).toBe(false);
  const attempts=state.attempts;state.fail=false;
  expect(JSON.parse(await runBoundTypedAskVTool(confirmed)).saved).toBe(false);expect(state.attempts).toBe(attempts);
  const retry={...action,conversationId:999994,input:{...input,operationId:'dddddddd-dddd-4ddd-8ddd-dddddddddddd'}};
  await runBoundTypedAskVTool(retry);
  const saved=JSON.parse(await runBoundTypedAskVTool({...retry,turnId:2,phrase:'Confirm'}));expect(saved.saved).toBe(true);expect(state.saved.size).toBe(2);
  writeFileSync('../../.local/askv-capability-evaluation/typed-boundary-results.json',JSON.stringify({scope:'Production typed confirmation + request mapping; persistent mutation adapter replaced with production in-memory idempotency store; stateful synthetic domain callback, no real database',previewConfirmed:true,cancelAndChangedTargetBlocked:true,sameKeyFailurePreserved:true,newPreparedRetrySaved:true,attempts:state.attempts,canonicalSavedRecords:[...state.saved.values()],events:state.events},null,2));
 });
 it.skipIf(!process.env.OPENAI_API_KEY)('carries a real typed model request through preview, user confirmation, production boundary and canonical synthetic save',async()=>{
  const apiKey=process.env.OPENAI_API_KEY!;
  const {requestOpenAIVRound}=await import('../cooperative-v-providers');
  const {toolsForRealtime}=await import('../tool-packs');
  const {buildSystemPrompt}=await import('../prompts/system');
  const pack=toolsForRealtime({role:'vendor',membershipRole:'admin',path:'/work-hub/tasks',workflow:'tasks'});
  const system=buildSystemPrompt({user:{userId:session.userId,role:'vendor',vendorId:1115,partnerId:null,displayName:'Synthetic GateGo reviewer',preferredLanguage:'en'},docs:[],pageContext:{path:'/work-hub/tasks'},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
  const messages:any[]=[{role:'user',content:'Create an unassigned task titled Synthetic GateGo typed lifecycle, with no due date.'}];
  const turns:any[]=[];let confirmed=false,saved:any=null,mutations=0,preview:any=null;
  for(let round=0;round<7;round++){
   const answer=await requestOpenAIVRound({system,messages,tools:pack.map(t=>({name:t.name,description:t.description,input_schema:t.inputSchema})),maxTokens:1800},{apiKey});turns.push(answer.content);
   const calls=answer.content.filter(b=>b.type==='tool_use');
   if(!calls.length){
    const text=answer.content.filter(b=>b.type==='text').map(b=>b.text).join('\n');
    if(preview&&!confirmed){expect(text).toMatch(/confirm|cancel/i);expect(mutations).toBe(0);messages.push({role:'assistant',content:answer.content},{role:'user',content:'Confirm'});confirmed=true;continue;}
    if(saved){expect(text).toMatch(/created|saved|added/i);break;}
    throw Error('Model stopped before preparing or saving requested task: '+text);
   }
   const outputs:any[]=[];
   for(const call of calls){
    let result:string;
    if(call.name==='select_tool_pack')result=JSON.stringify({ok:true,workflow:'tasks',tools:pack.map(t=>t.name)});
    else if(call.name==='manage_work_hub_task'){
     result=await runBoundTypedAskVTool({name:call.name,input:call.input,session:session as any,conversationId:999995,turnId:confirmed?2:1,contextKey:'/work-hub/tasks',phrase:confirmed?'Confirm':'Create an unassigned task titled Synthetic GateGo typed lifecycle, with no due date.',execute:async(raw:any)=>{
      mutations++;expect(raw.confirmed).toBe(true);expect(raw.payload.title).toBe('Synthetic GateGo typed lifecycle');
      const request=resolveExecutableWorkHubToolRequest(call.name,raw,true,session as any);expect(request).toBeTruthy();
      saved={id:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',...raw.payload,version:1};return JSON.stringify({ok:true,saved:true,task:saved});
     }});const parsed=JSON.parse(result);if(parsed.requiresConfirmation)preview=parsed;
    }else result=JSON.stringify({ok:true,records:[],tasks:[],total:0,owner:{type:'vendor',id:1115}});
    outputs.push({type:'tool_result',tool_use_id:call.id,content:result});
   }
   messages.push({role:'assistant',content:answer.content},{role:'user',content:outputs});
  }
  expect(preview).toBeTruthy();expect(confirmed).toBe(true);expect(mutations).toBe(1);expect(saved.title).toBe('Synthetic GateGo typed lifecycle');
  writeFileSync('../../.local/askv-capability-evaluation/typed-model-boundary-results.json',JSON.stringify({scope:'Real production model+prompt+tools through typed confirmation boundary and production request mapping, stateful synthetic saved callback, durable adapter mocked; no live write',turns,preview,saved,mutations},null,2));
 },180_000);
 it.skipIf(!process.env.OPENAI_API_KEY)('executes an exact typed Gate checkout through the production authorization boundary and reports the synthetic saved visit',async()=>{
  const {requestOpenAIVRound}=await import('../cooperative-v-providers');
  const {toolsForRealtime}=await import('../tool-packs');
  const {buildSystemPrompt}=await import('../prompts/system');
  const pack=toolsForRealtime({role:'vendor',membershipRole:'admin',path:'/gate',workflow:'gate'});
  const system=buildSystemPrompt({user:{userId:session.userId,role:'vendor',vendorId:1115,partnerId:null,displayName:'Synthetic GateGo reviewer',preferredLanguage:'en'},docs:[],pageContext:{path:'/gate'},onboarding:{active:false,orgType:'vendor',currentStep:null,completedSteps:[],skippedSteps:[]}});
  const stationId='44c6bfee-e3a1-4a49-a1f0-b3ff58ffb82c';
  const phrase=`Check Synthetic Orchid out of Antelope Draw East Gate, station ${stationId}.`;
  const messages:any[]=[{role:'user',content:phrase}],turns:any[]=[];
  let visit:any={id:900995,visitId:900995,firstName:'Synthetic',lastName:'Orchid',siteLocationId:399,gateStationId:stationId,checkedOutAt:null};let writes=0,ack='';
  for(let round=0;round<7;round++){
   const answer=await requestOpenAIVRound({system,messages,tools:pack.map(t=>({name:t.name,description:t.description,input_schema:t.inputSchema})),maxTokens:1800},{apiKey:process.env.OPENAI_API_KEY!});turns.push(answer.content);
   const calls=answer.content.filter(b=>b.type==='tool_use');
   if(!calls.length){ack=answer.content.filter(b=>b.type==='text').map(b=>b.text).join('\n');break;}
   const outputs=[];
   for(const call of calls){let result:string;
    if(call.name==='confirm_visitor_check_out'){
     result=await runBoundTypedAskVTool({name:call.name,input:call.input,session:session as any,conversationId:999996,turnId:1,contextKey:'/gate:399',phrase,execute:async(raw:any)=>{
      expect(raw.confirmed).toBe(true);expect(raw.visitId).toBe(900995);writes++;
      visit={...visit,checkedOutAt:'2026-12-05T21:30:00.000Z'};return JSON.stringify({ok:true,saved:true,visitId:visit.id,visit,message:'Synthetic Orchid checked out.'});
     }});
    }else if(call.name==='query_gate_stations')result=JSON.stringify({ok:true,stations:[{id:stationId,name:'East Gate',siteLocationId:399,siteName:'Antelope Draw Central Tank Battery',active:true}]});
    else if(['find_active_visitors','prepare_visitor_check_out','query_active_visitors'].includes(call.name))result=JSON.stringify({ok:true,visit,matches:[visit],visitors:[visit],requiresChoice:false,ready:true});
    else result=JSON.stringify({ok:false,error:'No synthetic fixture for this tool'});
    outputs.push({type:'tool_result',tool_use_id:call.id,content:result});
   }messages.push({role:'assistant',content:answer.content},{role:'user',content:outputs});
  }
  writeFileSync('../../.local/askv-capability-evaluation/typed-gate-model-boundary-results.json',JSON.stringify({scope:'Real typed model and production Gate authorization boundary with synthetic visitor state only; no live Gate write/domain-handler execution',turns,writes,canonicalSyntheticVisit:visit,ack},null,2));
  expect(writes).toBe(1);expect(visit.checkedOutAt).toBeTruthy();expect(ack).toMatch(/checked out/i);
 },180_000);
});
