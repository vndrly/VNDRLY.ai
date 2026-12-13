import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { CardHeader } from "./ui/card";

type Props = HTMLAttributes<HTMLDivElement> & { leading?: ReactNode; actions?: ReactNode };
// The shared two-group header keeps the switcher, icon and title opposite controls.
// 6px inner padding plus the common 2px border gives the fixed 8px card inset.
export const SiteSecurityCardHeader = forwardRef<HTMLDivElement, Props>(
  ({ className = "", leading, actions, children, ...props }, ref) => <CardHeader ref={ref} className={`site-security-card-header ${className}`} {...props}>
    {leading || actions ? <div className="site-security-card-header-row"><div className="site-security-card-header-leading">{leading}</div><div className="site-security-card-header-controls">{actions}</div></div> : children}
  </CardHeader>,
);
SiteSecurityCardHeader.displayName = "SiteSecurityCardHeader";
