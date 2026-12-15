import { AskVFloatingLauncherMark, ASKV_LAUNCHER_HEIGHT, ASKV_LAUNCHER_WIDTH } from "@/components/askv-logo";
import AskVStatusIndicator from "@/components/askv-status-indicator";
import AskVAudioTrace from "@/components/askv-audio-trace";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";

export default function AskVPaneControls({ closePanel, conversational = false }: { closePanel?: () => void; conversational?: boolean } = {}) {
  const voice = useAskVVoiceSession();
  const recording = Boolean(voice.recording);
  return <div className="relative flex shrink-0 items-center gap-0 overflow-visible" data-testid="askv-pane-controls">
    <div className="relative top-[3px] flex items-center">
      <button type="button" aria-label={closePanel ? "Close Ask V pane" : "Open Ask V"}
        onClick={() => { if (closePanel) closePanel(); else window.dispatchEvent(new CustomEvent("vndrly-guidance-askv", { detail: { modal: true } })); }} className="askv-combined-launcher inline-flex items-center justify-center overflow-visible"
        style={{ width: ASKV_LAUNCHER_WIDTH, height: ASKV_LAUNCHER_HEIGHT }}>
        <AskVFloatingLauncherMark engaged={recording} panelOpen />
        <span className="askv-logo-vocoder" aria-hidden="true"><AskVAudioTrace active={recording} shape="oval" /></span>
      </button>
    </div>
    <div className="ml-2"><AskVStatusIndicator placement="top-strip" conversational={conversational} /></div>
  </div>;
}
