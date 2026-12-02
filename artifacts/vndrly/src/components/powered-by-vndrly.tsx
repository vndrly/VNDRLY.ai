import { VNDRLY_LOGO_SQUARE } from "@/lib/vndrly-brand-assets";
import { cn } from "@/lib/utils";
import "./powered-by-vndrly.css";

type PoweredByVndrlyProps = {
  className?: string;
  textClassName?: string;
};

export function PoweredByVndrly({ className, textClassName }: PoweredByVndrlyProps) {
  return (
    <span className={cn("powered-by-vndrly", className)}>
      <span className={textClassName}>…powered by</span>
      <img
        src={VNDRLY_LOGO_SQUARE}
        alt="VNDRLY.ai"
        width={24}
        height={24}
        draggable={false}
      />
    </span>
  );
}
