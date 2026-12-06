import { useEffect, useRef, useState, useCallback } from 'react';
export type CompanyPolicyState={policy:{enabled:boolean;version:number;verifiedByUserId?:number;effectiveAt?:string}|null;available:boolean};
export const COMPANY_TRANSCRIPTION_COPY={
 title:'Company transcription policy',
 scope:'Authorize transcription for all company employees in internal calls, meetings and voicemail without individual prompts. Guests and external participants require separate authorization.',
 disclosure:'A persistent transcription notice is shown to participants. Microphone permissions and audio controls still apply.',
 partnerUnavailable:'Company transcription policy is unavailable for partner companies. Internal calling currently supports vendor companies only.',
 unavailable:'The internal speech engine is unavailable. Calls and voicemail playback still work.',
 loading:'Loading company policy…',loadError:'Company transcription settings unavailable.',saving:'Saving and verifying company policy…',
 saved:'Company policy saved and verified.',saveError:'Could not verify the saved policy. Refresh before retrying.',
 enable:'Enable company transcription',disable:'Disable company transcription',confirm:'Confirm company policy',cancel:'Cancel',refresh:'Refresh policy',
};
export function canAdministerCompanyPolicy(user:{vendorId?:number|null;activeMembershipId?:number|null;availableMemberships?:Array<{id:number;role:string}>}|null|undefined,vendorId?:number){
 return Boolean(user?.vendorId && (!vendorId||vendorId===user.vendorId) && user.availableMemberships?.some(m=>m.id===user.activeMembershipId&&m.role==='admin'));
}
export function useCompanyTranscriptionPolicy(key:string,allowed:boolean,request:(body?:{enabled:boolean;expectedVersion:number;operationId:string})=>Promise<CompanyPolicyState>,operationId:()=>string){
 const [state,setState]=useState<CompanyPolicyState|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[review,setReview]=useState<boolean|null>(null);
 const epoch=useRef({key,value:0});if(epoch.current.key!==key){epoch.current={key,value:epoch.current.value+1};}
 const load=useCallback(async()=>{const version=epoch.current.value;setState(null);setNotice('');setReview(null);try{const result=await request();if(epoch.current.value===version)setState(result);}catch{if(epoch.current.value===version)setNotice(COMPANY_TRANSCRIPTION_COPY.loadError);}},[request]);
 useEffect(()=>{setState(null);setNotice('');setBusy(false);setReview(null);if(allowed)void load();return()=>{epoch.current.value++;};},[key,allowed,load]);
 const confirm=async()=>{
  if(!allowed||!state||review===null||busy)return;
  const version=epoch.current.value,enabled=review;setBusy(true);setNotice('');
  try{const saved=await request({enabled,expectedVersion:state.policy?.version??0,operationId:operationId()});if(epoch.current.value!==version)return;
   const verified=await request();if(epoch.current.value!==version)return;
   if(!verified.policy||verified.policy.enabled!==enabled||verified.policy.version!==saved.policy?.version)throw new Error('readback differs');
   setState(verified);setNotice(COMPANY_TRANSCRIPTION_COPY.saved);setReview(null);
  }catch{if(epoch.current.value===version){setState(null);setReview(null);setNotice(COMPANY_TRANSCRIPTION_COPY.saveError);}}
  finally{if(epoch.current.value===version)setBusy(false);}
 };
 return {state,busy,notice,review,setReview,refresh:load,confirm};
}
