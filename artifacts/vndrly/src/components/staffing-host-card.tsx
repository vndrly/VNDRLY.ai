import { useEffect, useId, useState, type ReactNode } from "react";
import { Clock3, CreditCard, ShieldCheck, UserCheck, Users } from "lucide-react";
import { Card, CardHeader, CardTitle } from "./ui/card";
import { SiteComMiniButton } from "./sitecom-mini-button";

export type StaffingHostPanel = { id: string; label: string; content: ReactNode };
const panelIcons = { hours: Clock3, subscriptions: CreditCard, groups: Users, finance: ShieldCheck, roles: UserCheck };

export default function StaffingHostCard({ title, panels, children, headerActions, panelOnly = false }: { title: string; panels: StaffingHostPanel[]; children: ReactNode; headerActions?: ReactNode; panelOnly?: boolean }) {
  const Surface = panelOnly ? "section" : Card;
  const [active, setActive] = useState<string | null>(null);
  const contentId = useId();
  useEffect(() => {
    const followLink = () => {
      if (location.hash === "#manage-groups") setActive("groups");
      else if (location.hash === "#employee-subscriptions") setActive("subscriptions");
    };
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, []);
  const panel = panels.find(item => item.id === active);
  return <Surface data-vendor-panel-contents={panelOnly || undefined} className="vendor-staffing-card staffing-host-card" data-testid="vendor-staffing-card">
    <CardHeader className="staffing-host-heading">
      <CardTitle><UserCheck style={{ color: "var(--brand-primary)" }} />{title}</CardTitle>
      <div className="staffing-host-actions" role="group" aria-label="Staffing tools">
        {headerActions}
        {panels.map(item => {
          const Icon = panelIcons[item.id as keyof typeof panelIcons] ?? UserCheck;
          return <SiteComMiniButton key={item.id} icon={<Icon aria-hidden="true" />} active={panel?.id === item.id} className="staffing-host-button" title={item.label} aria-label={item.label} aria-pressed={panel?.id === item.id} aria-controls={contentId} onClick={() => setActive(current => current === item.id ? null : item.id)} />;
        })}
      </div>
    </CardHeader>
    <div id={contentId} className="staffing-host-body" role="region" aria-label={panel?.label ?? "Staffing list"}>
      {panel ? panel.content : children}
    </div>
  </Surface>;
}
