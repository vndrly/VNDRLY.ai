import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { AskVFloatingLauncherMark } from "@/components/askv-logo";
import AskVStatusIndicator from "@/components/askv-status-indicator";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";

const AssistantPanel = lazy(()=>import("@/components/assistant-panel").then(module=>({default:module.AssistantPanel})));

export default function CalendarHeaderControls({expanded,children}:{expanded:boolean;children:ReactNode}) {
  const [open,setOpen]=useState(false);
  const voice=useAskVVoiceSession();
  useEffect(()=>{if(!expanded)setOpen(false);},[expanded]);
  useEffect(()=>{if(expanded && voice.recording)setOpen(true);},[expanded,voice.recording]);
  return <div className="hub-calendar-control-row" data-expanded={expanded}>
    {expanded && <button type="button" className="hub-calendar-askv-logo" aria-label="Open calendar Ask V" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><AskVFloatingLauncherMark/></button>}
    <div className="hub-calendar-button-group" aria-label="Calendar actions">{children}</div>
    {expanded && <div className="hub-calendar-ptt" onClickCapture={()=>setOpen(true)}><AskVStatusIndicator scale={1.4}/></div>}
    {expanded && open && <Suspense fallback={null}><AssistantPanel open onOpenChange={setOpen}/></Suspense>}
  </div>;
}
