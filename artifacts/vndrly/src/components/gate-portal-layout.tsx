import { useBrand } from "@/hooks/use-brand";
import { GateNativeHeaderBridge, nativeGateHeader } from "./gate-native-header-bridge";
import { NextStepsNavButton } from "@/components/next-steps";
import { embeddedGatePage } from "@/lib/gate-dashboard-session";
// Keep the host layout when in-page filters replace the URL query string.
const iosGatePage = new URLSearchParams(window.location.search).get("gateDevice") === "ios";
import { useAuth } from "@/hooks/use-auth";
import { canUseOfficeNavigation } from "@/lib/office-navigation";
import "./gate-portal-workspace.css";
import { type ReactNode } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Eye } from "lucide-react";
import {
  FieldOpsPortalShell,
  type FieldOpsTabDef,
} from "@/components/field-ops-portal-shell";

// Match iOS: Site Security is one consolidated workspace, not six products.
export const GATE_PORTAL_TABS: FieldOpsTabDef[] = [
  { href: "/site-security", icon: Eye, labelKey: "gateNav.gate", testId: "tab-gate-home", match: p => p === "/site-security" || p.startsWith("/gate") || p === "/" },
  { href: "/work-hub", icon: ArrowLeft, labelKey: "gateNav.goToWorkHub", testId: "tab-gate-work-hub", match: p => p.startsWith("/work-hub") },
];

export function GatePortalLayout({
  children,
  returnToAdmin = false,
}: {
  children: ReactNode;
  returnToAdmin?: boolean;
}) {
  const [location] = useLocation();
  const { user } = useAuth();
  const brand = useBrand();
  if (["/gate/change-over", "/gate", "/site-security", "/gate/map", "/gate/history", "/gate/shift-notes"].includes(location) && embeddedGatePage) {
    if (iosGatePage) {
      return <main className="min-h-screen"><div className="gate-portal-workspace ios-gate-pages ios-edge-pages p-4 pt-3">
        {nativeGateHeader ? <GateNativeHeaderBridge /> : <div className="float-right flex justify-end"><NextStepsNavButton /></div>}
        {children}
      </div></main>;
    }
    return <main className="min-h-screen"><div className="gate-portal-workspace p-4"><div className="mb-3 flex min-h-11 items-center gap-2">{(brand.logoSquareUrl || brand.logoUrl) && <img className="h-10 w-10 object-contain" src={brand.logoSquareUrl || brand.logoUrl || undefined} alt="" />}<span className="min-w-0 flex-1 truncate font-bold">{brand.name}</span>{nativeGateHeader ? <GateNativeHeaderBridge /> : <NextStepsNavButton />}</div>{children}</div></main>;
  }
  const pageTabs =
    location === "/site-security" || location === "/"
      ? GATE_PORTAL_TABS
      : GATE_PORTAL_TABS.filter((tab) => !tab.voiceEntry);
  const tabs =
    returnToAdmin && canUseOfficeNavigation(user)
      ? [
          ...pageTabs,
          {
            href: "/",
            icon: ArrowLeft,
            labelKey: "gateNav.returnToAdmin",
            testId: "tab-gate-return-admin",
            match: () => false,
          },
        ]
      : pageTabs;
  return (
    <FieldOpsPortalShell
      tabs={tabs}
      portalLabelKey="gatekeeper.portal"
      navAriaKey="gateNav.aria"
    >
      <div className="gate-portal-workspace">
        {children}
      </div>
    </FieldOpsPortalShell>
  );
}

export default GatePortalLayout;
