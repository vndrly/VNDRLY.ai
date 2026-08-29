import { motion } from "framer-motion";
import { FloatingClaim } from "../components/FloatingClaim";
import { RepresentativeFootage } from "../components/RepresentativeFootage";
import type { SceneProps } from "./scene-types";
import { BrandLockup } from "../components/BrandLockup";

export function ProblemScene({ palette, footage }: SceneProps) {
  const colors = { flywheel: palette.flywheelBlue, midcon: palette.midconBlue, amber: palette.vendorlyAmber };
  return <motion.section className="absolute inset-0 overflow-hidden bg-slate-950" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <RepresentativeFootage assetId="footage-gate-arrival" src={footage.arrival} label="Oilfield operations" opacity="opacity-40" />
    <div className="absolute inset-0 opacity-40" style={{ background: `radial-gradient(circle at 75% 30%, ${palette.flywheelBlue}, transparent 42%), linear-gradient(125deg, #020617, ${palette.midconBlue})` }} />
    <div className="absolute left-1/2 top-[5vh] z-10 -translate-x-1/2"><BrandLockup flywheelBlue={palette.flywheelBlue} midconBlue={palette.midconBlue} compact /></div>
    <div className="absolute inset-0 grid place-items-center px-[8vw] pt-[8vh] text-center">
      <div><p className="text-[1.15vw] uppercase tracking-[0.32em] text-slate-400">Shift changes. Trucks arriving. Crews moving.</p><h1 className="mt-5 text-[5vw] font-black leading-[0.96]">A busy gate cannot become<br />an operational blind spot.</h1></div>
    </div>
    <div className="absolute bottom-[8vh] left-1/2 -translate-x-1/2"><FloatingClaim tone="flywheel" colors={colors}>KNOW WHO IS ON SITE.</FloatingClaim></div>
  </motion.section>;
}
