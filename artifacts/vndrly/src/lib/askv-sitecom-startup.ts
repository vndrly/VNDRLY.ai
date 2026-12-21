import {addAskVToolLocation} from './askv-tool-location';
type Actor={userId:number;vendorId:number;activeMembershipId:number|null};
type Args={operationId:string;partnerId:number;siteName:string;gateName:string;address?:string;expectedActor:Actor};
const same=(user:any,actor:Actor)=>(user.userId??user.id)===actor.userId&&user.vendorId===actor.vendorId&&(user.activeMembershipId??null)===actor.activeMembershipId;
export async function createSiteComGateFromCheckIn(input:Record<string,unknown>){
 const args=input as unknown as Args;
 if(!/^\/(?:gate|site-security|gatekeeper)\/?$/.test(window.location.pathname))return {ok:false,message:'The check-in/check-out card is not open.'};
 if(!args.expectedActor||!Number.isSafeInteger(args.partnerId)||!args.siteName?.trim()||!args.gateName?.trim()||!/^[0-9a-f-]{36}$/i.test(args.operationId??''))return {ok:false,message:'The site and gate command is incomplete.'};
 const request=async(url:string,body?:unknown)=>{const response=await fetch(url,{credentials:'include',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error(`SiteCom request did not complete (${response.status}). Retry the same command.`);return response.json();};
 const key=`askv:sitecom-startup:${args.expectedActor.userId}:${args.operationId}`;
 try{
  if(!same(await request('/api/auth/me'),args.expectedActor))return {ok:false,message:'The active company changed. Nothing was submitted.'};
  const fingerprint=JSON.stringify(args);let pending:any;try{pending=JSON.parse(sessionStorage.getItem(key)||'null');}catch{throw Error('The previous startup result must be recovered before a replacement command.');}
  if(pending&&pending.fingerprint!==fingerprint)throw Error('The startup command changed. Keep its original operation when retrying.');
  if(!pending){const location=await addAskVToolLocation('create_sitecom_gate',{});pending={fingerprint,payload:{operationId:args.operationId,partnerId:args.partnerId,name:args.siteName.trim(),gateName:args.gateName.trim(),address:args.address?.trim()??'',latitude:location.latitude,longitude:location.longitude,expectedActor:args.expectedActor,beginCheckIns:true}};sessionStorage.setItem(key,JSON.stringify(pending));}
  if(!same(await request('/api/auth/me'),args.expectedActor))return {ok:false,message:'The active company changed. Nothing further was submitted.'};
  const created=await request('/api/gate-change-over/site-startups',pending.payload);
  if(!Number.isSafeInteger(created.siteId)||typeof created.stationId!=='string')throw Error('The site and gate save returned no canonical receipt.');
  const [site,gates]=await Promise.all([request(`/api/site-locations/${created.siteId}`),request(`/api/gate-change-over/station-management/stations?siteId=${created.siteId}`)]);
  if(site.id!==created.siteId||site.name!==args.siteName.trim()||!gates.stations?.some((gate:any)=>gate.id===created.stationId&&gate.name===args.gateName.trim()))throw Error('The site and gate could not yet be verified. Retry the same command.');
  if(!same(await request('/api/auth/me'),args.expectedActor))return {ok:false,message:'Site and gate saved, but the active company changed before selection.'};
  if(created.operatingGate?.stationId!==created.stationId||created.operatingGate?.siteId!==created.siteId)return {ok:false,saved:true,message:"Site and gate saved, but the operating check-in context was not verified. Retry the same command."};
  const requestId=crypto.randomUUID();
  const selected=await new Promise<boolean>(resolve=>{const finish=(ok:boolean)=>{clearTimeout(timer);window.removeEventListener('askv:sitecom-startup-selected',receive);resolve(ok);};const receive=(event:Event)=>{const detail=(event as CustomEvent).detail;if(detail?.requestId===requestId)finish(detail.ok===true);};const timer=setTimeout(()=>finish(false),10000);window.addEventListener('askv:sitecom-startup-selected',receive);window.dispatchEvent(new CustomEvent('askv:sitecom-startup-saved',{detail:{requestId,site,stationId:created.stationId,expectedActor:args.expectedActor}}));});
  sessionStorage.removeItem(key);
  return {ok:true,verified:true,saved:true,selected,siteId:created.siteId,stationId:created.stationId,message:selected?'Site and gate created. Check-ins are ready here.':'Site and gate created; check-in card selection was not confirmed.'};
 }catch(error){return {ok:false,message:error instanceof Error?error.message:'Site and gate were not verified. Retry the same command.'};}
}
