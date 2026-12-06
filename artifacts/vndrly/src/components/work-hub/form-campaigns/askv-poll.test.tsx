import React from 'react';
import {act,render,screen,cleanup,waitFor} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
import {FormCampaignConfigSchema} from '@workspace/api-zod';
import {CampaignEditor,OwnerProgress} from './index';
import {readAskVPageContext} from '@/lib/askv-page-context';
import {readAskVFormControl,executeAskVFormControl} from '@/lib/askv-form-controls';
const state=vi.hoisted(()=>({pending:null as any,retry:vi.fn(),data:null as any,identity:'actor:company',sendAsync:vi.fn(),read:vi.fn()}));
vi.mock('@/lib/work-hub-client',()=>({isWorkHubAdmin:()=>true,workHubRequest:(...args:any[])=>state.read(...args)}));
vi.mock('./use-campaign',()=>({useCampaign:()=>({identity:state.identity,isCurrent:(id:string)=>id===state.identity,data:state.data??{people:[],forms:[],files:[]},query:{},mutation:{},pendingRequest:state.pending,retryAsync:state.retry,acknowledge:vi.fn(),uncertain:!!state.pending,sendAsync:state.sendAsync})}));
afterEach(()=>{cleanup();vi.clearAllMocks();state.identity='actor:company';state.data=null;state.pending=null;});
const initial=()=>FormCampaignConfigSchema.parse({kind:'poll',title:'Synthetic',question:'Question?',choices:[{id:'a',label:'A'},{id:'b',label:'B'}]});
async function mount(){const view=render(<CampaignEditor backgroundReads initial={initial()} onClose={()=>{}} onSaved={()=>{}}/>);await waitFor(()=>expect(readAskVFormControl(document.getElementById("poll-review")!)).toBeTruthy());return view;}
it('exposes stable registered poll draft controls on the actual editor',async()=>{
 await mount();expect(screen.getByRole('textbox',{name:'Poll question'}).id).toBe('poll-question');
 for(const id of ['poll-title','poll-question','poll-choices','poll-review'])expect(readAskVFormControl(document.getElementById(id)!)).toBeTruthy();
 await act(async()=>{expect((await executeAskVFormControl(document.getElementById('poll-question')!,'Voice question?')).ok).toBe(true);});
 expect((screen.getByRole('textbox',{name:'Poll question'}) as HTMLTextAreaElement).value).toBe('Voice question?');expect(state.sendAsync).not.toHaveBeenCalled();
});
it('reviews without writes and requires exact current confirmation before canonical save and readback',async()=>{
 await mount();let response:any;
 await act(async()=>{response=await executeAskVFormControl(document.getElementById('poll-review')!,'review');});
 expect(response.ok).toBe(true);expect(state.sendAsync).not.toHaveBeenCalled();
 const save=document.getElementById('poll-save')!;
 const token=readAskVFormControl(save)!.options!().find(v=>v.startsWith('confirm:'))!;
 expect((await executeAskVFormControl(save,'confirm')).ok).toBe(false);
 const config=initial();state.sendAsync.mockResolvedValue({resource:{campaignId:'synthetic-campaign',state:{version:1}}});state.read.mockResolvedValue({config,state:{version:1}});
 await act(async()=>{response=await executeAskVFormControl(save,token);});
 expect(response.ok).toBe(true);expect(response.message).toMatch(/not published/);expect(state.sendAsync).toHaveBeenCalledTimes(1);expect(state.read).toHaveBeenCalledWith('/form-campaigns/synthetic-campaign');
 expect((await executeAskVFormControl(document.getElementById('poll-save')!,token)).ok).toBe(false);expect(state.sendAsync).toHaveBeenCalledTimes(1);
});
it.each(['another:company','actor:company:iat2','actor:company:sv2'])('denies changed current authority %s and never writes from a stale review',async(identity)=>{
 const view=await mount();await act(async()=>{await executeAskVFormControl(document.getElementById('poll-review')!,'review');});
 const token=readAskVFormControl(document.getElementById('poll-save')!)!.options!().find(v=>v.startsWith('confirm:'))!;
 state.identity=identity;view.rerender(<CampaignEditor backgroundReads initial={initial()} onClose={()=>{}} onSaved={()=>{}}/>);
 expect((await executeAskVFormControl(document.getElementById('poll-save')!,token)).ok).toBe(false);expect(state.sendAsync).not.toHaveBeenCalled();
});
it('consumes confirmation before an uncertain write and refuses another creation',async()=>{
 await mount();await act(async()=>{await executeAskVFormControl(document.getElementById('poll-review')!,'review');});
 const save=document.getElementById('poll-save')!;const token=readAskVFormControl(save)!.options!().find(v=>v.startsWith('confirm:'))!;
 state.sendAsync.mockRejectedValueOnce(Error('Response lost'));
 let result:any;await act(async()=>{result=await executeAskVFormControl(save,token);});
 expect(result.ok).toBe(false);expect((await executeAskVFormControl(save,'review')).ok).toBe(false);expect(state.sendAsync).toHaveBeenCalledTimes(1);
});
it('cancellation invalidates the reviewed command without saving',async()=>{
 await mount();await act(async()=>{await executeAskVFormControl(document.getElementById('poll-review')!,'review');});
 const save=document.getElementById('poll-save')!;const token=readAskVFormControl(save)!.options!().find(v=>v.startsWith('confirm:'))!;
 await act(async()=>{await executeAskVFormControl(save,'cancel');});
 expect((await executeAskVFormControl(document.getElementById('poll-review')!,token)).ok).toBe(false);expect(state.sendAsync).not.toHaveBeenCalled();
});


it('requires a separate publication review then verifies published readback',async()=>{
 const id='00000000-0000-4000-8000-000000000001';
 state.data={campaignId:id,config:initial(),state:{status:'draft',version:1},canManage:true,counts:{assigned:0,eligible:0,responded:0,pending:0,overdue:0,excluded:0},resultsVisible:true,totals:null,receipts:null,briefings:[]};
 render(<OwnerProgress id={id}/>);
 const open=document.getElementById(`poll-publication-review-${id}`)!;
 await act(async()=>{expect((await executeAskVFormControl(open,'review')).ok).toBe(true);});
 expect(state.sendAsync).not.toHaveBeenCalled();
 const confirm=document.getElementById(`poll-publication-confirm-${id}`)!;
 const token=readAskVFormControl(confirm)!.options!().find(v=>v.startsWith('confirm:'))!;
 state.sendAsync.mockResolvedValue({resource:{campaignId:id,state:{status:'published',version:2}}});
 state.read.mockResolvedValue({...state.data,state:{status:'published',version:2}});
 let result:any;await act(async()=>{result=await executeAskVFormControl(confirm,token);});
 expect(result).toMatchObject({ok:true,verified:true});expect(result.message).toMatch(/published and read back/);
 expect(state.sendAsync).toHaveBeenCalledWith({path:`/form-campaigns/${id}/publish`,payload:{},version:1,durable:true});
});
it('exposes validated timezone text through actual parsed page context without a truncated enum',async()=>{
 await mount();const element=document.querySelector<HTMLSelectElement>('[data-testid="poll-timezone"]')!;
 const control=readAskVPageContext('/work-hub').pageControls!.find(control=>control.id==='poll-timezone')!;
 expect(control.kind).toBe('text');expect(control.options).toBeUndefined();
 for(const value of ['America/Chicago','America/Denver','UTC']){
  await act(async()=>{expect((await executeAskVFormControl(element,value)).ok).toBe(true);});expect(element.value).toBe(value);
 }
 await act(async()=>{expect((await executeAskVFormControl(element,'Not/A_Timezone')).ok).toBe(false);});expect(element.value).toBe('UTC');
 // Intl accepts this alias, but it is not a rendered option and must also be refused.
 if(![...element.options].some(option=>option.value==='US/Mountain')){
  await act(async()=>{expect((await executeAskVFormControl(element,'US/Mountain')).ok).toBe(false);});expect(element.value).toBe('UTC');
 }
});

it.each(['unmount','account','view'])('does not certify a publication after current context changes: %s',async(mode)=>{
 const id='00000000-0000-4000-8000-000000000001';state.data={campaignId:id,config:initial(),state:{status:'draft',version:1},canManage:true,counts:{assigned:0,eligible:0,responded:0,pending:0,overdue:0,excluded:0},resultsVisible:true,totals:null,receipts:null,briefings:[]};
 const view=render(<OwnerProgress id={id}/>);await act(async()=>{await executeAskVFormControl(document.getElementById(`poll-publication-review-${id}`)!,'review');});
 const confirm=document.getElementById(`poll-publication-confirm-${id}`)!;const token=readAskVFormControl(confirm)!.options!().find(v=>v.startsWith('confirm:'))!;
 let finish!:(v:any)=>void;state.sendAsync.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));state.read.mockResolvedValue({...state.data,state:{status:'published',version:2}});
 const pending=executeAskVFormControl(confirm,token);await waitFor(()=>expect(finish).toBeTypeOf('function'));if(mode==='unmount')view.unmount();else if(mode==='account'){state.identity='another:company';view.rerender(<OwnerProgress id={id}/>);}else view.rerender(<OwnerProgress id='00000000-0000-4000-8000-000000000002'/>);
 await act(async()=>{finish({resource:{campaignId:id,state:{status:'published',version:2}}});});expect((await pending).ok).toBe(false);
});

it('offers usable voice recovery on an uncertain remounted draft instead of another create',async()=>{
 const config=initial();state.pending={durable:true,path:'/form-campaigns',payload:config};state.retry.mockResolvedValue({resource:{campaignId:'recovered',state:{version:1}}});state.read.mockResolvedValue({config,state:{version:1}});
 await mount();const timezone=document.querySelector<HTMLSelectElement>('[data-testid="poll-timezone"]')!;const before=timezone.value;expect((await executeAskVFormControl(timezone,'America/Denver')).ok).toBe(false);expect(timezone.value).toBe(before);const button=document.getElementById('poll-review')!;expect(button.matches(':disabled')).toBe(false);expect(readAskVFormControl(button)!.options!()).toContain('recover');
 let result:any;await act(async()=>{result=await executeAskVFormControl(button,'recover');});expect(result).toMatchObject({ok:true,verified:true});expect(state.retry).toHaveBeenCalledTimes(1);expect(state.sendAsync).not.toHaveBeenCalled();
});

it('exposes publication recovery after canonical state is already published',async()=>{
 const id='00000000-0000-4000-8000-000000000001';state.data={campaignId:id,config:initial(),state:{status:'published',version:2},canManage:true,counts:{assigned:0,eligible:0,responded:0,pending:0,overdue:0,excluded:0},resultsVisible:true,totals:null,receipts:null,briefings:[]};
 state.pending={durable:true,path:`/form-campaigns/${id}/publish`,payload:{}};state.retry.mockResolvedValue({resource:{campaignId:id,state:{status:'published',version:2}}});state.read.mockResolvedValue(state.data);
 render(<OwnerProgress id={id}/>);const button=document.getElementById(`poll-publication-recovery-${id}`)!;expect(button).toBeTruthy();
 let result:any;await act(async()=>{result=await executeAskVFormControl(button,'recover');});expect(result).toMatchObject({ok:true,verified:true});expect(state.retry).toHaveBeenCalledTimes(1);expect(state.sendAsync).not.toHaveBeenCalled();
});
it('manual Save explicitly confirms the current voice-reviewed draft instead of doing nothing',async()=>{
 const config=initial();state.sendAsync.mockResolvedValue({resource:{campaignId:'hybrid-save',state:{version:1}}});state.read.mockResolvedValue({config,state:{version:1}});
 await mount();await act(async()=>{await executeAskVFormControl(document.getElementById('poll-review')!,'review');});
 await act(async()=>{document.getElementById('poll-save')!.click();});await waitFor(()=>expect(state.sendAsync).toHaveBeenCalledTimes(1));expect(state.read).toHaveBeenCalledWith('/form-campaigns/hybrid-save');
});
