import { motion } from "framer-motion";
import { DeviceFrame } from "../components/DeviceFrame";
import { FloatingClaim } from "../components/FloatingClaim";
import { RepresentativeFootage } from "../components/RepresentativeFootage";
import type { SceneProps } from "./scene-types";

export function LiveAwarenessScene({ palette, captures, footage }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  return <motion.section className="absolute inset-0 bg-slate-950 px-[5vw] py-[5vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><RepresentativeFootage assetId="footage-active-site" src={footage.activeSite} label="Oilfield operations" opacity="opacity-10" /><div className="relative z-10 flex items-end justify-between"><div><p className="text-[1vw] uppercase tracking-[0.25em] text-slate-400">Flywheel Energy Spur</p><h2 className="text-[3.8vw] font-black">The same traffic. Live.</h2></div><FloatingClaim tone="flywheel" colors={colors}>REAL-TIME ACCOUNTABILITY.</FloatingClaim></div><div className="relative z-10 mt-[4vh] flex justify-center"><DeviceFrame src={captures.roster} alt="VNDRLY.ai Gate live on-site roster showing controlled visitor, vehicle, host, and dwell information" emphasis="desktop" /></div></motion.section>;
}
