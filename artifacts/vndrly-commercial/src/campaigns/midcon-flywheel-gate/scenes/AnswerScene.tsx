import { motion } from "framer-motion";
import { BrandLockup } from "../components/BrandLockup";
import { DeviceFrame } from "../components/DeviceFrame";
import { FloatingClaim } from "../components/FloatingClaim";
import { RepresentativeFootage } from "../components/RepresentativeFootage";
import type { SceneProps } from "./scene-types";

export function AnswerScene({ palette, captures, footage }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  return <motion.section className="absolute inset-0 bg-slate-950 px-[5vw] py-[5vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <RepresentativeFootage assetId="footage-field-crew" src={footage.crew} label="Oilfield operations" opacity="opacity-10" />
    <BrandLockup flywheelBlue={palette.flywheelBlue} midconBlue={palette.midconBlue} />
    <div className="mt-[5vh] flex items-center justify-around gap-[4vw]"><div className="max-w-[42vw]"><div className="text-[1vw] font-bold uppercase tracking-[0.25em]" style={{ color: palette.vendorlyAmber }}>VNDRLY.ai Gate</div><h2 className="mt-3 text-[3.8vw] font-black leading-tight">One controlled workflow for every arrival.</h2><p className="mt-5 max-w-[34vw] text-[1.25vw] leading-relaxed text-slate-300">Staffed and self-service entry flow into one shared operational record.</p><div className="mt-8"><FloatingClaim tone="midcon" colors={colors}>ONE GATE. ONE LIVE RECORD.</FloatingClaim></div></div><DeviceFrame src={captures.staffed} alt="VNDRLY.ai Gate staffed entry interface with controlled demo data" emphasis="phone" /></div>
  </motion.section>;
}
