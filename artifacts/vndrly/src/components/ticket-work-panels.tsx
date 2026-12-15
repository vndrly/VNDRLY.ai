import { useEffect, useId, useState, type ReactNode } from "react";
import { ClipboardList, Copy, Maximize2, Minimize2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { brandStyleVars, useBrand } from "@/hooks/use-brand";
import { MapViewport } from "./map-viewport";
import { GateDropdown } from "./gate-dropdown";
import { SiteComMiniButton } from "./sitecom-mini-button";
import AskVStatusIndicator from "./askv-status-indicator";
import "./ticket-work-panels.css";

/** Panels stay mounted once visited, preserving drafts while deferring unused heavy views. */
export default function TicketWorkPanels({title,panels,ptt=true}:{title:string;ptt?:boolean;panels:Array<{id:string;title:string;content:ReactNode}>}) {
  const [selected,setSelected]=useState(panels[0]?.id);
  const [visited,setVisited]=useState(()=>new Set([panels[0]?.id]));
  const [fullscreen,setFullscreen]=useState(false);
  const {t}=useTranslation(), brand=useBrand();
  useEffect(()=>{if(!fullscreen)return;const escape=(event:KeyboardEvent)=>{if(event.key==="Escape" && !document.querySelector('[data-overlay-menu]'))setFullscreen(false);};window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape);},[fullscreen]);
  const id=useId();
  const choose=(value:string)=>{setSelected(value);setVisited(prior=>new Set([...prior,value]));};
  return <MapViewport expanded={fullscreen} onExitFullscreen={()=>setFullscreen(false)}><section className="ticket-work-panels" data-fullscreen={fullscreen} style={brandStyleVars(brand)} aria-label={title}>
    <header><SiteComMiniButton icon={<Copy/>} aria-label={title} onClick={()=>choose(panels[(panels.findIndex(panel=>panel.id===selected)+1)%panels.length].id)}/>
      <h2><ClipboardList aria-hidden="true"/>{title}</h2>
      <div className="ticket-work-panel-picker"><GateDropdown exactWidth aria-label={title} value={selected ?? ""} onValueChange={choose} options={panels.map(panel=>({value:panel.id,label:panel.title}))}/></div>
      <SiteComMiniButton icon={fullscreen?<Minimize2/>:<Maximize2/>} aria-label={t(fullscreen?"fieldWorkspace.exitFullscreen":"fieldWorkspace.fullscreen")} aria-pressed={fullscreen} onClick={()=>setFullscreen(value=>!value)}/>
      {ptt && <div className="ticket-work-panel-ptt"><AskVStatusIndicator scale={1.25}/></div>}
    </header>
    {panels.filter(panel=>visited.has(panel.id)).map(panel=><div key={panel.id} id={`${id}-${panel.id}`} role="region" aria-label={panel.title} hidden={selected!==panel.id} className="ticket-work-panel-body">{panel.content}</div>)}
  </section></MapViewport>;
}
