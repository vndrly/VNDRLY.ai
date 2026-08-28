import { motion } from "framer-motion";

interface BrandLockupProps {
  flywheelBlue: string;
  midconBlue: string;
  compact?: boolean;
}

export function BrandLockup({ flywheelBlue, midconBlue, compact = false }: BrandLockupProps) {
  return (
    <motion.div
      className="flex items-center gap-5"
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6 }}
      aria-label="Mid Consolutions for Flywheel Energy"
    >
      <div className="font-black tracking-tight" style={{ color: midconBlue, fontSize: compact ? "1.2vw" : "1.8vw" }}>
        MID CONSOLUTIONS
      </div>
      <div className="h-7 w-px bg-white/30" />
      <div className="font-bold tracking-[0.12em]" style={{ color: flywheelBlue, fontSize: compact ? "1vw" : "1.5vw" }}>
        FLYWHEEL ENERGY
      </div>
    </motion.div>
  );
}
