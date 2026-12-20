import {useEffect,useRef,useState} from "react";
import {Platform} from "react-native";
import {fetch as nativeFetch} from "expo/fetch";
import {getApiBase} from "@/lib/api";
import {captureAuthScope,getToken,isAuthScopeCurrent} from "@/lib/auth";
import {useAuth} from "@/hooks/use-auth";

export type TicketLiveStatus="connecting"|"live"|"reconnecting"|"refreshed";
export type TicketStreamEvent={event:string;data:string;id?:string;retry?:number};
/** The same SSE framing used by the existing ticket-events endpoint. */
export function readTicketEvent(block:string):TicketStreamEvent|null{
 let event="message",id:string|undefined,retry:number|undefined;const data:string[]=[];
 for(const line of block.split(/\r?\n/)){if(line.startsWith(":"))continue;const colon=line.indexOf(":"),key=colon<0?line:line.slice(0,colon),value=colon<0?"":line.slice(colon+1).replace(/^ /,"");if(key==="event")event=value;else if(key==="data")data.push(value);else if(key==="id"&&!value.includes("\0"))id=value;else if(key==="retry"&&/^\d+$/.test(value))retry=Number(value);}
 return data.length||id!==undefined||retry!==undefined?{event,data:data.join("\n"),...(id!==undefined?{id}:{}),...(retry!==undefined?{retry}:{})}:null;
}
/** Native transport for the existing stream; endpoint, auth and event contract stay unchanged. */
export function useTicketLiveConnectionStatus({url,helloEventName,onHelloWithGap,enabled=true,onEvent}:{url:string;helloEventName?:string;onHelloWithGap?:()=>void;enabled?:boolean;onEvent?:(event:TicketStreamEvent)=>void}):TicketLiveStatus{
 const {user,activeMembershipId}=useAuth();
 const [status,setStatus]=useState<TicketLiveStatus>("connecting");
 const callbacks=useRef({onHelloWithGap,onEvent});callbacks.current={onHelloWithGap,onEvent};
 useEffect(()=>{
  if(!enabled||!user)return;
  const auth=captureAuthScope();let stopped=false,lastId="",retry=3000,timer:ReturnType<typeof setTimeout>|undefined,hold:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const current=()=>!stopped&&isAuthScopeCurrent(auth);
  const deliver=(message:TicketStreamEvent)=>{if(!current())return;if(message.id!==undefined)lastId=message.id;if(message.retry!==undefined&&Number.isFinite(message.retry))retry=message.retry;if(!message.data)return;callbacks.current.onEvent?.(message);if(message.event===helloEventName){try{if(JSON.parse(message.data).gap===true){callbacks.current.onHelloWithGap?.();setStatus("refreshed");if(hold)clearTimeout(hold);hold=setTimeout(()=>{if(current())setStatus(previous=>previous==="refreshed"?"live":previous);},3000);}}catch{/* Same malformed-hello behavior as web. */}}};
  async function connect(){
   if(!current())return;
   controller=new AbortController();
   try{
    const token=await getToken();if(!current())return;
    const base=getApiBase(),target=url.startsWith("/")?`${base}${url}`:url;
    // Ticket pages only consume their existing same-origin API stream.
    const parsed=new URL(target),origin=new URL(base);
    if(parsed.origin!==origin.origin||!["/api/tickets/events","/api/live-locations/events"].includes(parsed.pathname))throw new Error("Unexpected ticket stream destination");
    const headers:Record<string,string>={Accept:"text/event-stream","x-vndrly-client":"ios"};if(token)headers.Authorization=`Bearer ${token}`;if(lastId)headers["Last-Event-ID"]=lastId;
    const response=Platform.OS==="web"?await fetch(target,{headers,signal:controller.signal,credentials:"omit"}):await nativeFetch(target,{headers,signal:controller.signal});
    if(!current())return;
    if(!response.ok||!response.body)throw new Error("Ticket stream disconnected");
    setStatus(previous=>previous==="refreshed"?previous:"live");
    reader=response.body.getReader();const decoder=new TextDecoder();let buffer="";
    while(current()){const part=await reader.read();if(!current())return;if(part.done)break;buffer+=decoder.decode(part.value,{stream:true});let boundary:RegExpExecArray|null;while((boundary=/\r?\n\r?\n/.exec(buffer))){const block=buffer.slice(0,boundary.index);buffer=buffer.slice(boundary.index+boundary[0].length);const message=readTicketEvent(block);if(message)deliver(message);}}
    if(current())throw new Error("Ticket stream ended");
   }catch{if(current()){setStatus("reconnecting");timer=setTimeout(()=>void connect(),retry);}}
  }
  setStatus("connecting");void connect();
  return()=>{stopped=true;controller?.abort();void reader?.cancel().catch(()=>undefined);if(timer)clearTimeout(timer);if(hold)clearTimeout(hold);};
 },[url,helloEventName,enabled,user?.id,activeMembershipId]);
 return status;
}
