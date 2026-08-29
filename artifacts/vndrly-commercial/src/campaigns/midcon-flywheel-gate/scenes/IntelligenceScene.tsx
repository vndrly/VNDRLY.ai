import { motion } from "framer-motion";
import { DeviceFrame } from "../components/DeviceFrame";
import { FloatingClaim } from "../components/FloatingClaim";
import type { SceneProps } from "./scene-types";

export function IntelligenceScene({ palette, captures }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  return <motion.section className="absolute inset-0 bg-[#07111f] px-[4vw] py-[4vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><div className="flex items-center justify-between"><div><p className="text-[1vw] font-bold uppercase tracking-[0.25em]" style={{ color: palette.vendorlyAmber }}>Operational intelligence</p><h2 className="text-[3.1vw] font-black">Every visit becomes usable evidence.</h2></div><FloatingClaim tone="amber" colors={colors}>FROM ARRIVAL TO ANSWERS.</FloatingClaim></div><div className="mt-[4vh] flex items-center justify-center gap-[2vw]"><DeviceFrame src={captures.log} alt="Searchable VNDRLY.ai Gate visit and vehicle history with controlled records" emphasis="tablet" /><DeviceFrame src={captures.exports} alt="VNDRLY.ai Gate export actions for PDF, Excel, and Word records" emphasis="tablet" /></div></motion.section>;
}
