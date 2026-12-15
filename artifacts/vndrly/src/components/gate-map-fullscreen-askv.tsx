import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { AskVFloatingLauncherMark } from "./askv-logo";
import AskVStatusIndicator from "./askv-status-indicator";
import { useId, useLayoutEffect, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

export function FullscreenAskV() {
  const { t } = useTranslation();
  const voice=useAskVVoiceSession();
  useEffect(()=>{if(voice.recording)setOpen(true);},[voice.recording]);
  const target = useRef<HTMLDivElement>(null);
  const drawerId = useId();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: { target: target.current, open } }));
    return () => { window.dispatchEvent(new CustomEvent("vndrly-gate-map-askv", { detail: null })); };
  }, [open]);
  return <>
    <button type="button" className="gate-map-askv-toggle" aria-label="Open Ask V" aria-controls={drawerId} aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <AskVFloatingLauncherMark />
    </button>
    <div data-sitecom-fullscreen-ptt onClickCapture={()=>setOpen(true)}><AskVStatusIndicator scale={1.4}/></div>
    <div id={drawerId} ref={target} hidden={!open} className="gate-map-askv-drawer" />
  </>;
}
