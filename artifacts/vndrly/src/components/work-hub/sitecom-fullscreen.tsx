import {createContext,useCallback,useContext,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import type {LucideIcon} from "lucide-react";
import {MapViewport} from "@/components/map-viewport";
import {useBrand,brandStyleVars} from "@/hooks/use-brand";
import "@/components/sitecom-surface.css";
type Controller={active:string|null;enter:(title:string,exit:()=>void)=>void;leave:(title:string)=>void};
const Context=createContext<Controller|null>(null);
/** One existing SiteCom viewport per Work Hub container; nested cards never change SiteCom's hook. */
export function WorkHubFullscreenProvider({children}:{children:ReactNode}){
 const brand=useBrand();const [stack,setStack]=useState<string[]>([]);const exits=useRef(new Map<string,()=>void>());
 const enter=useCallback((title:string,exit:()=>void)=>{exits.current.set(title,exit);setStack(old=>old.includes(title)?old:[...old,title]);},[]);
 const leave=useCallback((title:string)=>{exits.current.delete(title);setStack(old=>old.filter(item=>item!==title));},[]);
 const exitAll=()=>{for(const exit of exits.current.values())exit();exits.current.clear();setStack([]);};
 const active=stack.at(-1)??null;
 return <Context.Provider value={{active,enter,leave}}><MapViewport expanded={active!==null} onExitFullscreen={exitAll}>
  <div className={active?"portal-layout work-hub-surface work-hub-fullscreen-context":"portal-layout work-hub-surface work-hub-inline-context"} data-work-hub={true} style={active?brandStyleVars(brand):undefined}>{children}</div>
 </MapViewport></Context.Provider>;
}
/** The original cards stay mounted. Only the selected Work Hub card occupies SiteCom's viewport. */
export function SiteComFullscreen(props:{expanded:boolean;onExit:()=>void;title:string;icon:LucideIcon;children:ReactNode}){
 const controller=useContext(Context);const exit=useRef(props.onExit);exit.current=props.onExit;
 useLayoutEffect(()=>{if(!controller||!props.expanded)return;controller.enter(props.title,()=>exit.current());return()=>controller.leave(props.title);},[controller?.enter,controller?.leave,props.expanded,props.title]);
 if(!controller)return <WorkHubFullscreenProvider><SiteComFullscreen {...props}/></WorkHubFullscreenProvider>;
 return <div className="work-hub-fullscreen-frame" data-work-hub-frame-active={controller.active===props.title} data-fullscreen-title={controller.active===props.title?props.title:undefined}><div className="work-hub-frame-body">{props.children}</div></div>;
}
