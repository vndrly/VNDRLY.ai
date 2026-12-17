import {useEffect,useRef} from "react";
import {registerVoicePageContext,notifyVoicePageContextChanged,readVoicePageContext,type VoicePageControl} from "@workspace/gate-booth";
import {registerAskVControlResolver} from "./askv-client-tools";
import {captureAuthScope,isAuthScopeCurrent} from "./auth";
export type ProductDraftControl=VoicePageControl & {run:(value:string)=>void};
/** Product-owned draft callbacks only. Saving remains with canonical confirmed tools or the user. */
export function useProductAskVControls(path:string,title:string,controls:ProductDraftControl[],dialog=false){
 const latest=useRef(controls);latest.current=controls;
 const snapshot=JSON.stringify(controls.map(({run:_run,...control})=>control));
 useEffect(()=>{
  const scope=captureAuthScope();
  const stop=registerVoicePageContext(()=>isAuthScopeCurrent(scope)?{path,title,activity:{kind:dialog?"dialog":"page",title,fields:[],controls:latest.current.map(control=>({label:control.label,disabled:Boolean(control.disabled)}))},pageControls:latest.current.map(({run:_run,...control})=>control)}:undefined);
  const remove=registerAskVControlResolver([path],(id,value)=>{
   if(!isAuthScopeCurrent(scope))return "The account changed. Open the current product again.";
   if(!dialog&&readVoicePageContext(path)?.activity?.kind==="dialog")return undefined;
   const matches=latest.current.filter(control=>control.id===id);if(!matches.length)return undefined;
   const control=matches[0];if(matches.length!==1||control.disabled||control.saves||typeof value!=="string"||value.length>500)return "That draft control is unavailable.";
   if(control.options&&!control.options.includes(value))return "Choose one exact currently offered option.";
   if(control.kind==="button"&&value!=="activate")return "Send activate to open this control.";
   control.run(value);return true;
  });
  return()=>{remove();stop();};
 },[path,title,dialog]);
 useEffect(()=>{notifyVoicePageContextChanged();},[snapshot]);
}
