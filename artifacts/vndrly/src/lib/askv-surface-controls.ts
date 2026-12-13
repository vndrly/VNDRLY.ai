import type { VoicePageControl } from "@workspace/gate-booth";
export type SurfaceControl = VoicePageControl & { run:(value:string)=>{ok:boolean;message:string}|Promise<{ok:boolean;message:string}> };
const surfaces = new Map<symbol,()=>SurfaceControl[]>(), running = new Set<string>();
const dialogOpen=()=>[...document.querySelectorAll<HTMLElement>("[role=dialog]")].some(element=>!element.closest("[hidden],[aria-hidden=true]")&&getComputedStyle(element).display!=="none");
export function notifyAskVSurfaceControls(){window.dispatchEvent(new Event("askv:surface-controls-changed"));}
/** Exact component callbacks for non-saving screen operations; domain saves keep their existing tools. */
export function registerAskVSurfaceControls(read:()=>SurfaceControl[]){const key=Symbol();surfaces.set(key,read);notifyAskVSurfaceControls();return()=>{surfaces.delete(key);notifyAskVSurfaceControls();};}
export function readAskVSurfaceControls():SurfaceControl[]{return dialogOpen()?[]:[...surfaces.values()].flatMap(read=>read());}
export async function executeAskVSurfaceControl(id:unknown,value:unknown){
 const matches=readAskVSurfaceControls().filter(control=>control.id===id);if(!matches.length)return undefined;
 if(matches.length!==1||matches[0].disabled||matches[0].saves||typeof value!=="string"||value.length>4000||running.has(String(id)))return{ok:false,message:"That screen control is unavailable, ambiguous or busy."};
 const control=matches[0];if(control.options&&!control.options.includes(value))return{ok:false,message:"Choose one exact currently offered option."};
 if(control.kind==="button"&&value!=="activate")return{ok:false,message:"Send activate for this screen action."};
 running.add(control.id);try{return await control.run(value);}catch{return{ok:false,message:"The screen operation did not complete. Check the current view."};}finally{running.delete(control.id);}
}
