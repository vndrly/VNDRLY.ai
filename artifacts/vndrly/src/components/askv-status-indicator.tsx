import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import WorkdayStatusSwitch from "@/components/workday-status-switch";
import "@/components/workday-controls.css";


export interface AskVStatusIndicatorProps {
  placement?: "default" | "top-strip";
}

export default function AskVStatusIndicator({ placement = "default" }: AskVStatusIndicatorProps) {
  const voice = useAskVVoiceSession();
  const active = Boolean(voice.recording);
  const label = active ? "Send recording to V" : "Start recording for V";
  const actionTitle = label;
  const toggle = () => { void voice.toggleRecording(); };
  return <div className={placement === "top-strip" ? "askv-pane-brand-toggle" : "askv-pane-brand-toggle relative text-[var(--brand-primary)] flex w-20 shrink-0 items-center justify-center"} data-testid="askv-status-toggle" title={actionTitle} data-placement={placement}>
    <WorkdayStatusSwitch active={active} label="" accessibilityLabel={label} onClick={toggle} />
  </div>;
}
