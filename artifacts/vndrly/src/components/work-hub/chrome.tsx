import type { ButtonHTMLAttributes, ComponentType, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, SVGProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { workHubIcons } from "@/lib/work-hub-nav";
import { CARD_TITLE_ICON_CLASS } from "@/components/ui/card";
import PageBackButton from "@/components/page-back-button";
import "./branded-select.css";
import "./form-surfaces.css";

export type WorkHubModuleKey = keyof typeof workHubIcons;
type HubIcon = ComponentType<SVGProps<SVGSVGElement>>;

export const WORK_HUB_CARD_CLASS = "hub-branded-card";
export const WORK_HUB_SUBCARD_CLASS = "hub-branded-subcard";

export function WorkHubMiniCardButton({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button
    {...props}
    type={type}
    className={cn("vendor-mini-card-button aria-pressed:text-[var(--brand-primary)]! aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-[var(--brand-primary)]", className)}
  />;
}

export function WorkHubSurface({ children, legacyTheme = false }: { children: ReactNode; legacyTheme?: boolean }) {
  return (
    <div className={cn("work-hub-surface [&_svg]:!filter-none [&_[data-slot=card]]:!border-[color:var(--brand-primary)] [&_[data-work-hub-card]]:!border-[color:var(--brand-primary)] [&_[data-slot=card-title]]:font-bold [&_[data-slot=card-title]]:text-black [&_[data-slot=card-title]_svg]:text-[var(--brand-primary)]", legacyTheme && "current-theme-page current-theme-legacy")}>
      {children}
    </div>
  );
}

export function WorkHubPageHeading({
  module,
  title,
  actions,
  compact = false,
  showIcon = true,
  className,
  backFallbackHref = "/work-hub",
  backFallbackOnEmpty = false,
}: {
  module: WorkHubModuleKey;
  title: ReactNode;
  description?: string;
  actions?: ReactNode;
  compact?: boolean;
  showIcon?: boolean;
  className?: string;
  backFallbackHref?: string;
  backFallbackOnEmpty?: boolean;
}) {
  const Icon = workHubIcons[module];
  return (
    <header className={cn("hub-page-heading", className)} data-compact={compact}>
      <div className="hub-page-heading-title" style={showIcon ? undefined : { gridTemplateColumns: "auto minmax(0, 1fr)", flex: 1 }}>
        <PageBackButton fallbackHref={backFallbackHref} fallbackOnEmpty={backFallbackOnEmpty} />
        {showIcon && <Icon
          aria-hidden="true"
          data-work-hub-heading-icon={module}
        />}
        <div className="hub-page-heading-copy">
          <h1>
            {title}
          </h1>
        </div>
      </div>
      {actions}
    </header>
  );
}

export function WorkHubCardTitle({
  icon: Icon,
  children,
  className,
}: {
  icon: HubIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span data-card-heading-title className={cn("app-card-heading flex items-start gap-2 text-base font-bold", className)}>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0 self-start text-[var(--brand-primary)]" />
      <span>{children}</span>
    </span>
  );
}

export const WORK_HUB_BRANDED_FIELD_CLASS = "hub-branded-field";

export function BrandedInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(WORK_HUB_BRANDED_FIELD_CLASS, className)} {...props} />;
}

export function BrandedSelect({ className, children, style, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="hub-branded-select-wrap">
      <select
        className={cn(
          WORK_HUB_BRANDED_FIELD_CLASS,
          "hub-branded-select",
          className,
        )}
        style={{ colorScheme: "dark", ...style }}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="hub-branded-select-arrow"
      />
    </span>
  );
}
