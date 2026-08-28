import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { useVideoPlayer } from "@/lib/video";
import { MIDCON_FLYWHEEL_GATE_CAMPAIGN } from "./campaign";
import { ProblemScene } from "./scenes/ProblemScene";
import { AnswerScene } from "./scenes/AnswerScene";
import { VerifiedEntryScene } from "./scenes/VerifiedEntryScene";
import { LiveAwarenessScene } from "./scenes/LiveAwarenessScene";
import { IntelligenceScene } from "./scenes/IntelligenceScene";
import { PilotCloseScene } from "./scenes/PilotCloseScene";

const CAPTURE_ROOT = `${import.meta.env.BASE_URL}campaigns/midcon-flywheel-gate/captures/`;
const captures = {
  staffed: `${CAPTURE_ROOT}staffed-entry.png`,
  ocr: `${CAPTURE_ROOT}plate-ocr.png`,
  roster: `${CAPTURE_ROOT}live-roster.png`,
  log: `${CAPTURE_ROOT}gate-log.png`,
  exports: `${CAPTURE_ROOT}exports.png`,
};
const durations = Object.fromEntries(MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes.map((scene) => [scene.id, scene.durationMs]));
const scenes = [ProblemScene, AnswerScene, VerifiedEntryScene, LiveAwarenessScene, IntelligenceScene, PilotCloseScene];

export default function MidconFlywheelGateCommercial() {
  const params = new URLSearchParams(window.location.search);
  const isCapture = params.get("capture") === "1";
  const startScene = Math.max(0, parseInt(params.get("startScene") || "0", 10) || 0);
  const [hasStarted, setHasStarted] = useState(isCapture);
  const { currentScene } = useVideoPlayer({ durations, startScene, loop: !isCapture, autoStart: hasStarted });
  const Scene = scenes[currentScene];
  return <main className="relative h-screen w-full overflow-hidden bg-slate-950 text-white" aria-label={MIDCON_FLYWHEEL_GATE_CAMPAIGN.title}>
    <AnimatePresence mode="wait"><Scene key={MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes[currentScene].id} palette={MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette} captures={captures} /></AnimatePresence>
    <div className="absolute bottom-0 left-0 z-40 h-1 bg-white/10 w-full"><motion.div className="h-full" style={{ backgroundColor: MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette.vendorlyAmber }} initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ duration: MIDCON_FLYWHEEL_GATE_CAMPAIGN.scenes[currentScene].durationMs / 1000, ease: "linear" }} /></div>
    {!hasStarted && <button type="button" className="absolute inset-0 z-50 grid place-items-center bg-slate-950/85 backdrop-blur-md" onClick={() => setHasStarted(true)} aria-label="Play Mid Consolutions Flywheel Energy commercial"><span className="rounded-full px-10 py-5 text-xl font-extrabold tracking-[0.2em]" style={{ backgroundColor: MIDCON_FLYWHEEL_GATE_CAMPAIGN.palette.vendorlyAmber, color: "#020617" }}>PLAY COMMERCIAL</span></button>}
  </main>;
}
