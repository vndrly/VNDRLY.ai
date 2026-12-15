import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import SphereBackButton from "@/components/sphere-back-button";
import "./askv-status-indicator.css";
import "@/components/workday-controls.css";


export interface AskVStatusIndicatorProps {
  placement?: "default" | "top-strip";
  scale?: number;
  conversational?: boolean;
}

export default function AskVStatusIndicator({ placement = "default", scale = 1, conversational = false }: AskVStatusIndicatorProps) {
  const voice = useAskVVoiceSession();
  const active = conversational ? !["stopped", "error", "muted"].includes(voice.state) : Boolean(voice.recording);
  const label = conversational ? active ? "Stop voice conversation" : "Start voice conversation" : active ? "Send recording to V" : "Start recording for V";
  const actionTitle = label;
  const toggle = () => {
    if (!conversational) { void voice.toggleRecording(); return; }
    if (active) voice.stop();
    else if (voice.muted) voice.setMuted(false);
    else void voice.startConversation();
  };
  return <div className={placement === "top-strip" ? "askv-pane-brand-toggle" : "askv-pane-brand-toggle relative text-[var(--brand-primary)] flex w-12 shrink-0 items-center justify-center"} style={scale === 1 ? undefined : { width: 48 * scale }} data-testid="askv-status-toggle" title={actionTitle} data-placement={placement}>
    <button type="button" className="askv-ptt-button" style={scale === 1 ? undefined : { width: 48 * scale, height: 48 * scale, minWidth: 48 * scale }} aria-label={label} aria-pressed={active} onClick={toggle}>
      <span style={{ position: "relative", width: 48, height: 48, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transform: `scale(${scale})` }}>
      {active && <svg className="askv-ptt-ring" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="none" stroke="var(--brand-primary)" strokeWidth="2" /></svg>}
      <SphereBackButton size={40} backStyle overlay={<svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true"><path d="M 1,7 V 11 M 5,3 V 15 M 9,6 V 12 M 13,1 V 17 M 17,4 V 14 M 21,7 V 11" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" /></svg>} />
      </span>
    </button>
  </div>;
}
