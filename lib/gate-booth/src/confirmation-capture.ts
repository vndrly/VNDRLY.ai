/** A single readback owns one short answer window. Partial transcripts never authorize a save. */
export const CONFIRMATION_TURN_DETECTION = { type:"server_vad", threshold:0.6, prefixPaddingMs:200, silenceDurationMs:300, createResponse:false, interruptResponse:false } as const;
export function createConfirmationCapture(options:{key:()=>string|null;capture:(listening:boolean,clear?:boolean)=>void;discard:(id:string)=>void}, waitMs=8000, transcriptMs=3000) {
 let generation=0, pending=false, listening=false, key:string|null=null, timer:ReturnType<typeof setTimeout>|undefined;
 const items=new Set<string>();
 const close=(discard:boolean)=>{clearTimeout(timer);timer=undefined;const wasPending=pending;pending=false;listening=false;key=null;if(discard)items.forEach(id=>options.discard(id));items.clear();if(wasPending)options.capture(false,true);};
 return {
  prepare(next:string){close(true);const ticket=++generation;key=next;pending=true;options.capture(false,true);timer=setTimeout(()=>close(true),20000);return ticket;},
  begin(ticket:number){if(ticket!==generation||!pending||options.key()!==key){if(ticket===generation)close(true);return;}clearTimeout(timer);listening=true;options.capture(true);timer=setTimeout(()=>close(true),waitMs);},
  speechStarted(id:string){if(listening&&pending&&options.key()===key)items.add(id);},
  speechStopped(){if(!pending||!listening)return;listening=false;options.capture(false);clearTimeout(timer);timer=setTimeout(()=>close(true),transcriptMs);},
  accept(id:string){if(!pending||!items.has(id)||options.key()!==key){return false;}close(false);return true;},
  pending:()=>pending,
  stop(){++generation;close(true);},
 };
}
