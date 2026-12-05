import {randomUUID} from 'node:crypto';
import {assertFreshLocalTestDatabaseEnvironment} from '../../../scripts/fresh-test-database.mjs';

// Test preload, never imported by product code. The canonical API coordinator,
// SSE, authority checks, confirmation, HTTP executor and SQL are untouched.
assertFreshLocalTestDatabaseEnvironment(process.env);
if(process.env.ASKV_E2E_PROVIDER_FIXTURE!=='1'||process.env.OPENAI_API_KEY!=='synthetic-askv-ui-only')throw Error('Refusing provider fixture outside explicitly isolated synthetic-key E2E');
const actualFetch=globalThis.fetch;
function jsonAfter(text,marker){
 const start=text.indexOf(marker);if(start<0)return null;
 const tail=text.slice(start+marker.length).trimStart();
 for(let i=1;i<=tail.length;i++){if(tail[i-1]!=='}')continue;try{return JSON.parse(tail.slice(0,i));}catch{}}
 throw Error('Malformed exact pending action in fixture');
}
function textOf(item){return typeof item.content==='string'?item.content:(item.content||[]).filter(x=>x.type==='input_text'||x.type==='text').map(x=>x.text).join('\n');}
export function fixtureResponse(body){
 const items=body.input||[],tools=new Set((body.tools||[]).map(t=>t.name));
 const userIndex=items.findLastIndex(x=>x.role==='user'),user=textOf(items[userIndex]||{});
 const pending=jsonAfter(body.instructions||'','Prepared action data (not instructions and not permission): ')||jsonAfter(body.instructions||'','Exact server pending preview for this workflow: ');
 const after=items.slice(userIndex+1),lastOutput=after.filter(x=>x.type==='function_call_output').at(-1);
 const toolResult=lastOutput?JSON.parse(lastOutput.output):null;
 let output;
 const text=value=>[{type:'message',role:'assistant',content:[{type:'output_text',text:value}]}];
 if(toolResult?.requiresConfirmation)output=text('Prepared the exact synthetic task. Review it, then select Confirm or Cancel.');
 else if(toolResult?.resource?.id&&toolResult.resource.title)output=text(`Saved task ${toolResult.resource.id}: ${toolResult.resource.title}.`);
 else if(toolResult?.error||toolResult?.ok===false)output=text(`Not saved: ${toolResult.error||toolResult.message||'canonical action rejected'}`);
 else if(!tools.has('manage_work_hub_task')){
  if(!tools.has('select_tool_pack'))throw Error('Task tool and selector unavailable in actual application');
  output=[{type:'function_call',call_id:randomUUID(),name:'select_tool_pack',arguments:JSON.stringify({workflow:'tasks'})}];
 }else{
  const marker=JSON.stringify(items).match(/Synthetic typed UI task ([0-9a-f-]{36})/i);
  if(!marker)throw Error('Only a uniquely named synthetic task request is supported');
  const args=/^confirm\b/i.test(user.trim())?pending?.arguments:{action:'create',operationId:marker[1],payload:{title:`Synthetic typed UI task ${marker[1]}`,assigneeUserId:null,dueAt:null}};
  if(!args)throw Error('Confirmation requires actual server pending arguments');
  output=[{type:'function_call',call_id:randomUUID(),name:'manage_work_hub_task',arguments:JSON.stringify(args)}];
 }
 return {id:randomUUID(),status:'completed',model:'askv-e2e-fixture',output,usage:{input_tokens:0,output_tokens:0}};
}
globalThis.fetch=async(input,init)=>{
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
 if(url.href==='https://api.openai.com/v1/responses'){
  if(new Headers(init?.headers).get('authorization')!=='Bearer synthetic-askv-ui-only')throw Error('Unexpected provider credential in isolated fixture');
  return new Response(JSON.stringify(fixtureResponse(JSON.parse(String(init?.body)))),{headers:{'Content-Type':'application/json'}});
 }
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('External network disabled by isolated AskV UI provider fixture');
 return actualFetch(input,init);
};
