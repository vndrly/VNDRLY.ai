import headerBg from "@assets/VNDRLY_Header_Blur_4_1776220762025.png";

interface NavPaneHeaderBlurProps {
  /** Blur band height in px — matches existing login/sidebar treatment. */
  height?: number;
}

/** Top-of-pane blur PNG. Stacks above the halftone. */
export function NavPaneHeaderBlur({ height = 200 }: NavPaneHeaderBlurProps): React.ReactElement {
  return (
    <div
      style={{
        position: "absolute",
        inset: "0 0 auto",
        pointerEvents: "none",
        zIndex: 1,
        backgroundImage: `url(${headerBg})`,
        backgroundSize: "cover",
        backgroundPosition: "center top",
        filter: new URLSearchParams(window.location.search).get("gateDevice") === "ios" ? "grayscale(1)" : undefined,
        opacity: 0.85,
        height: `${height}px`,
        maskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
        WebkitMaskImage: "linear-gradient(to bottom, black 0%, transparent 100%)",
      }}
      aria-hidden
    />
  );
}
