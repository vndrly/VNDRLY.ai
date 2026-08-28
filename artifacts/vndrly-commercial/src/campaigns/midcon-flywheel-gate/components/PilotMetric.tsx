import { motion } from "framer-motion";

export function PilotMetric({ label, value }: { label: string; value: string }) {
  return (
    <motion.div className="min-w-[15vw] rounded-2xl border border-white/15 bg-white/[0.06] p-[1.2vw]" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
      <div className="text-[0.85vw] font-semibold uppercase tracking-[0.18em] text-slate-400">{label}</div>
      <div className="mt-2 text-[1.55vw] font-extrabold text-white">{value}</div>
    </motion.div>
  );
}
