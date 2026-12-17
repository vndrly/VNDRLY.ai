import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { WorkHubPageHeading, WORK_HUB_CARD_CLASS } from "@/components/work-hub/chrome";
import type { WorkHubModuleKey } from "@/components/work-hub/chrome";
import "@/components/current-theme-page.css";

export function ImplementationSurface({ module, title, description, children, topCard, preview = false, currentTheme = false, backFallbackHref, className = "" }: { module: WorkHubModuleKey; title: string; description: string; children: ReactNode; topCard?: ReactNode; preview?: boolean; icon?: LucideIcon; currentTheme?: boolean; backFallbackHref?: string; className?: string }) {
  return <section className={`implementation-form-surface w-full space-y-5 p-4 md:p-6${currentTheme ? " current-theme-page inventory-page" : ""} ${className}`}><WorkHubPageHeading module={module} title={title} description={description} backFallbackHref={backFallbackHref} />{preview && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">Preview only. Ask an administrator to activate this workflow.</p>}{topCard}<div data-work-hub-card className={currentTheme ? "inventory-page-content" : `w-full p-5 ${WORK_HUB_CARD_CLASS}`}>{children}</div></section>;
}
export function EmptyState({ children }: { children: ReactNode }) { return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</p>; }
