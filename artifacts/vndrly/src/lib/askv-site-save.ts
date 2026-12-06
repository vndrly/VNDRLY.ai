import { withRequestDeadline } from './request-deadline';
import type { AskVFormControl } from './askv-form-controls';
type Payload = {partnerId:number;name:string;address:string;latitude:number;longitude:number;siteRadiusMeters:number|null;photoUrl:string|null;afe:string|null;autoAssignAllVendors:boolean;gateLink?:{targetSiteId?:number;name?:string}};
type Config={element:HTMLElement;actor:string;pendingScope?:string;recoverySnapshot?:()=>string;snapshot:()=>string;payload:()=>Payload;available:()=>boolean;onSaved:(site:any)=>void};
/** Retains the exact command identity and reviewed draft, never credentials. Recovery reuses the server receipt. */
export function createSiteSaveControl(c:Config):AskVFormControl {
 const request=(url:string,init?:RequestInit)=>withRequestDeadline(async signal=>{const response=await fetch(url,{...init,signal});if(!response.ok)throw Error(`Site request returned ${response.status}; completion is unverified`);return response.json();},{timeoutMs:15000,timeoutMessage:'Site request timed out; completion is unverified'});
 const key=`askv:site-create:${c.pendingScope??c.actor}`;let review:{token:string;snapshot:string;expires:number}|undefined;let busy=false;
 const pending=()=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return {unreadable:true};}};
 const notify=()=>window.dispatchEvent(new Event('askv:staff-controls-changed'));
 const refused=()=>({ok:false,message:'Site review is unavailable, invalid, changed or expired. Nothing further was submitted. Review the current site again.'});
 return {kind:'button',saves:true,options:()=>['review','cancel',...(pending()?['recover']:[]),...(review&&review.expires>Date.now()?[`confirm:${review.token}`]:[])],run:async value=>{
  if(busy||!c.element.isConnected)return refused();
  if(value==='cancel'){review=undefined;notify();return {ok:true,message:'Site review cancelled. An unresolved save, if present, is retained for recovery.'};}
  const draft=c.payload();
  if(!c.available() || !Number.isInteger(draft.partnerId) || draft.partnerId<1 || !draft.name.trim() || !draft.address.trim() || !Number.isFinite(draft.latitude) || Math.abs(draft.latitude)>90 || !Number.isFinite(draft.longitude) || Math.abs(draft.longitude)>180 || draft.siteRadiusMeters!==null && (!Number.isInteger(draft.siteRadiusMeters)||draft.siteRadiusMeters<1||draft.siteRadiusMeters>10000))return refused();
  const snapshot=c.snapshot();
  if(value==='review'){
   if(pending())return {ok:false,message:'A site save is unresolved. Use recover to read or replay its exact operation before creating another site.'};
   review={token:crypto.randomUUID(),snapshot,expires:Date.now()+120000};notify();
   return {ok:true,message:`Review site creation: ${JSON.stringify(c.payload())}. Nothing has been saved. Obtain explicit confirmation of this exact site, then send confirm:${review.token}.`};
  }
  let command=pending();
  if(value!=='recover'){
   const approved=review;review=undefined;notify();
   if(command||!approved||value!==`confirm:${approved.token}`||approved.snapshot!==snapshot||approved.expires<=Date.now())return refused();
   command={operationId:crypto.randomUUID(),payload:c.payload(),snapshot,recoverySnapshot:c.recoverySnapshot?.()??snapshot};
   localStorage.setItem(key,JSON.stringify(command));
  }else if(!command||command.unreadable||(command.recoverySnapshot??command.snapshot)!==(c.recoverySnapshot?.()??snapshot)||JSON.stringify(command.payload)!==JSON.stringify(c.payload()))return refused();
  busy=true;
  try{
   const created=await request('/api/site-locations',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({...command.payload,operationId:command.operationId,expectedActor:c.actor})});
   if(!Number.isInteger(created.id))throw Error('Site save returned no canonical ID');
   const saved=await request(`/api/site-locations/${created.id}`,{credentials:'include',cache:'no-store'});
   if(!c.available()||c.snapshot()!==snapshot)throw Error('Site form or company changed during save');
   for(const field of ['partnerId','name','address','latitude','longitude','photoUrl','afe'] as const)if((saved[field]??null)!==(command.payload[field]??null))throw Error(`Saved site ${field} differs from reviewed draft`);
   if(saved.id!==created.id||saved.siteRadiusMeters!==(command.payload.siteRadiusMeters??1609))throw Error('Saved site ID or radius differs from review');
   const link=command.payload.gateLink;
   if(link?.name && (saved.gateLinkName!==link.name || !saved.gateLinkId))throw Error('Saved linked gate differs from review');
   if(link?.targetSiteId){const target=await request(`/api/site-locations/${link.targetSiteId}`,{credentials:'include',cache:'no-store'});if(!saved.gateLinkId||saved.gateLinkId!==target.gateLinkId||target.partnerId!==saved.partnerId)throw Error('Saved linked gate target differs from review');}
   if(!c.available()||c.snapshot()!==snapshot)throw Error('Site form or company changed during readback');
   localStorage.removeItem(key);c.onSaved(saved);return {ok:true,verified:true as const,message:`Site ${saved.name} saved and verified by canonical readback (ID ${saved.id}).`};
  }catch(error){return {ok:false,message:`${error instanceof Error?error.message:'Site save failed'}. Completion is unverified. The exact operation is retained; use recover, never create a replacement operation.`};}
  finally{busy=false;notify();}
 }};
}



