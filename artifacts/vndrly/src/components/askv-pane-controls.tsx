import { AskVFloatingLauncherMark, ASKV_LAUNCHER_HEIGHT, ASKV_LAUNCHER_WIDTH } from "@/components/askv-logo";
import AskVStatusIndicator from "@/components/askv-status-indicator";
import AskVAudioTrace from "@/components/askv-audio-trace";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";

export default function AskVPaneControls(_props: { closePanel?: () => void } = {}) {
  const voice = useAskVVoiceSession();
  const recording = Boolean(voice.recording);
  return <div className="relative flex shrink-0 items-center gap-0 overflow-visible" data-testid="askv-pane-controls">
    <div className="relative top-[3px] flex items-center">
      <button type="button" aria-label={recording ? "Send recording to V" : "Start recording for V"} aria-pressed={recording}
        onClick={() => { void voice.toggleRecording(); }} className="askv-combined-launcher inline-flex items-center justify-center overflow-visible"
        style={{ width: ASKV_LAUNCHER_WIDTH, height: ASKV_LAUNCHER_HEIGHT }}>
        <AskVFloatingLauncherMark engaged={recording} panelOpen />
        <span className="askv-logo-vocoder" aria-hidden="true"><AskVAudioTrace active={recording} shape="oval" /></span>
      </button>
    </div>
    <div className="-ml-[10.8px]"><AskVStatusIndicator placement="top-strip" /></div>
  </div>;
}
