import { PngPillButton } from "./png-pill-rollover";
import { PILL_IDLE, pillGreen } from "@/lib/pill-palette-assets";

export default function WorkdayStatusPill({ active, label, disabled, onClick }: { active: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  const source = active ? pillGreen : PILL_IDLE;
  return <PngPillButton color={active ? "green" : "image"} idleSrc={source} activeSrc={source} aria-pressed={active} disabled={disabled} className={`min-w-32 ${active ? "" : "[&>span]:!text-gray-800 [&>span]:!drop-shadow-none"}`} onClick={onClick}>{label}</PngPillButton>;
}
