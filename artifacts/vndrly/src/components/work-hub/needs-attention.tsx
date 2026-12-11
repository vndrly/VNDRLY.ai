import VoicemailPlayback from "./voicemail-playback";
import { useEffect, useRef, useState } from "react";
import { useQueries, useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, CircleAlert, CalendarDays, Mail, MessageSquare, PhoneMissed, Play, Hash, Vote, Trash2 } from "lucide-react";
import { workHubRequest } from "@/lib/work-hub-client";
import { useAuth } from "@/hooks/use-auth";
import { connectorRequest, useAccounts, useConnectorScope, type Account, type Message, type Selection } from "./connector-client";

type Row = Record<string, any>;
export {attentionItems,type AttentionItem} from "./attention-items";
import {attentionItems,type AttentionItem} from "./attention-items";
const icons={email:Mail,call:PhoneMissed,voicemail:Play,meeting:CalendarDays,conversation:MessageSquare,poll:Vote,notification:BellRing};
function AttentionVoicemail({item}:{item:AttentionItem}) {
 const audioRef=useRef<HTMLAudioElement|null>(null);
 return <div className="hub-attention-playback"><VoicemailPlayback audioRef={audioRef} src={`/api/work-hub/voicemail/${encodeURIComponent(item.source.id)}/audio`} label={`Voicemail from ${item.title}`} durationMs={item.source.durationMs ?? 0} onPlay={()=>{}} /></div>;
}
export function NeedsAttention({channels,polls,notifications,onOpen,onEmail,search=""}:{channels:Row[];polls:Row[];notifications:Row[];onOpen:(item:AttentionItem)=>void;onEmail:(selection:Selection)=>void;search?:string}){
 const scope=useConnectorScope();const {user}=useAuth();const accounts=useAccounts(!!user);
 const cache=useQueryClient();
 const removeVoicemail=useMutation({
  mutationFn:(id:string)=>workHubRequest(`/voicemail/${encodeURIComponent(id)}`,{method:"DELETE"}),
  onSuccess:async(_result,id)=>{
   cache.setQueryData<Row[]>(["comms-attention",scope,"voicemail"],rows=>rows?.filter(row=>row.id!==id));
   await Promise.all([cache.invalidateQueries({queryKey:["comms-attention",scope,"voicemail"]}),cache.invalidateQueries({queryKey:["work-hub","voicemail"]})]);
  },
 });
 const [now,setNow]=useState(Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer);},[]);
 const sources=useQueries({queries:["calls","voicemail","calendar"].map(source=>({queryKey:["comms-attention",scope,source],enabled:!!user,queryFn:()=>workHubRequest<any>(source==="calendar"?`/calendar?start=${new Date(Date.now()).toISOString()}&end=${new Date(Date.now()+86400000).toISOString()}&workerUserId=${user!.userId}`:`/${source}`),refetchInterval:60000,refetchIntervalInBackground:false,retry:false}))});
 const mailAccounts=(accounts.data?.accounts||[]).filter(account=>account.status==="connected"&&["gmail","outlook"].includes(account.provider));
 const emails=useQueries({queries:mailAccounts.map(account=>{const folder=account.provider==="gmail"?"INBOX":"inbox";return {queryKey:["comms-mail",scope,account.id,folder,undefined,"",50],queryFn:({signal}:{signal:AbortSignal})=>connectorRequest<{items:Message[]}>(`/accounts/${account.id}/messages?folder=${folder}&limit=50`,undefined,signal),staleTime:30000,refetchInterval:60000,refetchIntervalInBackground:false,retry:false};})});
 const items=attentionItems({calls:Array.isArray(sources[0].data)?sources[0].data:[],voicemail:Array.isArray(sources[1].data)?sources[1].data:[],meetings:sources[2].data?.meetings||[],channels,polls,notifications,emails:mailAccounts.map((account,index)=>({account,items:emails[index].data?.items||[]}))},now).filter(item=>`${item.title} ${item.reason}`.toLowerCase().includes(search.toLowerCase()));
 const pending=sources.some(source=>source.isPending)||emails.some(source=>source.isPending)||accounts.isPending;
 const failed=sources.some(source=>source.isError)||emails.some(source=>source.isError)||accounts.isError;
 return <details aria-label="Needs attention" className="mt-4 hub-attention-section"><summary className="hub-attention-heading"><i className="hub-comms-icon-slot"><CircleAlert aria-hidden="true" className="size-4" style={{color:"var(--brand-primary)"}}/>{items.length > 0 && <b className="hub-comms-unread-badge" aria-label={`${items.length} items need attention`}>{items.length}</b>}</i>Needs attention<span className="hub-attention-total" aria-label="Total items needing attention">{items.length}</span></summary>
 {items.map(item=>{
  const isChannel=item.kind==="conversation" && (item.source.contextKind!=="chat" || String(item.source.contextId??"").startsWith("group:"));
  const Icon=isChannel?Hash:icons[item.kind];
  const open=()=>item.kind==="email"?onEmail({account:item.source.account,kind:"email",folder:{id:item.source.account.provider==="gmail"?"INBOX":"inbox",name:"Inbox"},message:item.source as Message}):onOpen(item);
  if(item.kind!=="voicemail") return <button key={item.id} type="button" className="hub-attention-row" onClick={open}><Icon aria-hidden="true" className="size-4 shrink-0 mt-0.5" style={{color:"var(--brand-primary)"}}/><span className="hub-attention-copy"><strong>{item.title}</strong><small>{item.reason}</small></span></button>;
  return <div key={item.id} className="hub-attention-row">
   <Icon aria-hidden="true" className="size-4 shrink-0 mt-2" style={{color:"var(--brand-primary)"}}/>
   <div className="min-w-0 flex-1">
    <div className="flex flex-wrap items-center gap-x-3">
     <button type="button" className="text-left text-sm font-semibold" onClick={open}>{item.title}</button>
     <AttentionVoicemail item={item}/>
     <button type="button" className="ml-auto inline-flex min-h-8 items-center gap-1.5 border-0 bg-transparent text-sm disabled:opacity-50" aria-label={`Delete voicemail from ${item.title}`} disabled={removeVoicemail.isPending} onClick={()=>removeVoicemail.mutate(String(item.source.id))}>Delete<Trash2 aria-hidden="true" className="size-3.5" style={{color:"var(--brand-primary)"}}/></button>
    </div>
    <div className="flex flex-wrap items-baseline gap-2 text-sm"><span className="text-xs text-muted-foreground">{Math.max(0,Math.round((item.source.durationMs ?? 0)/1000))} seconds</span><span>{item.source.transcript || "Transcript unavailable."}</span></div>
   </div>
  </div>;
 })}
 {removeVoicemail.isError&&<p role="alert" className="text-sm">Could not delete voicemail. Please try again.</p>}
 {!pending&&!items.length&&<p className="text-sm text-muted-foreground">{failed?"Available communications have no attention items.":"Nothing needs your attention right now."}</p>}
 </details>;
}
