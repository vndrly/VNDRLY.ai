import { AnimatePresence, motion } from "framer-motion";
import { useCaptureHandshake, useVideoPlayer } from "@/lib/video";
import { MIDCON_FLYWHEEL_GATE_CAMPAIGN } from "./campaign";
import { ProblemScene } from "./scenes/ProblemScene";
import { AnswerScene } from "./scenes/AnswerScene";
import { VerifiedEntryScene } from "./scenes/VerifiedEntryScene";
import { LiveAwarenessScene } from "./scenes/LiveAwarenessScene";
import { IntelligenceScene } from "./scenes/IntelligenceScene";
import { PilotCloseScene } from "./scenes/PilotCloseScene";
import { resolveCampaignAsset } from "./assets";

const captures = {
  staffed: resolveCampaignAsset("capture-staffed-entry"),
  ocr: resolveCampaignAsset("capture-plate-ocr"),
  roster: resolveCampaignAsset("capture-live-roster"),
  log: resolveCampaignAsset("capture-gate-log"),
  exports: resolveCampaignAsset("capture-exports"),
};
const footage = {
  arrival: resolveCampaignAsset("footage-gate-arrival"),
  crew: resolveCampaignAsset("footage-field-crew"),
  activeSite: resolveCampaignAsset("footage-active-site"),
  wide: resolveCampaignAsset("footage-site-wide"),
};
const durations = Object.fromEntries(MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes.map((scene) => [scene.id, scene.durationMs]));
const scenes = [ProblemScene, AnswerScene, VerifiedEntryScene, LiveAwarenessScene, IntelligenceScene, PilotCloseScene];

export default function MidconFlywheelGateCommercial() {
  const params = new URLSearchParams(window.location.search);
  const isCapture = params.get("capture") === "1";
  const handshakeRequired = isCapture && params.get("captureHandshake") === "1";
  const startScene = Math.max(0, parseInt(params.get("startScene") || "0", 10) || 0);
  const { hasStarted, setHasStarted } = useCaptureHandshake(isCapture, handshakeRequired);
  const { currentScene } = useVideoPlayer({ durations, startScene, loop: !isCapture, autoStart: hasStarted });
  const Scene = scenes[currentScene];
  return <main className="relative h-screen w-full overflow-hidden bg-slate-950 text-white" aria-label={MIDCON_FLYWHEEL_GATE_CAMPAIGN.title}>
    {hasStarted && <AnimatePresence mode="wait"><Scene key={MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes[currentScene].id} palette={MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette} captures={captures} footage={footage} /></AnimatePresence>}
    {hasStarted && <div className="absolute bottom-0 left-0 z-40 h-1 bg-white/10 w-full"><motion.div key={currentScene} className="h-full" style={{ backgroundColor: MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette.vendorlyAmber }} initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes[currentScene].durationMs / 1000, ease: "linear" }} /></div>}
    {!hasStarted && !isCapture && <button type="button" className="absolute inset-0 z-50 grid place-items-center bg-slate-950/85 backdrop-blur-md" onClick={() => setHasStarted(true)} aria-label="Play Mid Consolutions Flywheel Energy commercial"><span className="rounded-full px-10 py-5 text-xl font-extrabold tracking-[0.2em]" style={{ backgroundColor: MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette.vendorlyAmber, color: "#020617" }}>PLAY COMMERCIAL</span></button>}
  </main>;
}
