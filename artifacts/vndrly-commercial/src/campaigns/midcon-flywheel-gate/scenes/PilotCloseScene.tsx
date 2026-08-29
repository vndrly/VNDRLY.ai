import { motion } from "framer-motion";
import { BrandLockup } from "../components/BrandLockup";
import { PilotMetric } from "../components/PilotMetric";
import { RepresentativeFootage } from "../components/RepresentativeFootage";
import type { SceneProps } from "./scene-types";

export function PilotCloseScene({ palette, footage }: SceneProps) {
  return <motion.section className="absolute inset-0 grid place-items-center overflow-hidden bg-slate-950 px-[7vw] text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><RepresentativeFootage assetId="footage-site-wide" src={footage.wide} label="Permian Basin context" opacity="opacity-20" /><div className="absolute inset-0 opacity-25" style={{ background: `radial-gradient(circle at 50% 45%, ${palette.flywheelBlue}, transparent 55%)` }} /><div className="relative z-10"><div className="flex justify-center"><BrandLockup flywheelBlue={palette.flywheelBlue} midconBlue={palette.midconBlue} compact /></div><p className="mt-[5vh] text-[1vw] font-bold uppercase tracking-[0.3em]" style={{ color: palette.vendorlyAmber }}>Focused pilot • Managed by Mid Consolutions</p><h1 className="mx-auto mt-5 max-w-[78vw] text-[4.3vw] font-black leading-[1.02]">APPROVE THE VNDRLY.ai GATE PILOT AT FLYWHEEL ENERGY SPUR.</h1><div className="mt-[5vh] flex justify-center gap-[1.2vw]"><PilotMetric label="Measure 01" value="Check-in time" /><PilotMetric label="Measure 02" value="Live visibility" /><PilotMetric label="Measure 03" value="Reporting quality" /></div></div></motion.section>;
}
