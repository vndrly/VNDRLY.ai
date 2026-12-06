import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { executeAskVFormControl, readAskVFormControl } from '@/lib/askv-form-controls';
import SiteLocations from './site-locations';
import { applyAskVClientIntentVerified } from '@/lib/askv-client-intents';
import '@/lib/i18n';
const state=vi.hoisted(()=>({user:{iat:100,sv:1,userId:990001,role:'partner',partnerId:990001,activeMembershipId:990001,availableMemberships:[{id:990001,role:'admin'}]}}));
vi.mock('@/hooks/use-auth',()=>({useAuth:()=>({user:state.user})}));
vi.mock('@/components/site-location-map',()=>({SiteLocationMap:()=> <div>Map preview</div>}));
beforeEach(()=>vi.stubGlobal('ResizeObserver',class{observe(){}unobserve(){}disconnect(){}}));
afterEach(()=>{cleanup();state.user={...state.user,iat:100,sv:1};localStorage.clear();vi.unstubAllGlobals();});
async function draft(){
 await screen.findByTestId('button-add-site');
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-add-site',value:'activate'}})).ok).toBe(true);});
 for(const [id,value] of Object.entries({'input-site-name':'Synthetic Voice Site','input-address':'Synthetic address','input-latitude':'35','input-longitude':'-97','input-create-afe':'SYNTHETIC-AFE'})){
  await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:id,value}})).ok).toBe(true);});
 }
}
function mount(){return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><main><SiteLocations embedded/></main></QueryClientProvider>);}
it('operates the actual Add Site draft, review, one Confirm, canonical POST and exact GET readback',async()=>{
 const writes:any[]=[];let saved:any;
 vi.stubGlobal('fetch',vi.fn(async(input:any,init:any)=>{
  const path=new URL(input instanceof Request?input.url:input,location.origin).pathname;
  if(init?.method==='POST'){const body=JSON.parse(init.body);writes.push(body);saved={...body,id:991001};return Response.json(saved);}
  if(path.endsWith('/991001'))return Response.json(saved);
  return Response.json(path.endsWith('/safety/capabilities')?{data:{isPartnerHse:false}}:path.endsWith('/partners')?[{id:990001,name:'Synthetic Partner'}]:[]);
 }));mount();
 expect((await screen.findByTestId('button-add-site')).dataset.askvSaves).toBe('false');
 await draft();expect((screen.getByTestId('input-site-name') as HTMLInputElement).value).toBe('Synthetic Voice Site');expect(writes).toHaveLength(0);
 const button=screen.getByTestId('button-submit-site');
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'confirm'}})).ok).toBe(false);expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'review'}})).ok).toBe(true);});
 const confirm=readAskVFormControl(button)!.options!().find(v=>v.startsWith('confirm:'))!;
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:confirm}})).ok).toBe(true);});
 expect(writes).toHaveLength(1);expect(writes[0]).toMatchObject({partnerId:990001,name:'Synthetic Voice Site',afe:'SYNTHETIC-AFE',autoAssignAllVendors:true});expect(writes[0].operationId).toMatch(/^[a-f0-9-]{36}$/);
 await waitFor(()=>expect(screen.queryByTestId('input-site-name')).toBeNull());
 expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:confirm}})).ok).toBe(false);expect(writes).toHaveLength(1);
});
it('invalidates review after editing and on form dismissal',async()=>{
 const fetcher=vi.fn(async()=>Response.json([]));vi.stubGlobal('fetch',fetcher);mount();await draft();
 const button=screen.getByTestId('button-submit-site');await act(async()=>{await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'review'}});});
 const confirm=readAskVFormControl(button)!.options!().find(v=>v.startsWith('confirm:'))!;
 await act(async()=>{await executeAskVFormControl(screen.getByTestId('input-site-name'),'Changed synthetic site');});
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:confirm}})).ok).toBe(false);});
 expect(fetcher.mock.calls.some((c:any)=>c[1]?.method==='POST')).toBe(false);
 fireEvent.keyDown(document,{key:'Escape'});await waitFor(()=>expect(button.isConnected).toBe(false));expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:confirm}})).ok).toBe(false);
});
it('retains unresolved saves across re-login with a new issuance and restores the exact reviewed draft after dismissal and recovers a lost response with the same operation',async()=>{
 const operations=new Map<string,any>();const attempts:string[]=[];const actors:string[]=[];let lose=true;
 vi.stubGlobal('fetch',vi.fn(async(input:any,init:any)=>{const path=new URL(input instanceof Request?input.url:input,location.origin).pathname;
  if(init?.method==='POST'){const body=JSON.parse(init.body);attempts.push(body.operationId);actors.push(body.expectedActor);if(!operations.has(body.operationId))operations.set(body.operationId,{...body,id:991002});if(lose){lose=false;throw Error('Synthetic response loss after commit');}return Response.json(operations.get(body.operationId));}
  if(path.endsWith('/991002'))return Response.json([...operations.values()][0]);
  return Response.json(path.endsWith('/safety/capabilities')?{data:{isPartnerHse:false}}:[]);
 }));mount();await draft();
 await act(async()=>{await executeAskVFormControl(screen.getByTestId('input-latitude'),'35.000');});
 let button=screen.getByTestId('button-submit-site');await act(async()=>{await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'review'}});});
 const confirm=readAskVFormControl(button)!.options!().find(v=>v.startsWith('confirm:'))!;
 await act(async()=>{const result=await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:confirm}});expect(result.ok).toBe(false);expect(result.message).toMatch(/unverified/);});
 fireEvent.keyDown(document,{key:'Escape'});await waitFor(()=>expect(button.isConnected).toBe(false));
 cleanup();state.user={...state.user,iat:200};mount();
 await act(async()=>{await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-add-site',value:'activate'}});});
 await waitFor(()=>expect((screen.getByTestId('input-latitude') as HTMLInputElement).value).toBe('35.000'));
 button=screen.getByTestId('button-submit-site');expect(readAskVFormControl(button)!.options!()).toContain('recover');
 fireEvent.submit(button.closest('form')!);expect(attempts).toHaveLength(1);
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'review'}})).ok).toBe(false);});
 await act(async()=>{expect((await applyAskVClientIntentVerified({name:'focus_control',arguments:{controlId:'button-submit-site',value:'recover'}})).ok).toBe(true);});
 expect(attempts).toHaveLength(2);expect(attempts[0]).toBe(attempts[1]);expect(operations.size).toBe(1);expect(JSON.parse(actors[0])[4]).toBe(100);expect(JSON.parse(actors[1])[4]).toBe(200);
});
