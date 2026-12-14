import type { ButtonHTMLAttributes, ReactNode } from "react";
import SphereBackButton from "./sphere-back-button";

/** SiteCom's circular companion control; PTT keeps its larger, separated target. */
export function SiteComMiniButton({ icon, active, className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: ReactNode; active?: boolean }) {
  return <button type="button" {...props} className={`sitecom-mini-button group ${className}`} data-active={active}>
    <SphereBackButton size={33} backStyle overlay={icon} />
  </button>;
}
