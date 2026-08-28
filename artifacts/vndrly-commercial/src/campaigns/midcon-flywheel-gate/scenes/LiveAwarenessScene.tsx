import { motion } from "framer-motion";
import { DeviceFrame } from "../components/DeviceFrame";
import { FloatingClaim } from "../components/FloatingClaim";
import type { SceneProps } from "./scene-types";

export function LiveAwarenessScene({ palette, captures }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  return <motion.section className="absolute inset-0 bg-slate-950 px-[5vw] py-[5vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><div className="flex items-end justify-between"><div><p className="text-[1vw] uppercase tracking-[0.25em] text-slate-400">Flywheel Energy Spur</p><h2 className="text-[3.8vw] font-black">The same traffic. Live.</h2></div><FloatingClaim tone="flywheel" colors={colors}>REAL-TIME ACCOUNTABILITY.</FloatingClaim></div><div className="mt-[4vh] flex justify-center"><DeviceFrame src={captures.roster} alt="Vendorly Gate live on-site roster showing controlled visitor, vehicle, host, and dwell information" emphasis="desktop" /></div></motion.section>;
}
