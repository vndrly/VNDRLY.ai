import { motion } from "framer-motion";

export function DeviceFrame({ src, alt, emphasis = "desktop" }: { src: string; alt: string; emphasis?: "desktop" | "tablet" | "phone" }) {
  const width = emphasis === "phone" ? "w-[25vw]" : emphasis === "tablet" ? "w-[48vw]" : "w-[64vw]";
  return (
    <motion.figure
      className={`${width} rounded-[1.2vw] border border-white/20 bg-slate-950 p-[0.65vw] shadow-2xl`}
      initial={{ opacity: 0, y: 32, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="mb-[0.5vw] flex gap-[0.35vw] px-[0.25vw]" aria-hidden="true">
        <span className="h-[0.55vw] w-[0.55vw] rounded-full bg-red-400/70" />
        <span className="h-[0.55vw] w-[0.55vw] rounded-full bg-amber-300/70" />
        <span className="h-[0.55vw] w-[0.55vw] rounded-full bg-emerald-400/70" />
      </div>
      <div className="aspect-video overflow-hidden rounded-[0.7vw] bg-slate-900">
        <img src={src} alt={alt} className="h-full w-full object-contain" />
      </div>
    </motion.figure>
  );
}
