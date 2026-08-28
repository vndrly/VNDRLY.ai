import type { ReactNode } from "react";
import { motion } from "framer-motion";

export function FloatingClaim({ children, tone, colors }: { children: ReactNode; tone: "flywheel" | "midcon" | "amber"; colors: Record<"flywheel" | "midcon" | "amber", string> }) {
  return (
    <motion.div
      className="rounded-full border px-[1.5vw] py-[0.75vw] text-[1.05vw] font-extrabold tracking-[0.13em] shadow-xl backdrop-blur-md"
      style={{ color: colors[tone], borderColor: `${colors[tone]}99`, backgroundColor: `${colors[tone]}18` }}
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.35, type: "spring", stiffness: 220, damping: 20 }}
    >
      {children}
    </motion.div>
  );
}
