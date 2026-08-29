import { motion } from "framer-motion";
import { DeviceFrame } from "../components/DeviceFrame";
import { FloatingClaim } from "../components/FloatingClaim";
import type { SceneProps } from "./scene-types";

export function VerifiedEntryScene({ palette, captures }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  const facts = ["VOICE ENTRY", "PLATE OCR", "TX • 8LX231", "HOST • FLYWHEEL ENERGY", "PURPOSE • COMPRESSOR INSPECTION", "GEOFENCE VERIFIED • CHECKED IN"];
  return <motion.section className="absolute inset-0 bg-[#07111f] px-[5vw] py-[5vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <div className="flex h-full items-center gap-[3vw]"><div className="relative"><DeviceFrame src={captures.ocr} alt="VNDRLY.ai Gate plate OCR showing Texas plate 8LX231 and controlled visitor details" emphasis="desktop" /><div className="absolute -bottom-[3vh] -right-[2vw]"><DeviceFrame src={captures.staffed} alt="VNDRLY.ai Gate checked-in confirmation after controlled in-geofence entry" emphasis="phone" /></div></div><div className="flex-1"><p className="text-[1vw] font-bold uppercase tracking-[0.26em]" style={{ color: palette.vendorlyAmber }}>Fast, verified entry</p><div className="mt-6 grid gap-3">{facts.map((fact, index) => <motion.div key={fact} className="border-l-4 bg-white/[0.06] px-5 py-3 text-[1.25vw] font-bold" style={{ borderColor: index < 2 ? palette.vendorlyAmber : palette.flywheelBlue }} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.18 * index }}>{fact}</motion.div>)}</div><div className="mt-7"><FloatingClaim tone="amber" colors={colors}>SECONDS TO CHECK IN.</FloatingClaim></div></div></div>
  </motion.section>;
}
