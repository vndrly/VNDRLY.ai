import { motion } from "framer-motion";
import { resolveCampaignAsset } from "../assets";

interface BrandLockupProps {
  flywheelBlue: string;
  midconBlue: string;
  compact?: boolean;
}

export function BrandLockup({ flywheelBlue, midconBlue, compact = false }: BrandLockupProps) {
  const logoSize = compact ? "3.4vw" : "4.6vw";
  return (
    <motion.div
      className="flex items-center gap-[1.25vw] rounded-2xl border border-white/10 bg-slate-950/70 px-[1.4vw] py-[1.1vh] shadow-2xl backdrop-blur-md"
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
      aria-label="Mid Consolutions presents VNDRLY.ai for Flywheel Energy"
    >
      <div className="flex items-center gap-[0.65vw]">
        <img src={resolveCampaignAsset("brand-midcon-logo")} alt="Mid Consolutions logo" style={{ width: logoSize, height: logoSize }} className="rounded-[20%] object-contain" />
        <div className="font-black tracking-tight" style={{ color: midconBlue, fontSize: compact ? "0.9vw" : "1.15vw" }}>MID CONSOLUTIONS</div>
      </div>
      <div className="h-7 w-px bg-white/30" />
      <div className="flex items-center gap-[0.65vw]">
        <img src={resolveCampaignAsset("brand-vndrly-logo")} alt="VNDRLY.ai logo" style={{ width: logoSize, height: logoSize }} className="rounded-[20%] object-contain" />
        <div className="font-black tracking-tight text-white" style={{ fontSize: compact ? "0.95vw" : "1.2vw" }}>VNDRLY.ai</div>
      </div>
      <div className="h-7 w-px bg-white/30" />
      <div className="flex items-center gap-[0.65vw]">
        <img src={resolveCampaignAsset("brand-flywheel-logo")} alt="Flywheel Energy logo" style={{ width: logoSize, height: logoSize }} className="rounded-full bg-white object-contain" />
        <div className="font-bold tracking-[0.08em]" style={{ color: flywheelBlue, fontSize: compact ? "0.8vw" : "1vw" }}>FLYWHEEL ENERGY</div>
      </div>
    </motion.div>
  );
}
