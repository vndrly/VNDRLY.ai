import { cn } from "@/lib/utils";
import { BRANDED_CIRCLE_GLOSS } from "@/components/branded-circle-chrome";
import brandSphere from "@assets/VNDRLYai-Button-blank_1777361718577.png";
import hoverGlossSphere from "@assets/download_1777663665476.png";
import backIcon from "@assets/Symbol_Arrow_Left_1777371273492.png";
import "./sphere-back-button.css";

/**
 * Three-layer glossy sphere "Back" icon.
 *
 * Layer stack (bottom -> top):
 *   1. Brand sphere — sphere mask tinted var(--brand-primary). Always
 *      visible; this is the foundation of the button's color.
 *   2. Onboarding-style gloss at rest for Back, or a hover overlay
 *      for alternate directions and custom icons.
 *   3. The original white directional arrow artwork.
 *
 * This component renders only the visual icon. Wrap it in a <Link>,
 * <button>, or shadcn <Button> at the call site and add the `group`
 * class to that wrapper so hovering the whole control (including any
 * adjacent text label) triggers the hover treatment.
 */
interface SphereBackButtonProps {
  size?: number;
  className?: string;
  direction?: "left" | "right" | "up" | "down";
  backStyle?: boolean;
  overlay?: React.ReactNode;
}

export default function SphereBackButton({
  size = 32,
  className,
  direction,
  backStyle,
  overlay,
}: SphereBackButtonProps) {
  const isBack = backStyle || (!direction && !overlay);
  const rotation = { up: 90, right: 180, down: -90, left: 0 }[direction ?? "left"];
  const maskCommon: React.CSSProperties = {
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskSize: "100% 100%",
    maskSize: "100% 100%",
  };
  return (
    <span
      aria-hidden="true"
      className={cn("sphere-button", className)}
      data-back-style={Boolean(isBack)}
      style={{ width: size, height: size }}
      data-testid="sphere-back-circle"
    >
      {/* 1. Brand sphere (bottom) — always visible, tinted with the
          active partner/vendor's primary brand color. */}
      <span
        className="sphere-button-layer"
        style={{
          ...maskCommon,
          WebkitMaskImage: `url(${brandSphere})`,
          maskImage: `url(${brandSphere})`,
          backgroundColor: "var(--brand-primary)",
          backgroundImage: isBack ? BRANDED_CIRCLE_GLOSS : undefined,
        }}
      />
      {/* 2. Hover highlight — full black-sphere-with-gloss PNG laid on
          top, fading in on hover. Unlike the prior mask-tinted wash,
          this asset has its own baked-in gloss + dark body, so it
          renders as a rich glossy overlay rather than a flat tint. */}
      {!isBack && <img
        src={hoverGlossSphere}
        alt=""
        draggable={false}
        className="sphere-button-layer sphere-button-gloss"
      />}
      {/* 3. The default arrow or a caller-provided white overlay icon. */}
      {overlay ? (
        <span
          data-testid="sphere-button-overlay"
          className="sphere-button-layer sphere-button-overlay"
        >
          {overlay}
        </span>
      ) : (
        <img
          src={backIcon}
          alt=""
          draggable={false}
          className="sphere-button-layer"
          style={{ mixBlendMode: "screen", transform: rotation ? `rotate(${rotation}deg)` : undefined }}
        />
      )}
    </span>
  );
}
